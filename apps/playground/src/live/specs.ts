import type { LiveSpec } from './engine'

// What a model would write. Field names are Topsail's and Gather's own.
const printer = {
  root: 'card',
  data: { printer: { resource: 'topsail://printers/voron/status' } },
  elements: {
    card: {
      type: 'Card',
      props: { title: 'Voron' },
      children: ['state', 'progress', 'readings', 'target', 'pause', 'resume'],
    },
    state: {
      type: 'Badge',
      props: {
        variant: 'secondary',
        text: {
          $cond: { $state: '/data/printer/connection', eq: 'ready' },
          $then: { $state: '/data/printer/state' },
          $else: 'Offline',
        },
      },
      children: [],
    },
    progress: {
      type: 'Progress',
      props: {
        label: { $state: '/data/printer/file' },
        value: { $state: '/data/printer/progress' },
      },
      children: [],
    },
    readings: {
      type: 'Grid',
      props: { columns: 3 },
      children: ['nozzle', 'bed', 'time'],
    },
    nozzle: {
      type: 'Stat',
      props: {
        label: 'Nozzle',
        unit: '°C',
        value: {
          $format: 'number',
          value: { $state: '/data/printer/temperatures/extruder/actual' },
          options: { maximumFractionDigits: 0 },
        },
      },
      children: [],
    },
    bed: {
      type: 'Stat',
      props: {
        label: 'Bed',
        unit: '°C',
        value: {
          $format: 'number',
          value: { $state: '/data/printer/temperatures/heater_bed/actual' },
          options: { maximumFractionDigits: 0 },
        },
      },
      children: [],
    },
    time: {
      type: 'Stat',
      props: {
        label: 'Printing for',
        value: {
          $format: 'duration',
          value: { $state: '/data/printer/printSeconds' },
        },
      },
      children: [],
    },
    target: {
      type: 'Slider',
      props: {
        label: 'Nozzle target',
        value: { $state: '/data/printer/temperatures/extruder/target' },
        max: 300,
        step: 5,
        unit: '°C',
      },
      on: {
        change: {
          action: 'callTool',
          params: {
            tool: 'set_temperature',
            args: { heater: 'extruder', target: { $value: true } },
          },
        },
      },
      children: [],
    },
    pause: {
      type: 'Button',
      props: { label: 'Pause', variant: 'outline' },
      visible: { $state: '/data/printer/state', eq: 'printing' },
      on: { press: { action: 'callTool', params: { tool: 'pause_print' } } },
      children: [],
    },
    resume: {
      type: 'Button',
      props: { label: 'Resume' },
      visible: { $state: '/data/printer/state', eq: 'paused' },
      on: { press: { action: 'callTool', params: { tool: 'resume_print' } } },
      children: [],
    },
  },
}

const shopping = {
  root: 'card',
  data: { shopping: { tool: 'list_shopping' } },
  elements: {
    card: {
      type: 'Card',
      props: { title: 'Shopping list' },
      children: ['list', 'add'],
    },
    list: {
      type: 'Stack',
      props: { gap: 'md' },
      repeat: { statePath: '/data/shopping', key: 'id' },
      children: ['item'],
    },
    item: {
      type: 'Checkbox',
      props: {
        label: { $item: 'name' },
        description: { $template: '${amounts/0/quantity} ${amounts/0/unit}' },
        checked: { $item: 'bought' },
      },
      on: {
        change: {
          action: 'callTool',
          params: {
            tool: 'set_shopping_item_bought',
            args: { id: { $item: 'id' }, bought: { $value: true } },
          },
        },
      },
      children: [],
    },
    add: {
      type: 'TextEntry',
      props: { label: 'Add an item' },
      on: {
        submit: {
          action: 'callTool',
          params: {
            tool: 'add_shopping_item',
            args: { name: { $value: true } },
          },
        },
      },
      children: [],
    },
  },
}

// Written as plain JSON, so its literals are wider than json-render's types.
export const specs = { printer, shopping } as unknown as Record<
  'printer' | 'shopping',
  LiveSpec
>
