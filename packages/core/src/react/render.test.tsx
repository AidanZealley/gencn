// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  Badge,
  Button,
  Checkbox,
  Stack,
  Stat,
  TextInput,
  createCatalog,
  type Host,
  type Spec,
  type Update,
} from '../index.js'
import { createBlocks, defineBlock } from './blocks.js'
import { useAction, useControl } from './useControl.js'
import { useGencnView } from './useGencnView.js'

const blocks = createBlocks(
  createCatalog([Badge, Button, Checkbox, Stack, Stat, TextInput]),
  [
    defineBlock(Badge, ({ props }) => <i>{props.text ?? '—'}</i>),
    defineBlock(Stack, ({ children }) => <div>{children}</div>),
    defineBlock(Stat, ({ props }) => <b>{props.value ?? '—'}</b>),
    defineBlock(Button, function ButtonBlock(block) {
      const { run } = useAction(block, 'press')
      return <button onClick={() => void run()}>{block.props.label}</button>
    }),
    defineBlock(Checkbox, function CheckboxBlock(block) {
      const { value, set, problem } = useControl(block, 'checked')
      return (
        <label>
          <input
            type="checkbox"
            checked={value ?? false}
            onChange={(event) => set(event.target.checked)}
          />
          {block.props.label}
          {problem && <em>{problem}</em>}
        </label>
      )
    }),
    defineBlock(TextInput, function TextInputBlock(block) {
      const { value, set } = useControl(block, 'value')
      return (
        <button className="type" onClick={() => set(`${value ?? ''}x`)}>
          {value}
        </button>
      )
    }),
  ],
)

// jsdom has no layout: everything put on the page is on screen.
class OnScreen {
  constructor(readonly tell: (entries: object[]) => void) {}
  observe = () => this.tell([{ isIntersecting: true }])
  disconnect = () => {}
}

let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('IntersectionObserver', OnScreen)
  document.body.innerHTML = '<main></main>'
  root = createRoot(document.querySelector('main')!)
})
afterEach(async () => {
  await act(() => root.unmount())
  vi.unstubAllGlobals()
})

const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector),
]
const texts = (selector: string) => all(selector).map((e) => e.textContent)

/** Draws `spec`; `send` is its one source, `calls` settle when told to. */
async function draw(spec: Spec) {
  let send: (update: Update) => void = () => {}
  const stop = vi.fn()
  const calls: {
    tool: string
    args: unknown
    done(): void
    fail(message: string): void
  }[] = []
  const host: Host = {
    watch: (_source, onUpdate) => {
      send = onUpdate
      return { stop }
    },
    run: (tool, args) =>
      new Promise((resolve) =>
        calls.push({
          tool,
          args,
          done: () => resolve({ outcome: 'done' }),
          fail: (message) => resolve({ outcome: 'failed', message }),
        }),
      ),
  }
  function View() {
    const { ref, view, actionProblem, problem } = useGencnView(spec, {
      blocks,
      host,
    })
    return (
      <section ref={ref}>
        {problem ?? view}
        <output>{actionProblem}</output>
      </section>
    )
  }
  await act(() => root.render(<View />))
  return { calls, stop, send: (value: unknown) => act(() => send({ value })) }
}

const list: Spec = {
  root: 'list',
  data: { items: { tool: 'list' } },
  elements: {
    list: {
      type: 'Stack',
      props: {},
      repeat: { statePath: '/data/items', key: 'id' },
      children: ['item'],
    },
    item: {
      type: 'Checkbox',
      props: { label: { $item: 'name' }, checked: { $item: 'done' } },
      on: {
        change: {
          action: 'callTool',
          params: {
            tool: 'set',
            args: { id: { $item: 'id' }, done: { $value: true } },
          },
        },
      },
      children: [],
    },
  },
}

test('rows used at once each send their own $value, and fail alone', async () => {
  const { calls, send } = await draw(list)
  await send([
    { id: 'a', name: 'A', done: false },
    { id: 'b', name: 'B', done: true },
  ])
  const boxes = () => all('input') as HTMLInputElement[]
  await act(() => boxes().forEach((box) => box.click()))
  expect(calls.map(({ args }) => args)).toEqual([
    { id: 'a', done: true },
    { id: 'b', done: false },
  ])
  expect(boxes().map((box) => box.checked)).toEqual([true, false])

  await act(async () => {
    calls[0]!.done()
    calls[1]!.fail('Stuck.')
  })
  expect(boxes().map((box) => box.checked)).toEqual([true, true])
  expect(texts('em')).toEqual(['Stuck.'])
  expect(texts('output')).toEqual(['Stuck.'])

  // A row keeps its own state by key, wherever it moves to.
  await send([
    { id: 'b', name: 'B', done: true },
    { id: 'a', name: 'A', done: true },
  ])
  expect(texts('label')).toEqual(['BStuck.', 'A'])

  // The view's own word on it lasts until something else is tried.
  await act(() => boxes()[1]!.click())
  expect(texts('output')).toEqual([''])
})

