import { problemOf } from './view.js'

export type ControlState<T> = {
  /** What was asked for, while the source hasn't caught up. */
  asked?: { value: T }
  running: boolean
  /** Why the last change didn't work, until the source says something new. */
  problem?: string
}

/**
 * One control's own changes, laid over the value its source gives. It shows
 * what was asked for at once and sends one call at a time; asked again
 * meanwhile, it sends the latest after. A failure goes back to the source's
 * value. Once a call works, the source has `settleMs` to show something new
 * before its value is believed again: devices can be slow to say.
 */
export function createControl<T>(
  shown: T,
  send: (value: T) => Promise<void>,
  settleMs = 5_000,
) {
  let state: ControlState<T> = { running: false }
  let before = shown
  /** What was asked for while a call ran: only the latest is sent. */
  let queued: { value: T } | undefined
  const takeQueued = () => {
    const taken = queued
    queued = undefined
    return taken
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<() => void>()
  const become = (value: ControlState<T>) => {
    state = value
    listeners.forEach((listener) => listener())
  }

  const run = async (first: T) => {
    let value = first
    for (;;) {
      before = shown
      try {
        await send(value)
      } catch (error) {
        queued = undefined
        become({ running: false, problem: problemOf(error) })
        return
      }
      const latest = takeQueued()
      if (!latest || latest.value === value) break
      value = latest.value
    }
    if (shown === value || shown !== before) {
      become({ running: false })
      return
    }
    become({ asked: { value }, running: false })
    timer = setTimeout(() => become({ running: false }), settleMs)
  }

  return {
    state: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** The person asks for `value`. */
    ask: (value: T) => {
      clearTimeout(timer)
      const { running } = state
      become({ asked: { value }, running: true })
      if (running) queued = { value }
      else void run(value)
    },
    /** The source's value now. */
    show: (value: T) => {
      if (value === shown) return
      shown = value
      if ((state.asked || state.problem) && !state.running) {
        clearTimeout(timer)
        become({ running: false })
      }
    },
  }
}
