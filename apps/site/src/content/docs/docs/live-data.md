---
title: Live data
description: Name a view's sources and gencn keeps it up to date, whether your app polls or is pushed each change.
---

A view names the **sources** it shows, and reads their values from its state.

```json
{
  "root": "nozzle",
  "data": {
    "printer": { "resource": "topsail://printers/voron/status" }
  },
  "elements": {
    "nozzle": {
      "type": "Stat",
      "props": {
        "label": "Nozzle",
        "unit": "°C",
        "value": { "$state": "/data/printer/temperatures/extruder/actual" }
      },
      "children": []
    }
  }
}
```

Each source's whole JSON value is at `/data/<name>`, and only your app writes it. A source is an object in your app's own terms: gencn never looks inside. Tell the model how to write one with `toolPrompt`'s [`sources`](/gencn/docs/catalog/#toolpromptcatalog-options).

## Follow a source

Your app gives `useGencnView` a `host` with a `watch` function. Call `onUpdate` with the value as soon as you know it, then each time it changes.

```ts
import { poll, type Host } from 'gencn'

const watch: Host['watch'] = (source, onUpdate) => {
  // Pushed: an MCP resource subscription, a webhook, a socket.
  if ('resource' in source) {
    const stop = subscribe(source.resource, (value) => onUpdate({ value }))
    return { stop }
  }
  // Read: now, every 10 seconds, and after each action in the view.
  return poll(() => callTool(source.tool, source.args), onUpdate, 10_000)
}
```

A view follows its sources while it's mounted and the page is visible, and `View` only while it's on screen. Only read with tools your app would let the model call without asking: `prepareSpec`'s [`canRead`](/gencn/docs/catalog/#preparespeccatalog-input-options) is where you say which.

## When a source can't be reached

Call `onUpdate({ problem: 'Why' })`. The view keeps the last value, and its status becomes `stale`, with when that value came. Show that in your own words (see [Rendering](/gencn/docs/rendering/#how-current-a-view-is)).

That's different from a source that answers without a field, such as a printer that's switched off. A value that is missing, or that a block can't show, is drawn as "—".

## Lists

Give a `Stack` or `Grid` a `repeat`, and its children are drawn for each item:

```json
{
  "type": "Stack",
  "props": {},
  "repeat": { "statePath": "/data/shopping", "key": "id" },
  "children": ["item"]
}
```

```json
{
  "type": "Checkbox",
  "props": {
    "label": { "$item": "name" },
    "checked": { "$item": "bought" }
  },
  "on": {
    "change": {
      "action": "callTool",
      "params": {
        "tool": "set_bought",
        "args": { "id": { "$item": "id" }, "bought": { "$value": true } }
      }
    }
  },
  "children": []
}
```

`{ "$value": true }` is the control's new value. It works in the args of an event's first action.

## When someone uses a control

A control shows what was asked for at once, and only that control waits. Asked again meanwhile, it sends the latest value next. When the tool works, every source with a `refresh` is read again, and the control has up to 5 seconds to see its source change before it shows the source's value again. When the tool fails, the control goes back and says why.

## Formatting

`{ "$format": "percent", "value": { "$state": "/data/printer/progress" } }` formats a value: `number`, `percent` (from 0 to 1), `currency`, `date` or `duration` (from seconds). `options` takes [`Intl`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl) options.

## Check against real values

Give [`prepareSpec`](/gencn/docs/catalog/#preparespeccatalog-input-options) a `read`, and it reads each source once and checks the view against what came back:

- A value a block can't show, or a `repeat` over something that isn't a list, is a `problem` for the model to fix.
- A field that isn't there is a `note`, with the fields that are. It may be a mistake, or a field that comes and goes, so the view is still shown.
- A source that can't be read now is a `note` too.

## API reference

### `Host`

| Function                  | Description                                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| `watch(source, onUpdate)` | Follows a source. Returns a `Watch`: `{ stop, refresh? }`. Give `refresh` when reading again could help. |
| `run(tool, args)`         | Runs a tool for the person. See [Rendering](/gencn/docs/rendering/#run).                                 |

An `Update` is `{ value }` or `{ problem }`.

### `poll(read, onUpdate, everyMs)`

From `gencn`. Calls `read` now, `everyMs` after each read, and on `refresh()`. A read never replaces the value of one that started later. If `read` throws, that's a `problem`. Returns a `Watch`.

### `checkData(catalog, spec, values)`

From `gencn`. Checks a spec that passed `checkSpec` against its sources' values, by name. Leave out a source you couldn't read. Returns `{ wrong?, missing? }`, each text for the model. `prepareSpec` does this for you.
