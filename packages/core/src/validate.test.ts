import { expect, test } from 'vitest'
import { z } from 'zod'
import {
  Card,
  Image,
  Stack,
  Switch,
  Stat,
  TextInput,
  checkRefresh,
  checkSpec,
  createCatalog,
  defineBlockDef,
  extract,
  toolPrompt,
  viewTools,
  type Spec,
  type Refresh,
} from './index.js'

const catalog = createCatalog([Card, Image, Stack, Switch])

// Home Assistant's real GetLiveContext output: JSON around a prose line
// and a YAML list of every device.
const live = JSON.stringify({
  success: true,
  result: [
    'Live Context: An overview of the areas and the devices in this smart home:',
    '- names: Small Dehumidifier',
    '  domain: switch',
    "  state: 'on'",
    '- names: Kitchen Light Switch',
    '  domain: switch',
    "  state: 'off'",
    '  areas: Kitchen',
  ].join('\n'),
})

const view = (): Spec & { refresh: Refresh } => ({
  root: 'card',
  state: { kitchen: true },
  elements: {
    card: { type: 'Card', props: { title: 'Lights' }, children: ['row'] },
    row: { type: 'Stack', props: { gap: 'sm' }, children: ['kitchen'] },
    kitchen: {
      type: 'Switch',
      props: { label: 'Kitchen', checked: { $bindState: '/kitchen' } },
      on: {
        turnOn: {
          action: 'callTool',
          params: {
            tool: 'HassTurnOn',
            args: { name: 'Kitchen Light Switch' },
          },
        },
        turnOff: {
          action: 'callTool',
          params: {
            tool: 'HassTurnOff',
            args: { name: 'Kitchen Light Switch' },
          },
        },
      },
      children: [],
    },
  },
  refresh: {
    tool: 'GetLiveContext',
    from: '/result',
    extract: {
      '/kitchen': {
        match: "names: Kitchen Light Switch\\n(?:  .*\\n)*?  state: '(on|off)'",
        map: { on: true, off: false },
      },
    },
  },
})

test('a well-formed view passes every check', () => {
  expect(checkSpec(catalog, view())).toBeUndefined()
})

const switchCatalog = createCatalog([Switch])

const switchView = (checked: unknown, type = 'Switch'): Spec => ({
  root: 'kitchen',
  state: { kitchen: true },
  elements: {
    kitchen: { type, props: { label: 'Kitchen', checked }, children: [] },
  },
})

test.each(['$bindState', '$state'])(
  'a one-block catalog accepts a %s prop',
  (expression) => {
    expect(
      checkSpec(switchCatalog, switchView({ [expression]: '/kitchen' })),
    ).toBeUndefined()
  },
)

test('a one-block catalog rejects an invalid literal prop', () => {
  expect(checkSpec(switchCatalog, switchView('yes'))).toContain(
    'expected boolean',
  )
})

test('a one-block catalog rejects an unknown block', () => {
  expect(checkSpec(switchCatalog, switchView(true, 'Card'))).toContain(
    'elements.kitchen.type',
  )
})

test('catches what json-render lets through, and gencn rules', () => {
  const spec = view()
  spec.elements.kitchen!.props = {
    label: 'Kitchen',
    checked: 'yes',
    className: 'x',
  }
  spec.elements.kitchen!.on!.change = {
    action: 'callTool',
    params: { tool: 'Set' },
  }
  spec.elements.row!.on = { press: { action: 'reboot' } }
  // json-render's own lifecycle stays usable: a chained callTool is fine,
  // but confirm isn't, there or anywhere: the app asks, not the view.
  spec.elements.card!.on = {
    press: {
      action: 'setState',
      params: { statePath: '/x', value: 1 },
      onSuccess: {
        action: 'callTool',
        params: { tool: 'HassTurnOn' },
        confirm: { title: 'Sure?', message: 'The app asks instead' },
      },
    },
  } as never
  // But not one that runs by itself.
  spec.elements.row!.watch = {
    '/kitchen': { action: 'callTool', params: { tool: 'HassTurnOn' } },
  } as never
  const problems = checkSpec(catalog, spec)
  for (const expected of [
    'expected boolean', // strict props
    'className',
    'change and turnOn/turnOff', // a Switch would call twice
    'no "press" event',
    'unknown "reboot"',
    'never in watch', // callTool placement
    '"card": remove "confirm"',
  ]) {
    expect(problems).toContain(expected)
  }
})

test('refresh reads HA output and must agree with the initial state', () => {
  const spec = view()
  expect(extract(live, spec.refresh)).toMatchObject([
    { path: '/kitchen', value: false },
  ])
  // The view says the light is on; the house says off.
  expect(checkRefresh(catalog, spec, live)).toContain(
    'read now false (matched "names: Kitchen Light Switch',
  )
  spec.state = { kitchen: false }
  expect(checkRefresh(catalog, spec, live)).toBeUndefined()
  // A device that isn't there is a miss, never a guess.
  spec.refresh.extract['/kitchen']!.match = "names: Porch\\n  state: '(on|off)'"
  expect(checkRefresh(catalog, spec, live)).toContain('found nothing')
  // Without from, the regexes read the JSON around the text: say where it is.
  delete spec.refresh.from
  expect(checkRefresh(catalog, spec, live)).toContain(
    'Set "from" to the field holding the text: "/result".',
  )
})

