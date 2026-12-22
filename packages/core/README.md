# gencn

Live, generated views made from your own shadcn components. A model writes a
**view** (a [json-render](https://github.com/vercel-labs/json-render) spec)
from the blocks you installed. gencn checks it, keeps its data live, and runs
your tools from its controls, never the model.

```sh
pnpm add gencn
```

Map the registry in `components.json`, then install blocks with the shadcn
CLI (`npx shadcn add @gencn/view @gencn/switch-block`):

```json
"registries": {
  "@gencn": "https://aidanzealley.github.io/gencn/r/{style}/{name}.json"
}
```

Then keep two lists: `catalog.ts` (`createCatalog([...])`, where views are
generated) and `blocks.ts` (`createBlocks(catalog, [...])`, where they're
drawn). A block missing from either doesn't compile.

```tsx
const host: Host = {
  // Poll a source, or be pushed its changes: gencn never knows which.
  watch: (source, onUpdate) => poll(() => read(source), onUpdate, 10_000),
  // Run a tool, asking the person first in your own UI if it needs approval.
  run: async (tool, args) => runTool(tool, args),
}

// The registry's ready-made container. For your own, `useGencnView` gives
// you its parts: { ref, view, sources, actionProblem, problem }.
<View spec={spec} blocks={blocks} host={host} />
```

`prepareSpec(catalog, input, { canRead, canCall, read })` checks what a model
sent, and gives back a spec to show or a problem for it to fix.

A spec's `data` names its sources, in your app's own terms. Each one's whole
JSON value is at `/data/<name>` in the view's state. A control shows a change
at once, and goes back if the tool fails: `actionProblem` says why.

- `gencn` (React-free): block definitions, `createCatalog`, `toolPrompt`,
  `prepareSpec` and `poll`.
- `gencn/react`: `defineBlock`, `createBlocks`, `useGencnView`, and
  `useControl` and `useAction` for your own blocks.

json-render and zod come with gencn, so your app never needs its own copy.
`react` is an optional peer, for `gencn/react` only: a server-only host never
loads React.

Docs: https://aidanzealley.github.io/gencn
