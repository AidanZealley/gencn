import {
  useEffect,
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
  /** Put on the element that holds the view: it follows its sources only while that's on screen. */
  ref: (element: Element | null) => void
  /** The view, or null when there's a `problem`. */
  view: ReactNode
  /** How current each of the spec's sources is, by name. The app words it. */
  sources: Readonly<Record<string, SourceStatus>>
  /** Why the spec can't be drawn: `checkSpec`'s text, written for a model. */
  problem?: string
}

/**
 * Draws a view and keeps it live. The spec is fixed when the view is
 * created; a new spec needs a new `key`.
 */
export function useGencnView(
  spec: Spec,
  { blocks, host }: GencnViewOptions,
): GencnView {
  const latest = useRef(host)
  useEffect(() => {
    latest.current = host
  }, [host])
  const [live] = useState(() => {
    const problem = checkSpec(blocks.catalog, spec)
    return {
      problem,
      spec,
      ...createView(problem === undefined ? spec : { root: '', elements: {} }, {
        watch: (source, onUpdate) => latest.current.watch(source, onUpdate),
        run: (tool, args) => latest.current.run(tool, args),
      }),
    }
  })
  const sources = useSyncExternalStore(
    live.subscribe,
    live.statuses,
    live.statuses,
  )
  const [element, ref] = useState<Element | null>(null)

  useEffect(() => {
    if (!element) return
    let stop: (() => void) | undefined
    let onScreen = false
    const update = () => {
      if (onScreen && !document.hidden) {
        stop ??= live.start()
      } else {
        stop?.()
        stop = undefined
      }
    }
    const observer = new IntersectionObserver((entries) => {
      onScreen = !!entries.at(-1)?.isIntersecting
      update()
    })
    observer.observe(element)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
      stop?.()
    }
  }, [element, live])

  const { registry } = blocks
  const [view] = useState<ReactNode>(() =>
    live.problem === undefined ? (
      <JSONUIProvider
        registry={registry}
        store={live.store}
        handlers={live.handlers}
        directives={directives}
      >
        <Renderer spec={live.spec} registry={registry} />
      </JSONUIProvider>
    ) : null,
  )

  return {
    ref,
    view,
    sources,
    ...(live.problem !== undefined && { problem: live.problem }),
  }
}
