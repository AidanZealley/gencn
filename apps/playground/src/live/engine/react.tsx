import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  JSONUIProvider,
  Renderer,
  type ComponentRegistry,
} from '@json-render/react'
import { createControl } from './control'
import { directives, emitValue } from './expressions'
import type { Host, LiveSpec } from './types'
import { createView, problemOf } from './view'

/**
 * Draws a live view. It follows its sources only while `ref`'s element is
 * on screen. `host` and `spec` are fixed when it's created; key by the spec.
 */
export function useLiveView(
  spec: LiveSpec,
  { host, registry }: { host: Host; registry: ComponentRegistry },
) {
  const [live] = useState(() => createView(spec, host))
  const statuses = useSyncExternalStore(live.subscribe, live.statuses)
  const [element, ref] = useState<Element | null>(null)

  useEffect(() => {
    if (!element) return
    let stop: (() => void) | undefined
    let onScreen = false
    const update = () => {
      const wanted = onScreen && !document.hidden
      if (wanted) stop ??= live.start()
      else {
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

  return {
    ref: ref as (element: Element | null) => void,
    statuses,
    view: (
      <JSONUIProvider
        registry={registry}
        store={live.store}
        handlers={live.handlers}
        directives={directives}
      >
        <Renderer spec={spec} registry={registry} />
      </JSONUIProvider>
    ),
  }
}

/**
 * For blocks that change a value: what to show, and `ask` to change it.
 * `send` fires the block's events for a new value.
 */
export function useControl<T>(shown: T, send: (value: T) => Promise<unknown>) {
  const latest = useRef(send)
  useEffect(() => {
    latest.current = send
  })
  const [control] = useState(() =>
    createControl<T>(shown, async (value) => {
      await latest.current(value)
    }),
  )
  useEffect(() => control.show(shown), [control, shown])
  const { asked, running, problem } = useSyncExternalStore(
    control.subscribe,
    control.state,
  )
  return {
    value: asked ? asked.value : shown,
    ask: control.ask,
    running,
    problem,
  }
}

/** For blocks that do one thing: pressed again while running, it's ignored. */
export function usePress(emit: (event: string) => void, event: string) {
  const [state, setState] = useState<{ running: boolean; problem?: string }>({
    running: false,
  })
  const busy = useRef(false)
  const press = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setState({ running: true })
    try {
      await emitValue(emit, event, undefined)
      setState({ running: false })
    } catch (error) {
      setState({ running: false, problem: problemOf(error) })
    } finally {
      busy.current = false
    }
  }, [emit, event])
  return { ...state, press }
}
