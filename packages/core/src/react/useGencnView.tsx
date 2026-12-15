import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { JSONUIProvider, Renderer } from '@json-render/react'
import { createViewActor, type ViewHost } from '../actor.js'
import { refreshRecipes, type Spec } from '../spec.js'
import type { ViewBlocks } from './blocks.js'

export type GencnViewOptions = ViewHost & {
  blocks: ViewBlocks
  /**
   * When to read the view's state: each time `ref`'s element comes on
   * screen (default), once when the view mounts, or only on `refresh()`.
   */
  readOn?: 'visible' | 'mount' | 'manual'
  /** Opt in to suggested intervals for visible views, with this minimum. */
  minRefreshIntervalMs?: number
  /** Suspend automatic reads for views with an enabled interval. */
  refreshPaused?: boolean
}

/**
 * Draws a view (see `createViewActor`). Destructure what you need; drawing
 * only `view` is always safe. The app words any feedback it shows.
 * The spec is fixed when the view is created; a new spec needs a new `key`.
 */
export function useGencnView(
  spec: Spec,
  {
    blocks,
    onAction,
    onRead,
    readOn = 'visible',
    minRefreshIntervalMs,
    refreshPaused,
  }: GencnViewOptions,
) {
  const [actor] = useState(() =>
    createViewActor(spec, { onAction, onRead, catalog: blocks.catalog }),
  )
  useEffect(
    () => actor.setHost({ onAction, onRead }),
    [actor, onAction, onRead],
  )
  useEffect(() => actor.start(), [actor])
  const phase = useSyncExternalStore(actor.subscribe, actor.phase, actor.phase)
  const reads = useSyncExternalStore(
    actor.subscribe,
    actor.readStatuses,
    actor.readStatuses,
  )
  const refresh = reads.length && onRead ? actor.refresh : undefined

  const [element, ref] = useState<Element | null>(null)
  const intervals = useMemo(
    () =>
      (actor.refused ? [] : refreshRecipes(actor.spec.refresh)).map(
        ({ suggestedIntervalMs }) =>
          suggestedIntervalMs !== undefined &&
          minRefreshIntervalMs !== undefined &&
          Number.isFinite(minRefreshIntervalMs) &&
          minRefreshIntervalMs > 0
            ? Math.min(
                Math.max(suggestedIntervalMs, minRefreshIntervalMs),
                2_147_483_647,
              )
            : undefined,
      ),
    [actor, minRefreshIntervalMs],
  )

  useEffect(() => {
    if (!refresh || readOn !== 'mount') return
    // Let React's development setup/cleanup pass finish before reading.
    let mounted = true
    queueMicrotask(() => {
      if (mounted) void refresh()
    })
    return () => {
      mounted = false
    }
  }, [refresh, readOn])

  const unavailable = phase.kind === 'unavailable'
  useEffect(() => {
    if (!refresh || readOn !== 'visible' || !element || unavailable) return

    let visible = false
    let timers: ReturnType<typeof setInterval>[] = []
    const updateTimers = () => {
      timers.forEach((timer) => clearInterval(timer))
      timers = []
      if (!visible || document.hidden || refreshPaused) return
      for (const [index, interval] of intervals.entries()) {
        if (interval !== undefined)
          timers.push(
            setInterval(() => {
              if (!document.hidden) void actor.refreshRecipe(index)
            }, interval),
          )
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      const now = !!entry?.isIntersecting
      if (now === visible) return
      visible = now
      if (visible) {
        for (const [index, interval] of intervals.entries()) {
          if (interval === undefined || (!refreshPaused && !document.hidden))
            void actor.refreshRecipe(index)
        }
      }
      updateTimers()
    })
    observer.observe(element)
    document.addEventListener('visibilitychange', updateTimers)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', updateTimers)
      timers.forEach((timer) => clearInterval(timer))
    }
  }, [actor, element, intervals, refresh, refreshPaused, readOn, unavailable])

  const { registry } = blocks
  const inert = phase.kind !== 'idle'
  const view = useMemo<ReactNode>(
    () =>
      actor.refused ? null : (
        <div inert={inert}>
          <JSONUIProvider
            registry={registry}
            store={actor.store}
            handlers={actor.handlers}
          >
            <Renderer spec={actor.spec} registry={registry} />
          </JSONUIProvider>
        </div>
      ),
    [actor, inert, registry],
  )

  return {
    /** Put on the element that holds the view, for `readOn: 'visible'`. */
    ref: ref as (element: Element | null) => void,
    /** The view's controls. Reads leave the view interactive. */
    view,
    busy: phase.kind === 'running' ? phase.kind : undefined,
    refreshing: reads.some((read) => read.kind === 'reading'),
    reads,
    notice: phase.kind === 'idle' ? phase.notice : undefined,
    problem: phase.kind === 'unavailable' ? phase : undefined,
    /** Read every recipe. Undefined if the view has no refresh. */
    refresh,
    /** Polling intervals in recipe order. Undefined entries aren't polled. */
    refreshIntervalsMs: readOn === 'visible' && refresh ? intervals : undefined,
    /** Convenience for existing single-recipe callers. */
    refreshIntervalMs:
      readOn === 'visible' && refresh && intervals.length === 1
        ? intervals[0]
        : undefined,
    phase,
  }
}
