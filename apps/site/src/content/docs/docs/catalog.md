---
title: Catalog and blocks
description: What a block is, how the catalog and the installed blocks pair up, and what checkSpec enforces.
---

A **block** has two halves:

- **Its definition** comes from `gencn`: a name, a description written for the model, props (zod) and events. It contains no React.
- **Its component** is installed from the registry into `components/generative/`. The file is yours to edit, like any shadcn component.

## The catalog

`createCatalog([...])` lists the blocks your views can use. List them one by one, so an update to gencn never offers the model a block you haven't installed. The catalog is React-free, so a server can import it.

`createBlocks(catalog, [...])` pairs each definition with its installed component. A block missing from either list is a type error:

```
Property '"Missing blocks:"' is missing … { "Missing blocks:": "Slider" }
```

## Adding a block

1. `npx shadcn add @gencn/select-block`
2. Add `Select` to `catalog.ts`.
3. Add `selectBlock` to `blocks.ts`.

## Writing your own block

Define its React-free half with `defineBlockDef`, and its props with the `z` gencn exports, so your schemas and gencn's share one zod. Put it where the catalog can import it:

```ts
// rating.ts
import { defineBlockDef, z } from 'gencn'

export const Rating = defineBlockDef({
  name: 'Rating',
  description: 'Picks a score from 1 to 5, such as for a review.',
  props: z.object({
    label: z.string(),
    value: z.number().int().min(1).max(5).nullable().optional(),
  }),
  valueProp: 'value',
  events: ['change'],
})
```

Then draw it with `defineBlock`, which types the component's props from the definition. `useControl` gives you the value to show and a `set` to change it:

```tsx
// components/generative/rating-block.tsx
import { defineBlock, useControl } from 'gencn/react'
import { Rating } from '@/rating'

export const ratingBlock = defineBlock(Rating, function RatingBlock(block) {
  const { value, set, problem } = useControl(block, 'value')
  return (
    <fieldset aria-invalid={problem !== undefined}>
      <legend>{block.props.label}</legend>
      {[1, 2, 3, 4, 5].map((score) => (
        <button
          key={score}
          aria-pressed={value === score}
          onClick={() => set(score)}
        >
          {score}
        </button>
      ))}
    </fieldset>
  )
})
```

`problem` is why the last change failed. Mark the control with it, but leave the words to the view, which has a place for them that moves nothing (see [Rendering](/gencn/docs/rendering/)).

Any prop can be missing, whatever its schema says, because live values come and go. A value that doesn't fit the schema counts as missing. The types make you handle it.

Add `Rating` to the catalog and `ratingBlock` to the blocks, like any other.

## The prompt

`toolPrompt(catalog, { sources })` writes what the model needs: the spec's shape, live data, expressions, `callTool`, and one line for each block. Put your own framing around it, such as what views are for and when to show one.

## Checking what the model sends

`prepareSpec` does it all, in one call: it mends what it safely can, checks the spec, asks your app about each source and tool, and checks the view against its sources' real values. See [`prepareSpec`](#preparespeccatalog-input-options).

The spec itself must pass `checkSpec`:

