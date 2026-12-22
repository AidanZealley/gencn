import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createControl } from './control.js'
import { ActionError } from './view.js'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const flush = () => vi.advanceTimersByTimeAsync(0)

/** A `send` whose calls finish when the test says. */
function manual<T>() {
  const calls: { value: T; done(): void; fail(error: Error): void }[] = []
  const send = (value: T) =>
    new Promise<void>((resolve, reject) =>
      calls.push({ value, done: resolve, fail: reject }),
    )
  return { calls, send }
}

test('shows what was asked for until the source says so', async () => {
  const { calls, send } = manual<boolean>()
  const control = createControl<boolean>(false, send)
  control.ask(true)
  expect(control.state()).toEqual({ asked: { value: true }, running: true })
  calls[0]!.done()
  await flush()
  expect(control.state()).toEqual({ asked: { value: true }, running: false })
  control.show(true)
  expect(control.state()).toEqual({ running: false })
})

test('goes back to the source if it never catches up', async () => {
  const { calls, send } = manual<boolean>()
  const control = createControl<boolean>(false, send, 5_000)
  control.ask(true)
  calls[0]!.done()
  await vi.advanceTimersByTimeAsync(4_999)
  expect(control.state().asked).toBeDefined()
  await vi.advanceTimersByTimeAsync(1)
  expect(control.state().asked).toBeUndefined()
})

test('a failure goes back and says why; a refusal just goes back', async () => {
  const { calls, send } = manual<number>()
  const control = createControl<number>(1, send)
  control.ask(2)
  calls[0]!.fail(new ActionError('failed', 'Too hot.'))
  await flush()
  expect(control.state()).toEqual({ running: false, problem: 'Too hot.' })
  control.ask(3)
  expect(control.state().problem).toBeUndefined()
  calls[1]!.fail(new ActionError('declined'))
  await flush()
  expect(control.state()).toEqual({ running: false, problem: undefined })
})

test('asked again while running, sends only the latest, after', async () => {
  const { calls, send } = manual<number>()
  const control = createControl<number>(1, send)
  control.ask(2)
  control.ask(3)
  control.ask(4)
  expect(calls.map(({ value }) => value)).toEqual([2])
  calls[0]!.done()
  await flush()
  expect(calls.map(({ value }) => value)).toEqual([2, 4])
  // The first call's value arriving late isn't mistaken for the second's.
  control.show(2)
  expect(control.state().asked).toEqual({ value: 4 })
  control.show(4)
  calls[1]!.done()
  await flush()
  expect(control.state()).toEqual({ running: false })
})

test('ignores the source while a call runs, then believes it', async () => {
  const { calls, send } = manual<number>()
  const control = createControl<number>(1, send)
  control.ask(2)
  control.show(9)
  expect(control.state().asked).toEqual({ value: 2 })
  calls[0]!.done()
  await flush()
  expect(control.state()).toEqual({ running: false })
})

test('a problem lasts until the source says something new', async () => {
  const { calls, send } = manual<number>()
  const control = createControl<number>(1, send)
  control.ask(2)
  calls[0]!.fail(new ActionError('failed', 'Too hot.'))
  await flush()
  control.show(1)
  expect(control.state().problem).toBe('Too hot.')
  control.show(3)
  expect(control.state()).toEqual({ running: false })
})
