import { createStateStore, getByPath, type StateModel } from '@json-render/core'
import type { Catalog } from './catalog.js'
import { extract, extractedState, type Extracted } from './extract.js'
import { prepare } from './json-render.js'
import { refreshRecipes, type Spec } from './spec.js'
import { checkSpec, refreshBindings } from './validate.js'

/** Runs one action per card and one read per recipe against a json-render store. */
export function createViewActor(
  source: Spec,
  options: ViewHost & { catalog: Catalog },
) {
  const refused = refusal(options.catalog, source)
  // json-render never rethrows a failed call (see json-render.ts).
  const spec = refused ? source : prepare(source)
  let host: ViewHost = options
  const store = createStateStore(spec.state ?? {})
  let confirmed = store.getSnapshot()
  const recipes = refused ? [] : refreshRecipes(spec.refresh)
  const invalidBindings = recipes.some(({ onMissing }) => onMissing === 'clear')
    ? refreshBindings(options.catalog, spec)
    : undefined
  let reads: readonly RecipeState[] = recipes.map(({ tool }) => ({
    kind: 'idle',
    tool,
  }))
  const formBlocks = new Map(
    options.catalog.blocks
      .filter((block) => block.formValue)
      .map((block) => [block.name, block.valueProp]),
  )
  const formPaths = refused
    ? []
    : Object.values(spec.elements).flatMap(({ type, props }) => {
        const prop = formBlocks.get(type)
        const binding = prop
          ? (props?.[prop] as { $bindState?: string } | undefined)
          : undefined
        return binding?.$bindState ? [binding.$bindState] : []
      })
  let phase: ActorPhase = refused
    ? { kind: 'unavailable', ...refused }
    : { kind: 'idle' }
  const listeners = new Set<() => void>()
  let lifetime = new AbortController()

  const notify = () => listeners.forEach((listener) => listener())
  const setPhase = (next: ActorPhase) => {
    phase = next
    notify()
  }
  const revertTo = (state: StateModel) => {
    // Form entries belong to the person and survive a failed submission.
    const restored = writes(state)
    for (const path of formPaths) {
      const value = store.get(path)
      if (value !== getByPath(state, path)) {
        delete restored[path]
        restored[path] = value
      }
    }
    store.update(restored)
  }

  const supersedeReads = () => {
    reads = reads.map((read) =>
      read.kind === 'reading' ? { ...read, kind: 'superseded' } : read,
    )
  }

  /** The `callTool` handler: resolves when the call worked, else rejects. */
  const call = async (params: Record<string, unknown>) => {
    const tool = String(params.tool)
    const args = (params.args ?? {}) as Args
    const { signal } = lifetime
    if (signal.aborted) {
      revertTo(confirmed)
      throw new ViewCallError('stopped', tool)
    }
    if (phase.kind !== 'idle') {
      revertTo(phase.kind === 'running' ? phase.pressed : confirmed)
      throw new ViewCallError('busy', tool)
    }

    supersedeReads()
    setPhase({
      kind: 'running',
      status: { kind: 'running', tool },
      pressed: store.getSnapshot(),
    })

    let result: ActionOutcome
    try {
      result = await until(host.onAction(tool, args, { signal }), signal, tool)
    } catch (error) {
      result = { outcome: 'failed', message: messageOf(error) }
    }

    if (signal.aborted) throw new ViewCallError('stopped', tool)
    if (result.outcome === 'done') {
      confirmed = store.getSnapshot()
      setPhase({ kind: 'idle' })
      return
    }

    revertTo(confirmed)
    if (result.outcome === 'unavailable') {
      setPhase({
        kind: 'unavailable',
        reason: 'tool-unavailable',
        tool,
        ...(result.message !== undefined && { message: result.message }),
      })
      throw new ViewCallError('unavailable', tool, result.message)
    }

    const message = result.outcome === 'failed' ? result.message : undefined
    setPhase({
      kind: 'idle',
      notice: {
        code: result.outcome,
        tool,
        ...(message !== undefined && { message }),
      },
    })
    throw new ViewCallError(result.outcome, tool, message)
  }

  const setRead = (index: number, read: RecipeState) => {
    reads = reads.map((current, i) => (i === index ? read : current))
    notify()
  }

  /** Read one recipe, joining a current read when possible. */
  const refreshRecipe = (index: number): Promise<void> | undefined => {
    const source = recipes[index]
    const current = reads[index]
    const { onRead } = host
    const { signal } = lifetime
    if (
      !source ||
      !current ||
      !onRead ||
      signal.aborted ||
      phase.kind !== 'idle'
    )
      return
    if (current.kind === 'reading') return current.settled
    if (current.kind === 'superseded') return

    const { tool } = source
    const reading = {
      kind: 'reading',
      tool,
      settled: Promise.resolve().then(async () => {
        let result: Extract<RecipeState, { kind: 'idle' | 'failed' }> = {
          kind: 'idle',
          tool,
        }
        // The slot stays occupied until this callback finishes. Only the
        // reading state can publish, so a superseded result cannot get through.
        const eligible = () => reads[index]?.kind === 'reading'
        const clear = source.onMissing === 'clear'
        let values: Record<string, unknown> | undefined
        try {
          if (!eligible()) return
          const output = await onRead(tool, source.args ?? {}, { signal })
          if (!eligible()) return
          const extracted = extract(output, source).map((entry): Extracted => {
            if ('problem' in entry || !clear) return entry
            const invalid = invalidBindings?.(entry.path, entry.value)
            return invalid?.length
              ? {
                  path: entry.path,
                  snippet: entry.snippet,
                  problem: `value cannot be shown by ${invalid.join(', ')}`,
                }
              : entry
          })
          const misses = extracted.filter((entry) => 'problem' in entry)
          values = clear
            ? Object.fromEntries(
                extracted.map((entry) => [
                  entry.path,
                  'problem' in entry ? null : entry.value,
                ]),
              )
            : extractedState(extracted)
          if (misses.length) result = { kind: 'failed', tool, misses }
        } catch (error) {
          if (clear)
            values = Object.fromEntries(
              Object.keys(source.extract).map((path) => [path, null]),
            )
          result = { kind: 'failed', tool, message: messageOf(error) }
        } finally {
          if (eligible() && values) {
            store.update(values)
            confirmed = store.getSnapshot()
          }
          // A superseded read holds its slot until it actually settles.
          setRead(index, eligible() ? result : { kind: 'idle', tool })
        }
      }),
    } as const
    setRead(index, reading)
    return reading.settled
  }

  /** Reads every recipe; resolves once the eligible reads settle. */
  const refresh = async (_sourceKind?: 'automatic') => {
    await Promise.all(recipes.map((_, index) => refreshRecipe(index)))
  }

  /** Starts waiting; the returned stop leaves any dispatched tool call alone. */
  const start = () => {
    if (lifetime.signal.aborted) lifetime = new AbortController()
    const own = lifetime
    return () => {
      if (own.signal.aborted) return
      supersedeReads()
      own.abort()
      if (phase.kind === 'running') revertTo(confirmed)
      if (phase.kind === 'running') {
        setPhase({ kind: 'idle' })
      } else notify()
    }
  }

  return {
    /** The spec as drawn (see `prepare`). */
    spec,
    /** Why it can't be drawn, fixed at creation; undefined if it can. */
    refused,
    store,
    /** json-render's handlers: one per action, its promise the call's own. */
    handlers: { callTool: call },
    phase: (): GencnPhase => (phase.kind === 'running' ? phase.status : phase),
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    /** Reads again; resolves once settled. A no-op without refresh or `onRead`. */
    refresh,
    refreshRecipe,
    readStatuses: (): readonly ReadStatus[] => reads,
    /** Replaces the host's callbacks, for the next call or read. */
    setHost: (next: ViewHost) => {
      host = next
    },
    start,
  }
}

