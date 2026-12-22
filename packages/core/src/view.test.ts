import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { poll } from './poll.js'
import type { Host, Update } from './host.js'
import { createView } from './view.js'

beforeEach(() => void vi.useFakeTimers({ now: 1_000 }))
afterEach(() => void vi.useRealTimers())

const spec = {
  root: 'a',
  elements: {},
  data: { list: { tool: 'read_list' } },
} as never

function setup(run: Host['run'] = async () => ({ outcome: 'done' })) {
  let send: (update: Update) => void = () => {}
  const refresh = vi.fn()
  const stop = vi.fn()
  const view = createView(spec, {
    watch: (_source, onUpdate) => {
      send = onUpdate
      return { refresh, stop }
    },
    run,
  })
  return { view, refresh, stop, send: (update: Update) => send(update) }
}

test('puts a whole value at /data and says how current it is', () => {
  const { view, send } = setup()
  view.start()
  expect(view.statuses()).toEqual({ list: { kind: 'loading' } })
  send({ value: [{ id: 'a' }] })
  expect(view.store.get('/data/list')).toEqual([{ id: 'a' }])
  expect(view.statuses().list).toEqual({ kind: 'live', at: 1_000 })
  vi.advanceTimersByTime(500)
  send({ problem: 'Gone.' })
  expect(view.store.get('/data/list')).toEqual([{ id: 'a' }])
  expect(view.statuses().list).toEqual({
    kind: 'stale',
    at: 1_000,
    problem: 'Gone.',
  })
})

test('a source that never had a value has failed, and hears no more once stopped', () => {
  const { view, send, stop } = setup()
  const end = view.start()
  send({ problem: 'Gone.' })
  expect(view.statuses().list).toEqual({ kind: 'failed', problem: 'Gone.' })
  end()
  expect(stop).toHaveBeenCalledOnce()
  send({ value: 1 })
  expect(view.store.get('/data/list')).toBeUndefined()
})

test('reads again after an action works, not after it fails', async () => {
  const good = setup()
  good.view.start()
  await good.view.handlers.callTool({ tool: 't' })
  expect(good.refresh).toHaveBeenCalledOnce()

  const bad = setup(async () => ({ outcome: 'failed', message: 'No.' }))
  bad.view.start()
  await expect(bad.view.handlers.callTool({ tool: 't' })).rejects.toThrow('No.')
  expect(bad.refresh).not.toHaveBeenCalled()
})

test('poll: an older read never replaces a newer one, and one timer runs', async () => {
  const reads: ((value: unknown) => void)[] = []
  const updates: Update[] = []
  const watch = poll(
    () => new Promise((resolve) => reads.push(resolve)),
    (update) => updates.push(update),
    10_000,
  )
  watch.refresh!()
  reads[1]!('new')
  await vi.advanceTimersByTimeAsync(0)
  reads[0]!('old')
  await vi.advanceTimersByTimeAsync(0)
  expect(updates).toEqual([{ value: 'new' }])
  await vi.advanceTimersByTimeAsync(10_000)
  expect(reads).toHaveLength(3)
  watch.stop()
  reads[2]!('late')
  await vi.advanceTimersByTimeAsync(20_000)
  expect(updates).toHaveLength(1)
  expect(reads).toHaveLength(3)
})
