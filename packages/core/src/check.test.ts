import { expect, test, vi } from 'vitest'
import { z } from 'zod'
import {
  Badge,
  Button,
  Card,
  Chart,
  Checkbox,
  Slider,
  Stack,
  Stat,
  Switch,
  TextInput,
  checkData,
  checkSpec,
  createCatalog,
  defineBlockDef,
  toolPrompt,
  prepareSpec,
  type Source,
  type Spec,
} from './index.js'
import { viewTools } from './calls.js'

const catalog = createCatalog([
  Badge,
  Button,
  Card,
  Chart,
  Checkbox,
  Slider,
  Stack,
  Stat,
  Switch,
  TextInput,
])

const tool = (name: string, args?: Record<string, unknown>) => ({
  action: 'callTool',
  params: { tool: name, ...(args && { args }) },
})

/** A printer to watch and heat, and a list to tick. */
const view = (): Spec => ({
  root: 'card',
  data: {
    printer: { resource: 'printer://voron/status' },
    shopping: { tool: 'list_shopping' },
  },
  elements: {
    card: { type: 'Card', props: {}, children: ['nozzle', 'target', 'list'] },
    nozzle: {
      type: 'Stat',
      props: {
        label: 'Nozzle',
        value: {
          $format: 'number',
          value: { $state: '/data/printer/nozzle/actual' },
        },
      },
      children: [],
    },
    target: {
      type: 'Slider',
      props: {
        label: 'Target',
        value: { $state: '/data/printer/nozzle/target' },
      },
      on: { change: tool('set_temperature', { target: { $value: true } }) },
      children: [],
    },
    list: {
      type: 'Stack',
      props: {},
      repeat: { statePath: '/data/shopping', key: 'id' },
      children: ['item'],
    },
    item: {
      type: 'Checkbox',
      props: {
        label: { $item: 'name' },
        description: { $item: 'note' },
        checked: { $item: 'bought' },
      },
      on: {
        change: tool('set_bought', {
          id: { $item: 'id' },
          bought: { $value: true },
        }),
      },
      children: [],
    },
  },
})

const values = () => ({
  printer: { nozzle: { actual: 209.4, target: 210 } },
  shopping: [
    { id: 'a', name: 'Milk', bought: false },
    { id: 'b', name: 'Eggs', bought: true, note: '12' },
  ],
})

/** What `checkSpec` says of `view()` once `change` has been at it. */
const after = (change: (spec: Spec) => void) => {
  const spec = view()
  change(spec)
  return checkSpec(catalog, spec)
}

test('a live view passes, and lists the tools it calls', () => {
  expect(checkSpec(catalog, view())).toBeUndefined()
  expect(viewTools(view())).toEqual(['set_temperature', 'set_bought'])
})

test('a live list and a form can share a view', () => {
  expect(after((spec) => (spec.state = { form: { name: '' } }))).toBeUndefined()
})

test('a form passes: bound fields and a button that reads them', () => {
  const spec: Spec = {
    root: 'form',
    state: { form: { name: '', outside: false } },
    elements: {
      form: { type: 'Stack', props: {}, children: ['name', 'outside', 'go'] },
      name: {
        type: 'TextInput',
        props: { label: 'Name', value: { $bindState: '/form/name' } },
        children: [],
      },
      outside: {
        type: 'Switch',
        props: { label: 'Outside', checked: { $bindState: '/form/outside' } },
        children: [],
      },
      go: {
        type: 'Button',
        props: { label: 'Book' },
        on: { press: tool('book', { name: { $state: '/form/name' } }) },
        children: [],
      },
    },
  }
  expect(checkSpec(catalog, spec)).toBeUndefined()
  spec.state = { form: { outside: 'yes' } }
  const problems = checkSpec(catalog, spec)
  expect(problems).toContain('valid initial value at "/form/name"')
  expect(problems).toContain('valid initial value at "/form/outside"')
})