export type ViewActor = ReturnType<typeof createViewActor>

export type Args = Record<string, unknown>

/** What became of a call. `declined`: the host asked, and the person said no. */
export type ActionOutcome =
  | { outcome: 'done' }
  /** `message` is the tool's own text, if any. */
  | { outcome: 'failed'; message?: string }
  | { outcome: 'unavailable'; message?: string }
  | { outcome: 'declined' }

/**
 * Aborting `signal` means the view stopped waiting (it went away). It must
 * never cancel an action that started: an action runs at most once. A host
 * still asking the person to approve a call treats it as a no.
 */
export type CallOptions = { signal: AbortSignal }

/**
 * Runs one tool call for the person. A call that needs approval asks here,
 * in the host's own UI, before it runs the tool.
 */
export type OnAction = (
  tool: string,
  args: Args,
  options: CallOptions,
) => Promise<ActionOutcome>

/** Calls the refresh's read tool; resolves to its output as text. */
export type OnRead = (
  tool: string,
  args: Args,
  options: CallOptions,
) => Promise<string>

/** How a view reaches its host's tools. */
export type ViewHost = { onAction: OnAction; onRead?: OnRead }

/** Why the last call didn't happen or work; hosts word it. */
export type Notice = {
  code: 'failed' | 'declined'
  tool: string
  /** The tool's own text, if it gave any. */
  message?: string
}

