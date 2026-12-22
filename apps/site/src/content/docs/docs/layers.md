---
title: How the layers fit together
description: What json-render, gencn, the registry and your app each do.
---

gencn builds on [json-render](https://json-render.dev/), by Vercel. A gencn view is a json-render spec, plus the [sources](/gencn/docs/live-data/) it shows.

| Layer            | What it does                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| **json-render**  | The spec format, its expressions and lists, the state store, and drawing elements.              |
| **gencn**        | Keeps source values live, runs tools from controls, and checks specs before they're drawn.      |
| **The registry** | Thin blocks, installed as source, that draw each element with your app's own shadcn components. |
| **Your app**     | Follows sources, runs tools, asks for approval, and words what it shows.                        |

## Your own components

A switch block imports your app's own `Switch`. It picks up your theme, your shadcn style, and any changes you've made to the component. The block file is yours to edit too.

json-render has a shadcn package of its own, which brings its own components and picks up your theme's colours.

## Who owns what a control shows

A source's value has one writer: your app. A control never writes it. It shows what the person asked for over it, until the source catches up or the tool fails.

A form is the other case. Its fields write the view's own state, bound with `$bindState`, and a `Button` sends them. A control is one or the other, never both.
