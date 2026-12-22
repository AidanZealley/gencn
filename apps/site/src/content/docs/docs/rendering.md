---
title: Rendering
description: Use the ready-made view, or build your own container from useGencnView's parts, and ask for approval in your own UI.
---

There are two ways to show a view:

- **`View`**, from the registry: the view, and a line under it saying how it's doing. Start here.
- **`useGencnView`**, from the package: the parts, for a container of your own.

`View` is a small file built on `useGencnView`, installed into your app. Edit it, or replace it.

## The ready-made view

```sh
npx shadcn add @gencn/view
```

```tsx
import { View } from '@/components/generative/view'

;<View spec={spec} blocks={blocks} host={host} />
```

`host` is how your app follows sources and runs tools: `{ watch, run }`. See [Live data](/gencn/docs/live-data/#follow-a-source) for `watch`, and [below](#run) for `run`.

The line says how current the view is, and why the last action failed, if it did. It keeps its height whatever it says, so nothing on the page moves when something goes wrong. A message too long for it is cut short, and a tap shows the rest.

A spec that can't be drawn shows a short message, and the reason goes to the console.

## Your own container

`useGencnView` gives you these parts, to put where you like:

| Part            | What it's for                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `view`          | The view. `null` when there's a `problem`.                                                                  |
| `sources`       | How current each source is, by name. See [How current a view is](#how-current-a-view-is).                   |
| `actionProblem` | Why the last action that failed did, until the next one starts. Blocks only mark the control, so show this. |
| `problem`       | Why the spec can't be drawn. It's `checkSpec`'s text, written for a model.                                  |
| `ref`           | Optional. Put it on an element, and the view follows its sources only while that's on screen.               |

This card has its status in the header, and can be collapsed. Collapsed, it stops following its sources:

```tsx
import { useState } from 'react'
import type { Spec } from 'gencn'
import { useGencnView } from 'gencn/react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { blocks } from './blocks'
import { host } from './host'

type ViewCardProps = {
  title: string
  spec: Spec
  onAskToFix: (problem: string) => void
}

export function ViewCard({ title, spec, onAskToFix }: ViewCardProps) {
  const [open, setOpen] = useState(true)
  const { ref, view, sources, actionProblem, problem } = useGencnView(spec, {
    blocks,
    host,
  })

  if (problem !== undefined) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>This card didn't work</CardTitle>
        </CardHeader>
        <CardFooter>
          <Button onClick={() => onAskToFix(problem)}>Ask for a fix</Button>
        </CardFooter>
      </Card>
    )
  }

  const statuses = Object.values(sources)
  const stale = statuses.find((source) => source.kind === 'stale')
  const failed = statuses.find((source) => source.kind === 'failed')
  const loading = statuses.some((source) => source.kind === 'loading')
  const lost = stale ?? failed

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardAction>
          <Badge variant={lost ? 'destructive' : 'secondary'}>
            {lost ? 'Offline' : loading ? 'Loading' : 'Live'}
          </Badge>
          <Button variant="ghost" size="sm" onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Show'}
          </Button>
        </CardAction>
      </CardHeader>
      {open && <CardContent ref={ref}>{view}</CardContent>}
      {/* Always there, so the card keeps its height. */}
      <CardFooter className="h-10">
        <p role="status" className="truncate">
          {actionProblem ?? lost?.problem}
        </p>
      </CardFooter>
    </Card>
  )
}
```

### When it's live

A view follows its sources while it's mounted and the page is visible. With `ref`, the element must also be on screen, so a long chat only updates what the person can see. Taking the element away pauses it too.

The view's data and form fields outlast that: they belong to the component that calls the hook.

### When the spec changes

A spec that says something else starts a new view, with nothing kept from the last. An equal one changes nothing, so you can parse it again on each render.

## `run`

Runs one tool call, when someone uses a control. It resolves to one of:

| Outcome                           | What the control does                                           |
| --------------------------------- | --------------------------------------------------------------- |
| `{ outcome: 'done' }`             | Keeps what the person chose.                                    |
| `{ outcome: 'failed', message? }` | Goes back, and marks itself. `message` becomes `actionProblem`. |
| `{ outcome: 'declined' }`         | Goes back.                                                      |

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
