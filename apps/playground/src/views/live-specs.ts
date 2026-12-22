import type { Spec } from 'gencn'

// What a model would write. Field names are Topsail's and Gather's own.
export const printer: Spec = {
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

export const shopping: Spec = {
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
      type: 'TextInput',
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

const lamp = { name: 'Desk Lamp' }
const porch = { name: 'Porch Light' }

/** Home Assistant's, if it sent JSON: on and off tools, and an approval. */
export const livingRoom: Spec = {
  root: 'room',
  data: { home: { tool: 'get_home' } },
  elements: {
    room: {
      type: 'Card',
      props: { title: 'Living room', description: 'Lights and heating' },
      children: ['desk', 'brightness', 'porch', 'divider', 'mode', 'off'],
    },
    desk: {
      type: 'Switch',
      props: { label: 'Desk lamp', checked: { $state: '/data/home/desk/on' } },
      on: {
        turnOn: {
          action: 'callTool',
          params: { tool: 'turn_on', args: lamp },
        },
        turnOff: {
          action: 'callTool',
          params: { tool: 'turn_off', args: lamp },
        },
      },
      children: [],
    },
    brightness: {
      type: 'Slider',
      props: {
        label: 'Brightness',
        value: { $state: '/data/home/desk/brightness' },
        step: 5,
        unit: '%',
      },
      visible: { $state: '/data/home/desk/on' },
      on: {
        change: {
          action: 'callTool',
          params: {
            tool: 'set_light',
            args: { ...lamp, brightness: { $value: true } },
          },
        },
      },
      children: [],
    },
    porch: {
      type: 'Switch',
      props: {
        label: 'Porch light',
        description: 'Never answers, so its calls fail',
        checked: { $state: '/data/home/porch/on' },
      },
      on: {
        turnOn: {
          action: 'callTool',
          params: { tool: 'turn_on', args: porch },
        },
        turnOff: {
          action: 'callTool',
          params: { tool: 'turn_off', args: porch },
        },
      },
      children: [],
    },
    divider: { type: 'Separator', props: {}, children: [] },
    mode: {
      type: 'Select',
      props: {
        label: 'Heating (asks first)',
        value: { $state: '/data/home/heating/mode' },
        options: [
          { label: 'Off', value: 'off' },
          { label: 'Heat', value: 'heat' },
          { label: 'Auto', value: 'auto' },
        ],
      },
      on: {
        change: {
          action: 'callTool',
          params: {
            tool: 'set_heating',
            args: { mode: { $value: true } },
          },
        },
      },
      children: [],
    },
    off: {
      type: 'Button',
      props: { label: 'Lamp off for the night', variant: 'outline' },
      on: {
        press: {
          action: 'callTool',
          params: { tool: 'turn_off', args: lamp },
        },
      },
      children: [],
    },
  },
}
