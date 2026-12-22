import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useBoundProp, type BaseComponentProps } from '@json-render/react'
import { createControl } from '../control.js'
import { emitValue } from '../expressions.js'
import { problemOf } from '../view.js'

/**
 * For a block whose person changes a value, held by its prop `prop`. Draw
 * `value` (null or undefined when it's unknown) and call `set` with a new
 * one. In a form that writes the form's state. Otherwise it fires the
 * block's events, "change" unless `eventsFor` says others, and `value` is
 * what was asked for until its source catches up, or what it was before if
 * the tool fails, with why in `problem`.
 */
export function useControl<P extends object, K extends keyof P & string>(
  { props, bindings, emit }: BaseComponentProps<P>,
  prop: K,
  eventsFor: (value: NonNullable<P[K]>) => string[] = () => ['change'],
) {
  type Value = NonNullable<P[K]>
  const shown = props[prop] as Value | null | undefined
  const path = bindings?.[prop]
  const [, write] = useBoundProp<Value | null | undefined>(shown, path)

  const send = async (value: Value | null | undefined) => {
    if (value === null || value === undefined) return
    await Promise.all(
      eventsFor(value).map((event) => emitValue(emit, event, value)),
    )
  }
  const latest = useRef(send)
  useEffect(() => {
    latest.current = send
  })
  const [control] = useState(() =>
    createControl(shown, (value) => latest.current(value)),
  )
  useEffect(() => control.show(shown), [control, shown])
  const { asked, running, problem } = useSyncExternalStore(
    control.subscribe,
    control.state,
    control.state,
  )
  return {
    // Unknown wins over what was asked: there's nothing to change now.
    value: asked && shown !== null && shown !== undefined ? asked.value : shown,
    set: (value: Value) => (path ? write(value) : control.ask(value)),
    running,
    problem,
  }
}

/**
 * For a block that does something, such as a Button. `run` fires `event`,
 * with a value for `$value` if there is one, and resolves to whether it
 * worked; `problem` is why the last one didn't.
 */
export function useAction<P>({ emit }: BaseComponentProps<P>, event: string) {
  const [state, setState] = useState<{ count: number; problem?: string }>({
    count: 0,
  })
  const run = async (value?: unknown) => {
    setState(({ count }) => ({ count: count + 1 }))
    let worked = true
    let problem: string | undefined
    try {
      await emitValue(emit, event, value)
    } catch (error) {
      worked = false
      problem = problemOf(error)
    }
    setState((now) => ({
      count: now.count - 1,
      problem: worked ? now.problem : problem,
    }))
    return worked
  }
  return { run, running: state.count > 0, problem: state.problem }
}