test("scale reads HA's 0-255 brightness as the percentage its tools take", () => {
  // As Aidan's HA reported a ceiling light at full brightness.
  const output =
    "- names: Ceiling Light 1\n  attributes:\n    brightness: '255'\n- names: Ceiling Light 2\n  attributes:\n    brightness: '128'\n"
  const read = (name: string) =>
    extract(output, {
      tool: 'GetLiveContext',
      extract: {
        '/b': {
          match: `names: ${name}\\n(?:  .*\\n)*?    brightness: '(\\d+)'`,
          scale: [255, 100],
        },
      },
    })
  expect(read('Ceiling Light 1')).toMatchObject([{ value: 100 }])
  // 50% set becomes 128 in HA, which reads back as 50.
  expect(read('Ceiling Light 2')).toMatchObject([{ value: 50 }])
})

test('toolPrompt lists each block, callTool and refresh, not json-render streaming', () => {
  const text = toolPrompt(catalog)
  expect(text).toContain(
    '- Switch: { label: string, description?: string, checked?: boolean, disabled?: boolean } -',
  )
  expect(text).toContain('Events: turnOn, turnOff, change.')
  expect(text).toContain('Optional `refresh`')
  expect(text).not.toContain('JSONL')
  expect(text).not.toContain('confirm')
})

test('toolPrompt marks a prop with a default as optional, typed as its inner type', () => {
  const Badge = defineBlockDef({
    name: 'Badge',
    description: 'A label.',
    props: z.object({
      text: z.string(),
      tone: z.enum(['muted', 'loud']).default('muted'),
      size: z.number().prefault(1),
    }),
  })
  expect(toolPrompt(createCatalog([Badge]))).toContain(
    '- Badge: { text: string, tone?: "muted" | "loud", size?: number } -',
  )
})

test('multiple refresh recipes use matching samples and own disjoint paths', () => {
  const { refresh, ...original } = view()
  const power = {
    ...refresh,
    extract: { '/printer/power': refresh.extract['/kitchen']! },
  }
  const progress = {
    tool: 'Topsail',
    extract: {
      '/printer/progress': { match: 'progress: (42)', as: 'number' as const },
    },
  }
  const spec: Spec = {
    ...original,
    state: { kitchen: true, printer: { power: false, progress: 42 } },
    refresh: [power, progress],
  }
  expect(checkSpec(catalog, spec)).toBeUndefined()
  expect(viewTools(spec)).toContain('Topsail')
  expect(checkRefresh(catalog, spec, live)).toContain('expected 2, got 1')
  expect(checkRefresh(catalog, spec, [live, 'progress: 42'])).toBeUndefined()
  expect(checkRefresh(catalog, spec, ['progress: 42', live])).toContain(
    'recipe 2 (Topsail)',
  )
  spec.refresh = [
    power,
    { ...progress, extract: { '/printer': { match: '(.*)' } } },
  ]
  expect(checkSpec(catalog, spec)).toContain(
    'path "/printer" overlaps recipe 1 path "/printer/power"',
  )
})

test('text inputs bind form state that refresh recipes cannot overwrite', () => {
  const formCatalog = createCatalog([TextInput])
  const spec: Spec = {
    root: 'input',
    state: { form: { name: '' } },
    elements: {
      input: {
        type: 'TextInput',
        props: { label: 'Name', value: { $bindState: '/form/name' } },
        children: [],
      },
    },
  }
  expect(checkSpec(formCatalog, spec)).toBeUndefined()
  spec.refresh = [{ tool: 'Read', extract: { '/form': { match: '(.*)' } } }]
  expect(checkSpec(formCatalog, spec)).toContain(
    'Bind the input to a separate form path',
  )
  spec.elements.input!.props!.value = { $state: '/form/name' }
  expect(checkSpec(formCatalog, spec)).toContain('bind "value"')
})

test('offline recipe samples check the extraction without requiring a matching seed', () => {
  const offlineCatalog = createCatalog([Stat])
  const spec: Spec = {
    root: 'temp',
    state: { actual: 54 },
    elements: {
      temp: {
        type: 'Stat',
        props: { label: 'Temperature', value: { $state: '/actual' } },
        children: [],
      },
    },
    refresh: {
      tool: 'Topsail',
      onMissing: 'clear',
      extract: { '/actual': { match: 'actual: (\\d+)', as: 'number' } },
    },
  }
  expect(checkSpec(offlineCatalog, spec)).toBeUndefined()
  expect(checkRefresh(offlineCatalog, spec, 'actual: 49')).toBeUndefined()
  expect(checkRefresh(offlineCatalog, spec, 'offline')).toContain(
    'found nothing',
  )
  spec.elements.temp!.props!.label = { $state: '/actual' }
  expect(checkSpec(offlineCatalog, spec)).toContain('which can be null')
})
