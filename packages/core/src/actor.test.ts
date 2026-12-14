import { expect, test } from 'vitest'
import {
  Card,
  Slider,
  Stat,
  Switch,
  TextInput,
  createCatalog,
  createViewActor,
  type ActionOutcome,
  type Spec,
} from './index.js'

const catalog = createCatalog([Card, Switch])

const lamp = (): Spec => ({
  root: 'lamp',
  state: { on: false },
  elements: {
    lamp: {
      type: 'Switch',
      props: { label: 'Lamp', checked: { $bindState: '/on' } },
      on: {
        change: {
          action: 'callTool',
          params: { tool: 'Set', args: { on: { $state: '/on' } } },
        },
      },
      children: [],
    },
  },
  refresh: {
    tool: 'Read',
    extract: {
      '/on': { match: 'lamp: (on|off)', map: { on: true, off: false } },
    },
  },
})

/** A host whose calls settle when the test says, counting each. */
function host() {
  const calls: string[] = []
  const pending: ((outcome: ActionOutcome) => void)[] = []
  return {
    calls,
    settle: (outcome: ActionOutcome) => pending.shift()!(outcome),
    onAction: (tool: string, args: Record<string, unknown>) => {
      calls.push(`${tool} ${JSON.stringify(args)}`)
      return new Promise<ActionOutcome>((resolve) => pending.push(resolve))
    },
    onRead: async () => 'lamp: on',
  }
}

/** What a switch press does: write the bound state, then call. */
const press = (actor: ReturnType<typeof createViewActor>, on: boolean) => {
  actor.store.set('/on', on)
  return actor.handlers.callTool({ tool: 'Set', args: { on } })
}

test('a one-block view with a bound prop starts idle', () => {
  const actor = createViewActor(lamp(), {
    ...host(),
    catalog: createCatalog([Switch]),
  })
  const stop = actor.start()
  expect(actor.phase()).toEqual({ kind: 'idle' })
  stop()
})

test('a view reverts every call that did not work, and only reads set what is confirmed', async () => {
  const h = host()
  const actor = createViewActor(lamp(), { ...h, catalog })
  const stop = actor.start()

  // A read sets the state the view goes back to.
  await actor.refresh()
  expect(actor.store.get('/on')).toBe(true)

  // A press while another call runs reverts at once, without a call.
  const first = press(actor, false)
  expect(actor.phase().kind).toBe('running')
  await expect(press(actor, true)).rejects.toMatchObject({ code: 'busy' })
  expect(actor.store.get('/on')).toBe(false) // the first press's input stays
  h.settle({ outcome: 'done' })
  await first
  expect(actor.phase()).toEqual({ kind: 'idle' })

  // A failed call goes back to the last confirmed state.
  const failing = press(actor, true)
  h.settle({ outcome: 'failed', message: 'no answer' })
  await expect(failing).rejects.toMatchObject({ code: 'failed' })
  expect(actor.store.get('/on')).toBe(false)
  expect(actor.phase()).toMatchObject({
    kind: 'idle',
    notice: { code: 'failed', message: 'no answer' },
  })

  // So does one the host's approval declined, which it notes.
  const asked = press(actor, true)
  h.settle({ outcome: 'declined' })
  await expect(asked).rejects.toMatchObject({ code: 'declined' })
  expect(actor.store.get('/on')).toBe(false)
  expect(actor.phase()).toEqual({
    kind: 'idle',
    notice: { code: 'declined', tool: 'Set' },
  })

  // Stopping mid-call stops waiting; the call itself carries on.
  const late = press(actor, true)
  stop()
  await expect(late).rejects.toMatchObject({ code: 'stopped' })
  h.settle({ outcome: 'done' }) // the host still finishes it
  expect(h.calls).toEqual([
    'Set {"on":false}',
    'Set {"on":true}',
    'Set {"on":true}',
    'Set {"on":true}',
  ])
})

test('independent reads are single-flight and an action supersedes the old results', async () => {
  const h = host()
  const spec = lamp()
  const power = spec.refresh
  if (!power || Array.isArray(power))
    throw new Error('Expected one power recipe')
  spec.state = { ...spec.state, progress: 0 }
  spec.refresh = [
    power,
    {
      tool: 'Topsail',
      extract: { '/progress': { match: 'progress: (\\d+)', as: 'number' } },
    },
  ]
  const pending = new Map<
    string,
    { resolve: (value: string) => void; reject: (error: Error) => void }
  >()
  const calls: string[] = []
  const actor = createViewActor(spec, {
    ...h,
    catalog,
    onRead: (tool) => {
      calls.push(tool)
      return new Promise<string>((resolve, reject) =>
        pending.set(tool, { resolve, reject }),
      )
    },
  })

  const powerRead = actor.refreshRecipe(0)
  const refresh = actor.refresh()
  expect(actor.refreshRecipe(0)).toBe(powerRead)
  expect(actor.phase().kind).toBe('idle')
  await Promise.resolve()
  expect(calls).toEqual(['Read', 'Topsail'])
  pending.get('Topsail')!.resolve('progress: 42')
  await actor.refreshRecipe(1)
  expect(actor.store.get('/progress')).toBe(42)
  expect(actor.readStatuses()[0]?.kind).toBe('reading')

  const turningOn = press(actor, true)
  expect(actor.readStatuses()[0]?.kind).toBe('superseded')
  await actor.refresh()
  h.settle({ outcome: 'done' })
  await turningOn
  expect(actor.refreshRecipe(0)).toBeUndefined()
  pending.get('Read')!.resolve('lamp: off')
  await refresh
  expect(actor.store.get('/on')).toBe(true)
  expect(actor.readStatuses()[0]?.kind).toBe('idle')

  const retry = actor.refresh()
  await Promise.resolve()
  pending.get('Read')!.reject(new Error('Offline'))
  pending.get('Topsail')!.resolve('progress: 43')
  await retry
  expect(actor.store.getSnapshot()).toEqual({ on: true, progress: 43 })
  expect(actor.readStatuses()[0]).toMatchObject({
    kind: 'failed',
    message: 'Offline',
  })
  expect(actor.phase().kind).toBe('idle')
})