- The tree, block names and props: strict, so the model can't use props a block doesn't have.
- Events, and the actions they're bound to.
- `callTool` only runs from something a person does in an element's `on`, never from `watch`.
- No `confirm` or `onError`: your app asks for approval inside `run` (see [Approval](/gencn/docs/rendering/#approval)), and a control that fails goes back by itself.
- Every source a view reads is in its `data`, and nothing in the view writes to `/data`.
- A control calls a tool, or is a form field a `Button` sends: never both, and never neither.

It returns text written for the model, or `undefined` when the spec passes. To check the arguments of each `callTool` too, use [`toolCalls`](#toolcallsspec).

## API reference

### `createCatalog(blocks)`

From `gencn`. Takes an array of block definitions and returns a `Catalog`. Throws if two blocks share a name.

| Field        | Description                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| `blocks`     | The definitions, as given.                                                                               |
| `names`      | Their names.                                                                                             |
| `jsonRender` | json-render's catalog of the same blocks, with `callTool`. Its props are open: gencn checks them itself. |

### `createBlocks(catalog, blocks)`

From `gencn/react`. Takes the catalog and an array of installed blocks (from `defineBlock`), and returns `ViewBlocks`, which `useGencnView` draws with: `{ catalog, registry }`, where `registry` is json-render's. A block missing from either list doesn't compile (the `ExactCover` type does that), and a block listed twice throws.

### `defineBlockDef(def)`

From `gencn`. Returns `def`, typed as a `BlockDef`.

| Field         | Type          | Description                                                           |
| ------------- | ------------- | --------------------------------------------------------------------- |
| `name`        | `string`      | What specs call it, such as `Rating`. Unique in a catalog.            |
| `description` | `string`      | What it's for, written for the model. It goes in `toolPrompt`.        |
| `props`       | `z.ZodObject` | Its props. Make a prop `.optional()` when the model may leave it out. |
| `slots`       | `string[]?`   | `['default']` when it takes children.                                 |
| `valueProp`   | `string?`     | The prop that holds the value a person changes.                       |
| `events`      | `string[]?`   | What a person can do with it, which a spec binds to actions in `on`.  |

`gap` is the `'sm' | 'md' | 'lg'` enum gencn's layout blocks use for spacing, for blocks of your own to match. `PropsOf<typeof Rating>` is a definition's props as its component gets them.

`valueProp` names the prop a control changes, such as `'value'`. It's the only prop a form can bind with `$bindState`.

### `defineBlock(def, component)`

From `gencn/react`. Pairs a definition with its component, and returns a `Block`. The component (a `BlockView`) gets json-render's props:

| Prop       | Description                                                                       |
| ---------- | --------------------------------------------------------------------------------- |
| `props`    | The element's props, with expressions resolved, typed from the definition.        |
| `children` | The element's children, drawn, for a block with slots.                            |
| `emit`     | `emit(event)` fires one of the block's events, running what the spec bound to it. |
| `bindings` | For each prop written as `{ "$bindState": "/path" }`, its state path.             |

Change things with `useControl` or `useAction` rather than calling `emit` yourself: they catch a call that fails.

### `useControl(block, prop, eventsFor?)`

From `gencn/react`. For a control that changes a value. Pass everything the component was given, and the prop's name. It fires `change`, or the events `eventsFor(value)` returns, such as `turnOn`. In a form it writes the form's state instead.

| Returns   | Description                                                           |
| --------- | --------------------------------------------------------------------- |
| `value`   | What to show. Null or undefined when it isn't known.                  |
| `set`     | Changes it.                                                           |
| `running` | Whether a call is running.                                            |
| `problem` | Why the last change didn't work, until the source says something new. |

### `useAction(block, event)`

From `gencn/react`. For a control that does something, such as a button. Returns `{ run, running, problem }`. `run(value?)` fires the event, with `value` for `$value`, and resolves to whether it worked.

### `toolPrompt(catalog, options?)`

From `gencn`. Returns the text that teaches the model to write a spec from the catalog's blocks. `options.sources` is a sentence saying how to write a source, such as `A source is { "tool": "<a read-only tool>", "args"?: {...} }.` Without it, the model isn't told about live data.

### `prepareSpec(catalog, input, options)`

From `gencn`. Turns what a model sent into a view ready to show. Resolves to one of:

- `{ spec, note? }`: show `spec`. Give `note` to the model with its result.
- `{ problem }`: give this to the model, to try again.

| Option            | Description                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `canRead(source)` | Whether a view may follow this source. It's read with nobody asked, so allow only what's safe to read.                     |
| `canCall(tool)`   | Whether a view's controls may call this tool. Your `run` can still ask first.                                              |
| `read(source)?`   | Reads a source once, to check the view against [real values](/gencn/docs/live-data/#check-against-real-values). May throw. |

Each may return a promise. A spec reaches the browser, which can ask your server for anything, so check again there when a source is read or a tool is run.

### `checkSpec(catalog, spec)`

From `gencn`. Returns text for the model describing every problem, or `undefined` when the spec passes. `useGencnView` runs it too, and returns that text as its `problem`. It doesn't know your sources or tools: `prepareSpec` does.

### `toolCalls(spec)`

From `gencn`. Lists every `callTool` binding in a spec, as `ToolCall`s:

| Field     | Description                                                          |
| --------- | -------------------------------------------------------------------- |
| `element` | The element's key.                                                   |
| `event`   | The event it's bound to.                                             |
| `tools`   | Every tool it can call. Undefined when the tool name isn't readable. |
| `args`    | The arguments, as written, expressions included.                     |

### Types and constants

- `Spec`: a view. json-render's spec, plus its [`data`](/gencn/docs/live-data/), the sources it shows.
- `Blocks` and `BlockName`: every block gencn defines, and their names, as types.
- `CALL_TOOL`: `'callTool'`, the one action a view's controls can bind.
- `isExpression(value)`: whether a prop's value is an expression, such as `{ "$state": "/on" }`, rather than a literal.
- `z`: gencn's copy of zod.
