---
title: Refresh
description: Let a view read its state again from a tool, so an old view shows what's true now.
---

Without a refresh, a view shows its state from when it was generated. With one, it reads that state again from a read-only tool.

```json
{
  "state": { "printer": { "power": true, "status": "idle" } },
  "refresh": [
    {
      "tool": "ReadHomeAssistant",
      "suggestedIntervalMs": 5000,
      "extract": {
        "/printer/power": {
          "match": "power: (on|off)",
          "map": { "on": true, "off": false }
        }
      }
    },
    {
      "tool": "ReadTopsail",
      "suggestedIntervalMs": 1000,
      "extract": {
        "/printer/status": { "match": "status: (printing|idle)" }
      }
    }
  ]
}
```

Each recipe calls one read-only tool and updates its own state paths. Recipes can update sibling paths, such as `/printer/power` and `/printer/status`. An exact match or a parent and child path would give two recipes control of the same data. Existing specs can still use a single recipe object.

A failed read keeps that recipe’s last good values and appears in `reads` as `failed`. Other recipes can still update the card.

## At generation

Use `refreshRecipes(spec.refresh)` to get the recipes in order. Call each read-only tool with its recipe’s arguments, then pass the outputs in the same order to `checkRefresh(catalog, spec, outputs)`. It checks that values extract, fit their bindings, and agree with the spec’s initial state. Return any error text to the model. For one recipe, `checkRefresh` also accepts the output as a string.

## When to read

The hook calls `onRead` for each recipe. Only use tools your app would let the model call without asking. Choose when to read with `readOn`:

- `visible` (default) reads when the card comes on screen. Set `minRefreshIntervalMs` to opt into polling with each recipe’s suggested interval, subject to that minimum.
- `mount` reads once.
- `manual` reads only when you call `refresh()`.

`refresh()` asks for every recipe and can join reads that are already in progress. Reads leave controls interactive. An action supersedes outstanding reads and pauses new reads until the action settles.

## API reference

### `Refresh`

One recipe in the spec’s `refresh` field.

`suggestedIntervalMs` is an optional positive integer in milliseconds. It leaves the hook's refresh timing up to the host.

| Field     | Type                         | Description                                                                                |
| --------- | ---------------------------- | ------------------------------------------------------------------------------------------ |
| `tool`    | `string`                     | The read-only tool to call.                                                                |
| `args`    | `object?`                    | Its arguments.                                                                             |
| `from`    | `string?`                    | A JSON pointer, such as `/result`, to the text inside the output, when the output is JSON. |
| `extract` | `Record<string, Extraction>` | For each state path, such as `/lamp/on`, how to read its value. At least one.              |

### `Extraction`

How one state value is read from the output.

| Field   | Type                 | Default  | Description                                                                                                                                     |
| ------- | -------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `match` | `string`             |          | An [RE2](https://github.com/google/re2/wiki/Syntax) regex. Its first group is the value.                                                        |
| `map`   | `object?`            |          | The value for each captured text, such as `{ "on": true, "off": false }`. Any other text is a miss.                                             |
| `as`    | `'text' \| 'number'` | `'text'` | Read the captured text as is, or as a number.                                                                                                   |
| `scale` | `[read, shown]?`     |          | Converts units: the value becomes value × shown ÷ read, rounded. `[255, 100]` shows a 0–255 brightness as a percentage. Implies `as: 'number'`. |

### `checkRefresh(catalog, spec, outputs)`

From `gencn`. Checks each recipe against the matching tool output. Returns text for the model, showing what each regex matched, or `undefined` when every value extracts, fits its block and equals the spec’s `state`.

### `extract(output, refresh)`

From `gencn`. Reads each value from `output` the way `refresh` says, in linear time. Returns one `Extracted` per state path: `{ path, value, snippet }` when it read a value, or `{ path, problem, snippet? }` when it didn't. `snippet` is the text the regex matched.

`extractedState(results)` turns those into `{ [path]: value }`, or `undefined` if any missed. `patternProblem(match)` returns why a regex can't be used, such as having no group, or `undefined`.

### `refreshSchema`

From `gencn`. The Zod schema for one recipe. Use `refreshSpecSchema` for the full spec field, which also accepts an array.

See [Rendering](/gencn/docs/rendering/#api-reference) for `onRead`, `readOn` and `refresh()`.
