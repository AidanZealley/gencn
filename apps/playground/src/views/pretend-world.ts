import { poll, type Args, type Host, type Outcome, type Source } from 'gencn'

// A pretend printer, shopping list and living room: the first two shaped as
// Topsail and Gather return them. The printer pushes each change; the others
// can only be read. Changing the heating asks first, as an app would.

export type Settings = {
  printerOffline: boolean
  /** Neither app can be reached: not the same as a printer that's off. */
  disconnected: boolean
  failing: boolean
  slow: boolean
}
export type Call = { id: number; text: string; result: string }

/** A call waiting for the person to allow it. */
export type Approval = {
  tool: string
  args: Args
  answer: (allowed: boolean) => void
}

type World = {
  settings: Settings
  calls: readonly Call[]
  approval?: Approval
}

const POLL_MS = 10_000
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let world: World = {
  settings: {
    printerOffline: false,
    disconnected: false,
    failing: false,
    slow: false,
  },
  calls: [],
}
const listeners = new Set<() => void>()
const change = (next: Partial<World>) => {
  world = { ...world, ...next }
  listeners.forEach((listener) => listener())
}

const printer = {
  state: 'printing',
  progress: 0.42,
  printSeconds: 4980,
  extruder: { actual: 209.4, target: 210 },
  bed: { actual: 60.1, target: 60 },
}
const printerListeners = new Set<() => void>()
const printerChanged = () => printerListeners.forEach((listener) => listener())

const printerStatus = () =>
  world.settings.printerOffline
    ? { printer: 'voron', connection: 'offline: EHOSTUNREACH' }
    : {
        printer: 'voron',
        connection: 'ready',
        state: printer.state,
        file: 'cable-clip-x12.gcode',
        progress: printer.progress,
        printSeconds: printer.printSeconds,
        temperatures: {
          extruder: { ...printer.extruder },
          heater_bed: { ...printer.bed },
        },
      }

setInterval(() => {
  for (const heater of [printer.extruder, printer.bed]) {
    const gap = heater.target - heater.actual
    heater.actual += Math.max(-6, Math.min(6, gap)) + (Math.random() - 0.5)
  }
  if (printer.state === 'printing') {
    printer.progress = Math.min(1, printer.progress + 0.001)
    printer.printSeconds += 1
  }
  printerChanged()
}, 1_000)

type Item = {
  id: string
  name: string
  bought: boolean
  amounts: { quantity: number; unit?: string }[]
  recipeAmounts: []
}
let nextId = 1
const item = (name: string, quantity?: number, unit?: string): Item => ({
  id: `item-${nextId++}`,
  name,
  bought: false,
  amounts: quantity === undefined ? [] : [{ quantity, unit }],
  recipeAmounts: [],
})
let shopping = [
  item('Milk', 2, 'l'),
  item('Eggs', 12),
  item('Flour', 500, 'g'),
  item('Tomatoes', 6),
  item('Coffee'),
]

const home = {
  desk: { on: true, brightness: 60 },
  porch: { on: false },
  heating: { mode: 'heat' },
}

const reads: Record<string, () => unknown> = {
  list_shopping: () => shopping,
  get_home: () => home,
}

const tools: Record<string, (args: Args) => void> = {
  turn_on: () => void (home.desk.on = true),
  turn_off: () => void (home.desk.on = false),
  set_light: ({ brightness }) =>
    void (home.desk.brightness = Number(brightness)),
  set_heating: ({ mode }) => void (home.heating.mode = String(mode)),
  pause_print: () => void (printer.state = 'paused'),
  resume_print: () => void (printer.state = 'printing'),
  set_temperature: ({ target }) =>
    void (printer.extruder.target = Number(target)),
  set_shopping_item_bought: ({ id, bought }) => {
    shopping = shopping.map((row) =>
      row.id === id ? { ...row, bought: bought === true } : row,
    )
  },
  add_shopping_item: ({ name }) =>
    void (shopping = [...shopping, item(String(name))]),
}

let nextCall = 1
const allowed = (tool: string, args: Args) =>
  new Promise<boolean>((resolve) =>
    change({
      approval: {
        tool,
        args,
        answer: (yes) => {
          change({ approval: undefined })
          resolve(yes)
        },
      },
    }),
  )

async function run(tool: string, args: Args): Promise<Outcome> {
  if (tool === 'set_heating' && !(await allowed(tool, args))) {
    return { outcome: 'declined' }
  }
  const id = nextCall++
  const said = Object.values(args).join(', ')
  const log = (result: string) =>
    change({
      calls: world.calls.map((call) =>
        call.id === id ? { ...call, result } : call,
      ),
    })
  change({
    calls: [...world.calls, { id, text: `${tool}(${said})`, result: '…' }],
  })
  // Decided as it's sent, so a switch flicked meanwhile affects the next.
  const { failing, slow, disconnected, printerOffline } = world.settings
  await wait(slow ? 2_500 : 250)
  const forPrinter = /print|temperature/.test(tool)
  const problem = disconnected
    ? "Can't be reached."
    : forPrinter && printerOffline
      ? "The printer isn't connected."
      : failing || args.name === 'Porch Light'
        ? "That didn't work. Try again."
        : undefined
  if (problem) {
    log('failed')
    return { outcome: 'failed', message: problem }
  }
  tools[tool]!(args)
  if (forPrinter) printerChanged()
  log('done')
  return { outcome: 'done' }
}

/** A source's value now, as a tool or resource read gives it. */
export const valueOf = (source: Source) =>
  structuredClone(
    'tool' in source ? reads[String(source.tool)]?.() : printerStatus(),
  )

export const host: Host = {
  watch: (source, onUpdate) => {
    if ('tool' in source) {
      return poll(
        async () => {
          await wait(150)
          if (world.settings.disconnected) throw new Error("Can't be reached.")
          return valueOf(source)
        },
        onUpdate,
        POLL_MS,
      )
    }
    const send = () =>
      onUpdate(
        world.settings.disconnected
          ? { problem: "Can't be reached." }
          : { value: printerStatus() },
      )
    printerListeners.add(send)
    send()
    return { stop: () => void printerListeners.delete(send) }
  },
  run,
}

const others = ['Butter', 'Bananas', 'Rice', 'Olive oil', 'Cheese', 'Bread']

/** What the page's controls change, as if elsewhere. */
export const pretend = {
  get: () => world,
  subscribe: (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  set: (settings: Partial<Settings>) => {
    change({ settings: { ...world.settings, ...settings } })
    printerChanged()
  },
  someoneAdds: () => {
    const name = others[(nextId - 6) % others.length] ?? 'Butter'
    shopping = [...shopping, item(name)]
  },
  someoneTicks: () => {
    const row = shopping.find(({ bought }) => !bought)
    if (row) {
      shopping = shopping.map((each) =>
        each === row ? { ...row, bought: true } : each,
      )
    }
  },
}
