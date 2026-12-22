---
title: Rendering
description: Draw a view with the useGencnView hook, run its tools, and ask for approval in your own UI.
---

## `useGencnView`

```tsx
import type { Host, Spec } from 'gencn'
import { useGencnView } from 'gencn/react'
import { blocks } from './blocks'

const host: Host = { watch, run }

function View({ spec }: { spec: Spec }) {
  const { ref, view, sources, problem } = useGencnView(spec, { blocks, host })
  if (problem) return <p>This view is broken.</p>
  return <div ref={ref}>{view}</div>
}
```

- `ref`: put it on the element that holds the view. The view follows its [sources](/gencn/docs/live-data/) only while that's on screen, so without it nothing is live.
- `view`: the view. `null` when there's a `problem`.
- `sources`: how current each source is, by name.
- `problem`: why the spec can't be drawn. It's `checkSpec`'s text, written for a model.

The spec is fixed when the view is created. Give a new spec a new `key`.

## `run`

Runs one tool call, when someone uses a control. It resolves to one of:

| Outcome                           | What the control does                      |
| --------------------------------- | ------------------------------------------ |
| `{ outcome: 'done' }`             | Keeps what the person chose.               |
| `{ outcome: 'failed', message? }` | Goes back, and shows `message` underneath. |
| `{ outcome: 'declined' }`         | Goes back.                                 |

If `run` throws, the call counts as `failed`, with the error's message. A call that has started isn't cancelled when the view goes away.

## Approval

A view never asks the person anything. Your app decides which calls need approval, and asks in its own UI inside `run`. Here `needsApproval` and `askPerson` are your app's own functions:

```ts
const run: Host['run'] = async (tool, args) => {
  if (needsApproval(tool) && !(await askPerson(tool, args))) {
    return { outcome: 'declined' }
  }
  return runTool(tool, args)
}
```

Only the control that was used waits while you ask.

## How current a view is

Each of `sources` is a `SourceStatus`, for your app to word:

| `kind`    | Fields          | When                                                         |
| --------- | --------------- | ------------------------------------------------------------ |
| `loading` |                 | It hasn't answered yet.                                      |
| `live`    | `at`            | Its value, from `at`, is the latest.                         |
| `stale`   | `at`, `problem` | It can't be reached. Its last value, from `at`, still shows. |
| `failed`  | `problem`       | It can't be reached, and never had a value.                  |

`at` is a time in milliseconds.
