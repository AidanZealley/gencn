import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { JSONUIProvider, Renderer } from '@json-render/react'
import { checkSpec } from '../check.js'
import { directives } from '../expressions.js'
import type { Host, SourceStatus } from '../host.js'
import type { Spec } from '../spec.js'
import { createView } from '../view.js'
import type { ViewBlocks } from './blocks.js'

export type GencnViewOptions = { blocks: ViewBlocks; host: Host }

export type GencnView = {
  /**
   * Optional. Put it on an element, and the view follows its sources only
   * while that's on screen. Without it, it follows them while it's mounted.
   */
  ref: (element: Element | null) => void
  /** The view, or null when there's a `problem`. */
  view: ReactNode
  /** How current each of the spec's sources is, by name. The app words it. */
  sources: Readonly<Record<string, SourceStatus>>
  /**
   * Why the last action that failed did, until the next one starts. Show it
   * where it moves nothing: controls only mark themselves.
   */
  actionProblem?: string
  /** Why the spec can't be drawn: `checkSpec`'s text, written for a model. */
  problem?: string
}

let opened = 0

/** Everything that lasts as long as one spec, drawn afresh for the next. */
function open(
  content: string,
  spec: Spec,
  { catalog, registry }: ViewBlocks,
  host: Host,
) {
  const problem = checkSpec(catalog, spec)
  const live = createView(
    problem === undefined ? spec : { root: '', elements: {} },
    host,
  )
  const view: ReactNode =
    problem === undefined ? (
      <JSONUIProvider
        // Its own, so nothing typed or asked for in the last one carries over.
        key={++opened}
        registry={registry}
        store={live.store}
        handlers={live.handlers}
        directives={directives}
      >
        <Renderer spec={spec} registry={registry} />
      </JSONUIProvider>
    ) : null
  return { content, problem, live, view }
}

/**
 * Draws a view and keeps it live, while it's mounted and the page is
 * visible. A spec that says something else is a new view, which starts
 * again; an equal one changes nothing. `blocks` is read when a view starts.
 */
export function useGencnView(
  spec: Spec,
  { blocks, host }: GencnViewOptions,
): GencnView {
  const latest = useRef(host)
  useEffect(() => {
    latest.current = host
  }, [host])
  const [through] = useState<Host>(() => ({
    watch: (source, onUpdate) => latest.current.watch(source, onUpdate),
    run: (tool, args) => latest.current.run(tool, args),
  }))

  const content = useMemo(() => JSON.stringify(spec), [spec])
  const [current, setCurrent] = useState(() =>
    open(content, spec, blocks, through),
  )
  if (current.content !== content) {
    setCurrent(open(content, spec, blocks, through))
  }
  const { live, view, problem } = current
  const sources = useSyncExternalStore(
    live.subscribe,
    live.statuses,
    live.statuses,
  )

  const actionProblem = useSyncExternalStore(
    live.subscribe,
    live.actionProblem,
    live.actionProblem,
  )

  // Undefined until the app uses `ref`; null while its element is gone.
  const held = useRef<Element | null | undefined>(undefined)
  const [element, setElement] = useState(held.current)
  const ref = useCallback((next: Element | null) => {
    held.current = next
    setElement(next)
  }, [])

  useEffect(() => {
    // Gone, or just attached: this runs again once that's rendered.
    if (element === null || element !== held.current) return
    let stop: (() => void) | undefined
    let onScreen = element === undefined
    const update = () => {
      if (onScreen && !document.hidden) {
        stop ??= live.start()
      } else {
        stop?.()
        stop = undefined
      }
    }
    const observer =
      element &&
      new IntersectionObserver((entries) => {
        onScreen = !!entries.at(-1)?.isIntersecting
        update()
      })
    if (element) observer?.observe(element)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', update)
      stop?.()
    }
  }, [element, live])

  return {
    ref,
    view,
    sources,
    ...(actionProblem !== undefined && { actionProblem }),
    ...(problem !== undefined && { problem }),
  }
}
