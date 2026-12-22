---
title: Getting started
description: Install gencn, add blocks from the registry, and follow one view from the model to the screen.
---

gencn lets an agent build small interactive UI, called **views**, out of blocks you install from a shadcn registry. A view is drawn with your own shadcn components, so it follows your theme. Its controls call tools you define. The model is never called back.

## Install

```sh
npm install gencn
```

Add gencn's registry to `components.json`:

```json
{
  "registries": {
    "@gencn": "https://aidanzealley.github.io/gencn/r/{style}/{name}.json"
  }
}
```

Then add the view, which shows what the model makes, and the blocks you want. Each one installs into `components/generative/`, along with any shadcn components it needs.

```sh
npx shadcn add @gencn/view @gencn/card-block @gencn/switch-block
```

## How it fits together

This page builds one view: a card with a switch for a desk lamp. It goes through five steps, and every snippet below is part of the same app.

1. **Catalog** (`catalog.ts`): which blocks the model may use. Names, props and descriptions, no React.
2. **Show view tool** (server): a tool the model calls to show a view. Its arguments are the view, called a **spec**. The catalog describes the blocks to the model and checks the spec it sends.
3. **The spec**: JSON the model writes. It says which blocks to draw, and which of your tools each control calls.
4. **Blocks** (`blocks.ts`): the components that draw each block, installed into your app. Used in the browser.
5. **`View`** (browser): draws the spec with your blocks, keeps it live, and calls your tool when someone uses a control.

The catalog and the blocks are two lists of the same blocks, kept apart so the server never imports React. `createBlocks` takes the catalog, so a block in one list but not the other is a type error.

## 1. The catalog

```ts
// catalog.ts
import { Card, Switch, createCatalog } from 'gencn'

export const catalog = createCatalog([Card, Switch])
```

## 2. The show view tool

Give the model a tool named `show_view`. Its description is your own framing around `toolPrompt(catalog)`, which tells the model how to write a spec from these blocks.

When the model calls it, pass what it sent to `prepareSpec`. You say which sources a view may follow and which tools its controls may call. If there's a `problem`, return it to the model so it can fix the view and call again. Otherwise return the spec as the tool's result: that's what your chat UI draws in step 5.

```ts
// server: the show_view tool
import { prepareSpec, toolPrompt } from 'gencn'
import { catalog } from './catalog'
import { tools } from './tools' // your app's own, by name

export const showViewTool = {
  name: 'show_view',
  description: `Show the person controls for their devices.\n\n${toolPrompt(
    catalog,
    { sources: 'A source is { "tool": "<a read-only tool>" }.' },
  )}`,
  inputSchema: { type: 'object' },
}

export async function runShowView(input: unknown) {
  const view = await prepareSpec(catalog, input, {
    // Sources are read again and again, so only tools that change nothing.
    canRead: (source) => tools.get(String(source.tool))?.readOnly === true,
    canCall: (tool) => tools.has(tool),
    read: (source) => tools.get(String(source.tool))!.run({}),
  })
  if ('problem' in view) return { isError: true, text: view.problem }
  return { spec: view.spec, text: view.note ?? 'Shown.' }
}
```

Register these with whichever model SDK you use. The model also has your app's own tools, here `get_lamp`, `turn_on` and `turn_off`.

## 3. The spec

Asked about the desk lamp, the model calls `show_view` with this spec. It reads `get_lamp`, which returns `{ "on": true }`, and the switch calls `turn_on` or `turn_off` when someone flips it. The model only writes the binding; the model is never called again when someone flips the switch.

```json
{
  "root": "card",
  "data": { "lamp": { "tool": "get_lamp" } },
  "elements": {
    "card": {
      "type": "Card",
      "props": { "title": "Desk lamp" },
      "children": ["lamp"]
    },
    "lamp": {
      "type": "Switch",
      "props": { "label": "On", "checked": { "$state": "/data/lamp/on" } },
      "on": {
        "turnOn": {
          "action": "callTool",
          "params": { "tool": "turn_on", "args": { "device": "desk_lamp" } }
        },
        "turnOff": {
          "action": "callTool",
          "params": { "tool": "turn_off", "args": { "device": "desk_lamp" } }
        }
      },
      "children": []
    }
  }
}
```

## 4. The blocks

Pair each block in the catalog with the component you installed for it:

```ts
// blocks.ts
import { createBlocks } from 'gencn/react'
import { cardBlock } from '@/components/generative/card-block'
import { switchBlock } from '@/components/generative/switch-block'
import { catalog } from './catalog'

export const blocks = createBlocks(catalog, [cardBlock, switchBlock])
```

## 5. Draw it

Where your chat UI shows tool results, draw each `show_view` result with `View`. Give it a `host`: how to follow a source, and how to run a tool.

```ts
// host.ts
import { poll, type Args, type Host } from 'gencn'

const call = async (tool: string, args: Args = {}) => {
  const response = await fetch(`/api/tools/${tool}`, {
    method: 'POST',
    body: JSON.stringify(args),
  })
  if (!response.ok) throw new Error(await response.text())
  return response.json()
}

export const host: Host = {
  watch: (source, onUpdate) =>
    poll(() => call(String(source.tool)), onUpdate, 10_000),
  run: async (tool, args) => {
    await call(tool, args)
    return { outcome: 'done' }
  },
}
```

```tsx
// in your chat message, for each show_view result
import { View } from '@/components/generative/view'
import { blocks } from './blocks'
import { host } from './host'

{
  result.spec && <View spec={result.spec} blocks={blocks} host={host} />
}
```

`/api/tools` is an endpoint of yours. A browser can send it anything, so check who's asking and what they may run there, as for any other request.

When someone flips the switch, the view calls `run('turn_off', { device: 'desk_lamp' })`. If that throws, the switch flips back and says why. If the lamp changes some other way, the view shows it within 10 seconds.

See [Live data](/gencn/docs/live-data/) for sources that push, [Rendering](/gencn/docs/rendering/) for building your own container and asking for approval, and [Catalog and blocks](/gencn/docs/catalog/) for adding blocks.