test('a value a block cannot show is missing, never NaN or a crash', async () => {
  const { send } = await draw({
    root: 'all',
    data: { printer: { resource: 'x' } },
    elements: {
      all: {
        type: 'Stack',
        props: {},
        children: ['state', 'percent', 'when', 'raw'],
      },
      state: {
        type: 'Badge',
        props: { text: { $state: '/data/printer/state' } },
        children: [],
      },
      percent: {
        type: 'Stat',
        props: {
          label: 'Done',
          value: {
            $format: 'percent',
            value: { $state: '/data/printer/progress' },
          },
        },
        children: [],
      },
      when: {
        type: 'Stat',
        props: {
          label: 'Ends',
          value: { $format: 'date', value: { $state: '/data/printer/ends' } },
        },
        children: [],
      },
      raw: {
        type: 'Stat',
        props: { label: 'Raw', value: { $state: '/data/printer/raw' } },
        children: [],
      },
    },
  })
  expect(texts('i, b')).toEqual(['—', '—', '—', '—'])
  await send({ state: 'printing', progress: 0.42, ends: 'soon', raw: {} })
  expect(texts('i, b')).toEqual(['printing', '42%', '—', '—'])
  await send({ state: null })
  expect(texts('i, b')).toEqual(['—', '—', '—', '—'])
})

test('a form keeps what is typed, and its button sends it', async () => {
  const { calls } = await draw({
    root: 'form',
    state: { form: { name: 'J' } },
    elements: {
      form: { type: 'Stack', props: {}, children: ['name', 'go'] },
      name: {
        type: 'TextInput',
        props: { label: 'Name', value: { $bindState: '/form/name' } },
        children: [],
      },
      go: {
        type: 'Button',
        props: { label: 'Go' },
        on: {
          press: {
            action: 'callTool',
            params: { tool: 'book', args: { name: { $state: '/form/name' } } },
          },
        },
        children: [],
      },
    },
  })
  await act(() => all('.type')[0]!.click())
  expect(texts('.type')).toEqual(['Jx'])
  await act(() => all('button:not(.type)')[0]!.click())
  expect(calls).toMatchObject([{ tool: 'book', args: { name: 'Jx' } }])
})

test('a broken spec is refused, with why', async () => {
  await draw({ ...list, data: {} })
  expect(texts('section')[0]).toContain('no source named "items"')
})

test('a view that goes away stops following its sources', async () => {
  const { stop } = await draw(list)
  await act(() => root.render(null))
  expect(stop).toHaveBeenCalledOnce()
})

/** A host that counts what's followed; the first source's updates go to `send`. */
function counting() {
  let following = 0
  let send: (update: Update) => void = () => {}
  const host: Host = {
    watch: (_source, onUpdate) => {
      following += 1
      send = onUpdate
      return { stop: () => void (following -= 1) }
    },
    run: async () => ({ outcome: 'done' }),
  }
  return {
    host,
    following: () => following,
    send: (value: unknown) => act(() => send({ value })),
  }
}

test('without a ref a view is live while mounted; with one, while its element is there', async () => {
  const { host, following } = counting()
  const watch = vi.spyOn(host, 'watch')
  function View({ held, open }: { held: boolean; open: boolean }) {
    const { ref, view } = useGencnView(list, { blocks, host })
    if (!held) return view
    return <section>{open && <div ref={ref}>{view}</div>}</section>
  }
  await act(() => root.render(<View key="plain" held={false} open />))
  expect(following()).toBe(1)

  watch.mockClear()
  await act(() => root.render(<View key="held" held open />))
  expect(following()).toBe(1)
  // Not once before the ref was seen, and again after.
  expect(watch).toHaveBeenCalledOnce()
  await act(() => root.render(<View key="held" held open={false} />))
  expect(following()).toBe(0)
  await act(() => root.render(<View key="held" held open />))
  expect(following()).toBe(1)
})

test('a spec that says something else starts a new view; an equal one changes nothing', async () => {
  const { host, following, send } = counting()
  const watch = vi.spyOn(host, 'watch')
  function View({ spec }: { spec: Spec }) {
    const { view, sources, problem } = useGencnView(spec, { blocks, host })
    return (
      <section data-status={sources.items?.kind}>{problem ?? view}</section>
    )
  }
  const status = () => all('section')[0]!.dataset.status
  await act(() => root.render(<View spec={list} />))
  await send([{ id: 'a', name: 'A', done: false }])
  await act(() => root.render(<View spec={structuredClone(list)} />))
  expect(watch).toHaveBeenCalledOnce()
  expect(texts('label')).toEqual(['A'])
  expect(status()).toBe('live')

  const other = structuredClone(list)
  other.data = { items: { tool: 'other' } }
  await act(() => root.render(<View spec={other} />))
  expect(watch).toHaveBeenLastCalledWith({ tool: 'other' }, expect.anything())
  expect(following()).toBe(1)
  expect(texts('label')).toEqual([])
  expect(status()).toBe('loading')

  await act(() => root.render(<View spec={{ ...list, data: {} }} />))
  expect(texts('section')[0]).toContain('no source named "items"')
  expect(following()).toBe(0)
  await act(() => root.render(<View spec={list} />))
  await send([{ id: 'b', name: 'B', done: false }])
  expect(texts('label')).toEqual(['B'])
})
