import type { Update, Watch } from './host.js'

/**
 * Follows something that can only be read: now, `everyMs` after each read,
 * and whenever `refresh` is called. A read never replaces a newer one's value.
 */
export function poll(
  read: () => Promise<unknown>,
  onUpdate: (update: Update) => void,
  everyMs: number,
): Watch {
  let started = 0
  let delivered = 0
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const refresh = async () => {
    clearTimeout(timer)
    const own = ++started
    let update: Update
    try {
      update = { value: await read() }
    } catch (error) {
      update = {
        problem: error instanceof Error ? error.message : String(error),
      }
    }
    if (stopped || own < delivered) return
    delivered = own
    onUpdate(update)
    // Only the newest read schedules the next, so there's one timer.
    if (!stopped && own === started) {
      timer = setTimeout(() => void refresh(), everyMs)
    }
  }
  void refresh()

  return {
    stop: () => {
      stopped = true
      clearTimeout(timer)
    },
    refresh: () => void refresh(),
  }
}