test('a control has one owner: a source or a form, never both or neither', () => {
  expect(
    after((spec) => {
      delete spec.elements.target!.on
    }),
  ).toContain('does nothing')
  expect(
    after((spec) => {
      spec.state = { target: 1 }
      spec.elements.target!.props!.value = { $bindState: '/target' }
    }),
  ).toContain('both $bindState and "on"')
  expect(
    after((spec) => {
      delete spec.elements.target!.on
      spec.elements.target!.props!.value = {
        $bindState: '/data/printer/nozzle/target',
      }
    }),
  ).toContain('only its source changes')
})

test('a source must be declared, and only it writes its value', () => {
  expect(
    after((spec) => {
      delete spec.data!.printer
    }),
  ).toContain('no source named "printer"')
  expect(
    after((spec) => {
      spec.elements.list!.repeat!.statePath = '/data/todo'
    }),
  ).toContain('no source named "todo"')
  expect(
    after((spec) => {
      spec.state = { data: {} }
    }),
  ).toContain('"data" is where sources go')
  expect(
    after((spec) => {
      spec.elements.target!.on!.change = {
        action: 'setState',
        params: { statePath: '/data/printer', value: 1 },
      }
    }),
  ).toContain('writes to /data')
  expect(
    after((spec) => {
      spec.elements.target!.on!.change = {
        ...tool('set_temperature', { target: { $value: true } }),
        onSuccess: { set: { '/data/printer/nozzle/target': 1 } },
      } as never
    }),
  ).toContain('writes to /data')
})

test('catches what json-render lets through', () => {
  const problems = after((spec) => {
    spec.elements.nozzle!.props = {
      label: 'Nozzle',
      value: { $value: true },
      caption: { $computed: 'shout' },
      className: 'x',
    }
    const { target, item, card } = spec.elements
    target!.on = {
      change: { ...tool('set'), confirm: { title: 'Sure?', message: '!' } },
    } as never
    item!.on = {
      change: tool('a'),
      turnOn: { ...tool('b'), onError: { set: {} } },
    } as never
    card!.watch = { '/x': tool('set') } as never
  })
  for (const expected of [
    'className',
    '"$value": true } only works in',
    'no "$computed" expression',
    'remove "confirm"',
    'remove "onError"',
    'would call twice',
    'never in watch',
  ]) {
    expect(problems).toContain(expected)
  }
})

test('an event or action that does not exist is refused, by name', () => {
  const problems = after((spec) => {
    spec.elements.target!.on = { wiggle: { action: 'reboot' } }
  })
  expect(problems).toContain('no "wiggle" event')
  expect(problems).toContain('unknown "reboot"')
})

test('$value only works in the first action of an event', () => {
  expect(
    after((spec) => {
      spec.elements.target!.on!.change = [
        tool('first'),
        tool('second', { target: { $value: true } }),
      ]
    }),
  ).toContain('only works in the args of an event')
})

test('expressions inside a list wait for their values', () => {
  const chart = (latest: unknown): Spec => ({
    root: 'c',
    data: { printer: {} },
    elements: {
      c: {
        type: 'Chart',
        props: { title: 'X', variant: 'trace', series: ['X'], latest },
        children: [],
      },
    },
  })
  expect(
    checkSpec(catalog, chart([{ $state: '/data/printer/x' }])),
  ).toBeUndefined()
  expect(checkSpec(catalog, chart(['far']))).toContain('expected number')
})

test('checkData passes values that fit; a field some rows have is there', () => {
  expect(checkData(catalog, view(), values())).toEqual({})
})

test('checkData names a missing field and what there is instead', () => {
  const spec = view()
  spec.elements.nozzle!.props!.value = { $state: '/data/printer/nozzle/temp' }
  spec.elements.item!.props!.label = { $item: 'title' }
  const { wrong, missing } = checkData(catalog, spec, values())
  expect(wrong).toBeUndefined()
  expect(missing).toContain('"/data/printer/nozzle/temp"')
  expect(missing).toContain('There is: actual, target.')
  expect(missing).toContain('item field "title"')
  expect(missing).toContain('There is: id, name, bought.')
})

