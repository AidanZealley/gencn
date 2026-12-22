import type { Spec } from 'gencn'
import { livingRoom, printer, shopping } from './live-specs'

const cat =
  'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/' +
  'Cat03.jpg/960px-Cat03.jpg'

/** A form with nothing live: its fields write the view's own state. */
const thermostat: Spec = {
  root: 'heating',
  state: { target: 21, mode: 'heat', boost: false },
  elements: {
    heating: {
      type: 'Card',
      props: { title: 'Heating' },
      children: ['header', 'readings', 'divider', 'target', 'mode', 'boost'],
    },
    header: {
      type: 'Stack',
      props: { direction: 'horizontal', justify: 'between' },
      children: ['name', 'status'],
    },
    name: {
      type: 'Heading',
      props: { text: 'Hallway thermostat', level: 3 },
      children: [],
    },
    status: {
      type: 'Badge',
      props: { text: 'Heating', variant: 'secondary' },
      children: [],
    },
    readings: {
      type: 'Grid',
      props: { columns: 2 },
      children: ['now', 'humidity'],
    },
    now: {
      type: 'Stat',
      props: {
        label: 'Now',
        value: 19.5,
        unit: '°C',
        caption: { $template: 'Target ${/target}°C' },
      },
      children: [],
    },
    humidity: {
      type: 'Stat',
      props: { label: 'Humidity', value: 48, unit: '%' },
      children: [],
    },
    divider: { type: 'Separator', props: {}, children: [] },
    target: {
      type: 'Slider',
      props: {
        label: 'Target',
        value: { $bindState: '/target' },
        min: 15,
        max: 28,
        step: 0.5,
        unit: '°C',
      },
      children: [],
    },
    mode: {
      type: 'Select',
      props: {
        label: 'Mode',
        value: { $bindState: '/mode' },
        options: [
          { label: 'Heat', value: 'heat' },
          { label: 'Cool', value: 'cool' },
          { label: 'Auto', value: 'auto' },
        ],
      },
      children: [],
    },
    boost: {
      type: 'Stack',
      props: { direction: 'horizontal', justify: 'between' },
      children: ['boost-button', 'boosting'],
    },
    'boost-button': {
      type: 'Button',
      props: { label: 'Boost for an hour', variant: 'outline' },
      on: {
        press: {
          action: 'setState',
          params: { statePath: '/boost', value: true },
        },
      },
      children: [],
    },
    boosting: {
      type: 'Text',
      props: { text: 'Boosting until 16:30', tone: 'muted' },
      visible: { $state: '/boost' },
      children: [],
    },
  },
}

const readings = {
  title: 'Electricity use',
  series: ['This week', 'Last week'],
  unit: 'kWh',
  rows: [
    { label: 'Mon', values: [11, 9] },
    { label: 'Tue', values: [null, 10] },
    { label: 'Wed', values: [8, 12] },
    { label: 'Thu', values: [10, 7] },
  ],
}

const data: Spec = {
  root: 'data',
  elements: {
    data: {
      type: 'Stack',
      props: {},
      children: ['line', 'breakdown', 'table', 'gallery'],
    },
    line: {
      type: 'Chart',
      props: { ...readings, variant: 'line' },
      children: [],
    },
    breakdown: {
      type: 'Collapsible',
      props: {
        summary: 'Compare daily readings',
        details: "Tuesday's reading for this week is missing.",
      },
      children: ['horizontal', 'vertical'],
    },
    horizontal: {
      type: 'Chart',
      props: { ...readings, variant: 'bar-horizontal' },
      children: [],
    },
    vertical: {
      type: 'Chart',
      props: { ...readings, variant: 'bar-vertical' },
      children: [],
    },
    table: {
      type: 'DataTable',
      props: {
        caption: 'Electricity use in kWh',
        columns: ['Day', ...readings.series],
        rows: readings.rows.map(({ label, values }) => [label, ...values]),
        sortable: true,
      },
      children: [],
    },
    gallery: {
      type: 'Carousel',
      children: [],
      props: {
        label: 'Cats',
        images: [
          {
            src: cat,
            alt: 'A tabby cat with green eyes',
            caption: 'Tabby cat',
          },
          {
            src: 'https://upload.wikimedia.org/wikipedia/commons/a/a3/June_odd-eyed-cat.jpg',
            alt: 'A white cat with one blue eye and one amber eye',
            caption: 'Odd-eyed cat',
          },
        ],
      },
    },
  },
}

const trace: Spec = {
  root: 'trace',
  state: { position: { x: 0, y: 0, z: 2 } },
  elements: {
    trace: {
      type: 'Stack',
      props: {},
      children: ['position', 'move'],
    },
    position: {
      type: 'Chart',
      props: {
        title: 'Simulated printer position',
        variant: 'trace',
        series: ['X', 'Y', 'Z'],
        unit: 'mm',
        latest: [
          { $state: '/position/x' },
          { $state: '/position/y' },
          { $state: '/position/z' },
        ],
      },
      children: [],
    },
    move: {
      type: 'Button',
      props: { label: 'Move to X 40, Y 25, Z 2' },
      on: {
        press: {
          action: 'setState',
          params: { statePath: '/position', value: { x: 40, y: 25, z: 2 } },
        },
      },
      children: [],
    },
  },
}

export const specs = {
  Printer: printer,
  Shopping: shopping,
  'Living room': livingRoom,
  Thermostat: thermostat,
  Data: data,
  Trace: trace,
}