test('a failed form submission keeps the typed value', async () => {
  const spec: Spec = {
    root: 'card',
    state: { form: { name: '', other: 1 } },
    elements: {
      card: { type: 'Card', props: { title: 'Job' }, children: ['name'] },
      name: {
        type: 'TextInput',
        props: { label: 'Name', value: { $bindState: '/form/name' } },
        children: [],
      },
    },
  }
  const h = host()
  const actor = createViewActor(spec, {
    ...h,
    catalog: createCatalog([Card, TextInput]),
  })
  actor.store.set('/form/name', 'First layer')
  const submit = actor.handlers.callTool({
    tool: 'Rename',
    args: { name: actor.store.get('/form/name') },
  })
  h.settle({ outcome: 'failed' })
  await expect(submit).rejects.toMatchObject({ code: 'failed' })
  expect(h.calls).toEqual(['Rename {"name":"First layer"}'])
  expect(actor.store.getSnapshot()).toEqual({
    form: { name: 'First layer', other: 1 },
  })
})

test('an offline card hydrates and clears only the unavailable source', async () => {
  const spec: Spec = {
    root: 'printer',
    state: { on: null, connection: null, actual: null, target: null },
    elements: {
      printer: {
        type: 'Card',
        props: { title: 'Printer' },
        children: ['power', 'status', 'heater'],
      },
      power: lamp().elements.lamp!,
      status: {
        type: 'Stat',
        props: { label: 'Connection', value: { $state: '/connection' } },
        children: [],
      },
      heater: {
        type: 'Slider',
        props: { label: 'Target', value: { $bindState: '/target' } },
        children: [],
        on: {
          change: {
            action: 'callTool',
            params: {
              tool: 'SetTarget',
              args: { value: { $state: '/target' } },
            },
          },
        },
      },
    },
    refresh: [
      {
        tool: 'HA',
        onMissing: 'clear',
        extract: {
          '/on': { match: 'power: (on|off)', map: { on: true, off: false } },
        },
      },
      {
        tool: 'Topsail',
        onMissing: 'clear',
        extract: {
          '/connection': { match: '"connection":"([^"]+)"' },
          '/actual': { match: '"actual":(\\d+)', as: 'number' },
          '/target': { match: '"target":(\\d+)', as: 'number' },
        },
      },
    ],
  }
  const offline = '{"connection":"offline: Can’t reach Moonraker."}'
  let topsail = offline
  const h = host()
  const actor = createViewActor(spec, {
    ...h,
    catalog: createCatalog([Card, Switch, Slider, Stat]),
    onRead: async (tool) => {
      if (tool === 'HA') return 'power: on'
      if (topsail === 'timeout') throw new Error('Timed out')
      return topsail
    },
  })

  expect(actor.refused).toBeUndefined()
  expect(actor.store.get('/target')).toBeNull()
  await actor.refresh()
  expect(actor.store.getSnapshot()).toEqual({
    on: true,
    connection: 'offline: Can’t reach Moonraker.',
    actual: null,
    target: null,
  })
  expect(actor.readStatuses()[1]).toMatchObject({
    kind: 'failed',
    misses: [{ path: '/actual' }, { path: '/target' }],
  })
  const power = press(actor, false)
  h.settle({ outcome: 'done' })
  await power
  expect(actor.store.get('/on')).toBe(false)

  topsail = '{"connection":"ready","actual":49,"target":0}'
  await actor.refreshRecipe(1)
  expect(actor.store.getSnapshot()).toEqual({
    on: false,
    connection: 'ready',
    actual: 49,
    target: 0,
  })
  expect(actor.readStatuses()[1]?.kind).toBe('idle')

  topsail = offline
  await actor.refreshRecipe(1)
  expect(actor.store.get('/actual')).toBeNull()
  expect(actor.store.get('/target')).toBeNull()

  topsail = 'timeout'
  await actor.refresh()
  expect(actor.store.getSnapshot()).toEqual({
    on: true,
    connection: null,
    actual: null,
    target: null,
  })
  expect(actor.readStatuses()[1]).toMatchObject({
    kind: 'failed',
    message: 'Timed out',
  })
  expect(actor.phase().kind).toBe('idle')
})