test('checkData says what a block cannot show, or repeat over', () => {
  const spec = view()
  spec.elements.nozzle!.props!.value = { $state: '/data/printer/nozzle' }
  spec.elements.list!.repeat!.statePath = '/data/printer'
  const { wrong } = checkData(catalog, spec, values())
  expect(wrong).toContain('"nozzle".value can\'t show {"actual":209.4')
  expect(wrong).toContain('"list" repeats over')
})

test('toolPrompt teaches live data only when the app has sources', () => {
  const plain = toolPrompt(catalog)
  expect(plain).not.toContain('/data')
  expect(plain).not.toContain('JSONL')
  expect(plain).toContain(
    '- Switch: { label: string, description?: string, checked?: boolean, disabled?: boolean } -',
  )
  expect(plain).toContain('Events: turnOn, turnOff, change.')
  const live = toolPrompt(catalog, {
    sources: 'A source is { "tool": "<name>" }.',
  })
  expect(live).toContain('A source is { "tool": "<name>" }.')
  expect(live).toContain('/data/<name>')
})

test('toolPrompt marks a prop with a default as optional', () => {
  const Tag = defineBlockDef({
    name: 'Tag',
    description: 'A label.',
    props: z.object({
      text: z.string(),
      tone: z.enum(['muted', 'loud']).default('muted'),
      size: z.number().prefault(1),
    }),
  })
  expect(toolPrompt(createCatalog([Tag]))).toContain(
    '- Tag: { text: string, tone?: "muted" | "loud", size?: number } -',
  )
})

const allowed = { canRead: () => true, canCall: () => true }

test('prepareSpec mends a view, and refuses what is not one or is not allowed', async () => {
  const { visible, ...props } = { visible: true, label: 'Nozzle', value: '1' }
  const misplaced = view()
  misplaced.elements.nozzle!.props = { ...props, visible }
  const mended = await prepareSpec(catalog, misplaced, allowed)
  expect('spec' in mended && mended.spec.elements.nozzle).toMatchObject({
    visible: true,
    props,
  })

  for (const input of [
    undefined,
    'a view',
    {},
    { root: 'a', elements: null },
  ]) {
    expect(await prepareSpec(catalog, input, allowed)).toEqual({
      problem: expect.any(String),
    })
  }

  const read = vi.fn()
  const refused = await prepareSpec(catalog, view(), {
    canRead: async (source) => source.tool !== 'list_shopping',
    canCall: (name) => name !== 'set_temperature',
    read,
  })
  const { problem } = refused as { problem: string }
  expect(problem).toContain('"shopping" in data: {"tool":"list_shopping"}')
  expect(problem).toContain('no tool "set_temperature"')
  expect(problem).not.toContain('printer')
  // Nothing is read for a view that won't be shown.
  expect(read).not.toHaveBeenCalled()
})

test('prepareSpec checks real values, and only notes what cannot be read now', async () => {
  const read = (source: Source) =>
    source.tool ? values().shopping : values().printer
  expect(await prepareSpec(catalog, view(), { ...allowed, read })).toEqual({
    spec: view(),
  })

  const wrong = view()
  wrong.elements.list!.repeat!.statePath = '/data/printer'
  expect(await prepareSpec(catalog, wrong, { ...allowed, read })).toMatchObject(
    { problem: expect.stringContaining('"list" repeats over') },
  )

  const offline = await prepareSpec(catalog, view(), {
    ...allowed,
    read: async (source) => {
      if (source.resource) throw new Error('The printer is off.')
      return [{ id: 1 }]
    },
  })
  const { note } = offline as { note: string }
  expect(note).toContain('"printer": The printer is off.')
  // Its fields are unknown, not missing; the list's really are.
  expect(note).not.toContain('/data/printer')
  expect(note).toContain('item field "name"')
})