/** Why a view can't be used; hosts word it. */
export type Unavailable =
  | { reason: 'unknown-block'; blocks: string[] }
  /** `problems` is `checkSpec`'s text, written for a model. */
  | { reason: 'invalid-spec'; problems: string }
  | { reason: 'tool-unavailable'; tool: string; message?: string }

/** What the card is doing independently of its refresh recipes. */
export type GencnPhase =
  | { kind: 'idle'; notice?: Notice }
  | { kind: 'running'; tool: string }
  | ({ kind: 'unavailable' } & Unavailable)

/** Read status in recipe order, including errors and partial extraction misses. */
export type ReadStatus =
  | { kind: 'idle' | 'reading' | 'superseded'; tool: string }
  | { kind: 'failed'; tool: string; message?: string; misses?: Extracted[] }

type RecipeState =
  | { kind: 'idle'; tool: string }
  | { kind: 'reading' | 'superseded'; tool: string; settled: Promise<void> }
  | Extract<ReadStatus, { kind: 'failed' }>

/**
 * What a call's promise rejects with, so json-render's `onError` runs.
 * `busy`: the view was already doing something, so this click reverted.
 */
export class ViewCallError extends Error {
  constructor(
    readonly code: 'busy' | 'failed' | 'declined' | 'unavailable' | 'stopped',
    readonly tool: string,
    message?: string,
  ) {
    super(message ?? code)
  }
}

/** Why `spec` can't be drawn from `catalog`, or nothing. */
function refusal(catalog: Catalog, spec: Spec): Unavailable | undefined {
  const blocks = [
    ...new Set(
      Object.values(spec.elements ?? {})
        .map((element) => element.type)
        .filter((type) => !catalog.names.includes(type)),
    ),
  ]
  if (blocks.length) return { reason: 'unknown-block', blocks }
  const problems = checkSpec(catalog, spec)
  return problems === undefined
    ? undefined
    : { reason: 'invalid-spec', problems }
}

/** `state` as store writes, one per top-level key. */
const writes = (state: StateModel) =>
  Object.fromEntries(
    Object.entries(state).map(([key, value]) => [
      `/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`,
      value,
    ]),
  )

/** `promise`, or a `stopped` rejection once `signal` aborts: stops waiting only. */
const until = <T>(promise: Promise<T>, signal: AbortSignal, tool: string) =>
  new Promise<T>((resolve, reject) => {
    const stopped = () => reject(new ViewCallError('stopped', tool))
    if (signal.aborted) return stopped()
    signal.addEventListener('abort', stopped, { once: true })
    promise.then(resolve, reject)
  })

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

/** The running call owns the snapshot used to undo a second press. */
type ActorPhase =
  | Exclude<GencnPhase, { kind: 'running' }>
  | {
      kind: 'running'
      status: Extract<GencnPhase, { kind: 'running' }>
      pressed: StateModel
    }
