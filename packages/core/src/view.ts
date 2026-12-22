import { createStateStore } from '@json-render/core'
import type {
  Args,
  Host,
  Outcome,
  SourceStatus,
  Update,
  Watch,
} from './host.js'
import { CALL_TOOL } from './json-render.js'
import type { Spec } from './spec.js'

/** Why an action didn't happen: what a control's `emit` rejects with. */
export class ActionError extends Error {
  readonly code: 'failed' | 'declined'
  constructor(code: 'failed' | 'declined', message?: string) {
    super(message ?? code)
    this.code = code
  }
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

/** What to tell the person about a failed action: nothing if they said no. */
export const problemOf = (error: unknown) =>
  error instanceof ActionError && error.code === 'declined'
    ? undefined
    : messageOf(error)

/**
 * A view's data and actions, without React. Each source's whole value sits
 * at `/data/<name>`, written only here. Controls never write it: they show
 * what was asked for over it until it catches up (see `createControl`).
 */
export function createView(spec: Spec, host: Host) {
  const sources = Object.entries(spec.data ?? {})
  const store = createStateStore({ ...spec.state, data: {} })
  let statuses: Readonly<Record<string, SourceStatus>> = Object.fromEntries(
    sources.map(([name]) => [name, { kind: 'loading' }]),
  )
  const listeners = new Set<() => void>()
  let watches: Watch[] = []
  let actionProblem: string | undefined
  const changed = () => listeners.forEach((listener) => listener())

  const receive = (name: string, update: Update) => {
    const before = statuses[name]!
    let status: SourceStatus
    if ('value' in update) {
      store.set(`/data/${name}`, update.value)
      status = { kind: 'live', at: Date.now() }
    } else {
      status =
        'at' in before
          ? { kind: 'stale', at: before.at, problem: update.problem }
          : { kind: 'failed', problem: update.problem }
    }
    statuses = { ...statuses, [name]: status }
    changed()
  }

  const call = async (params: Record<string, unknown>) => {
    let outcome: Outcome
    try {
      outcome = await host.run(String(params.tool), (params.args ?? {}) as Args)
    } catch (error) {
      throw new ActionError('failed', messageOf(error))
    }
    if (outcome.outcome === 'declined') throw new ActionError('declined')
    if (outcome.outcome === 'failed') {
      throw new ActionError('failed', outcome.message ?? "That didn't work.")
    }
    // It may have changed anything the view shows.
    watches.forEach((watch) => watch.refresh?.())
  }

  return {
    store,
    handlers: {
      /** Resolves once the tool has worked, else rejects. */
      [CALL_TOOL]: async (params: Record<string, unknown>) => {
        actionProblem = undefined
        changed()
        try {
          await call(params)
        } catch (error) {
          // One the person declined isn't a problem, nor hides another's.
          actionProblem = problemOf(error) ?? actionProblem
          changed()
          throw error
        }
      },
    },
    statuses: () => statuses,
    /** Why the last action that failed did, until the next one starts. */
    actionProblem: () => actionProblem,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Follows every source until the returned function is called. */
    start: () => {
      let stopped = false
      const own = sources.map(([name, source]) =>
        host.watch(source, (update) => {
          if (!stopped) receive(name, update)
        }),
      )
      watches = own
      return () => {
        stopped = true
        own.forEach((watch) => watch.stop())
        if (watches === own) watches = []
      }
    },
  }
}
