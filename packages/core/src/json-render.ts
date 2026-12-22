/**
 * Everywhere gencn departs from json-render, in one place, so an upgrade
 * reads this file to see each disagreement. Written against 0.24.0.
 *
 * - The catalog's one action is `callTool`, the host's tools; no others.
 * - `callTool` may not run by itself (`watch`), and specs may not use
 *   `confirm` (the host asks, inside `run`) or `onError` (the control
 *   already goes back and says why).
 * - Nothing but the host writes a source's value, under `/data`.
 * - `$value` and `$format` are gencn's (see `expressions.ts`).
 *
 * `toolPrompt` replaces json-render's `prompt()`, which teaches streaming
 * patches; gencn's model writes a whole spec as a tool's arguments.
 */
import {
  defineCatalog,
  type Catalog as JsonRenderCatalog,
} from '@json-render/core'
import { schema } from '@json-render/react/schema'
import { z } from 'zod'
import type { BlockDef } from './block.js'
import { bindingsIn } from './calls.js'
import { isDataPath, type Spec } from './spec.js'

/** The one action a view's controls run: a call to one of the host's tools. */
export const CALL_TOOL = 'callTool'

const callToolParams = z.object({
  tool: z.string(),
  args: z.record(z.string(), z.unknown()).optional(),
})

/** json-render's catalog over `blocks`, with `callTool` as its one action. */
export function jsonRenderCatalog(blocks: readonly BlockDef[]) {
  // json-render checks props against a block's schema only when the catalog
  // has one block, and then refuses expressions such as { $state }. Hand it
  // open props for every block, so the check never depends on the count;
  // checkSpec checks props against their real schemas, expressions allowed.
  const props = z.object({}).catchall(z.unknown())
  // json-render's entry shape, without the name; its types want mutable
  // arrays, and gencn types the blocks itself, so the config is untyped.
  const components = Object.fromEntries(
    blocks.map(({ name, description, slots, events }) => [
      name,
      {
        description,
        props,
        slots: slots && [...slots],
        events: events && [...events],
      },
    ]),
  )
  return defineCatalog(schema, {
    components: components as never,
    actions: {
      [CALL_TOOL]: {
        description:
          "Calls one of the app's tools when the person uses the control. " +
          'No model runs. tool may be a $cond choosing between names.',
        params: callToolParams,
      },
    },
  }) as unknown as JsonRenderCatalog
}

/** What `spec` uses of json-render that gencn refuses: text for the model. */
export function rejected(spec: Spec): string[] {
  return Object.entries(spec.elements).flatMap(([key, element]) => {
    const { on, props: _props, ...rest } = element
    const found: string[] = []
    // Anything outside "on", such as watch, runs by itself.
    if (bindingsIn(rest).some(({ action }) => action === CALL_TOOL)) {
      found.push(
        `"${key}": ${CALL_TOOL} may only be bound in an element's "on" (or its onSuccess), never in watch or anything else that runs by itself.`,
      )
    }
    for (const binding of bindingsIn([on, rest])) {
      if ('confirm' in binding) {
        found.push(
          `"${key}": remove "confirm". A view never asks the person; the app decides which calls need approval.`,
        )
      }
      if (binding.action === CALL_TOOL && 'onError' in binding) {
        found.push(
          `"${key}": remove "onError". A control goes back and shows why by itself when a call fails.`,
        )
      }
      const { statePath, clearStatePath } = binding.params ?? {}
      const set = (binding.onSuccess as { set?: object } | undefined)?.set
      const written = [statePath, clearStatePath, ...Object.keys(set ?? {})]
      if (written.some((p) => typeof p === 'string' && isDataPath(p))) {
        found.push(
          `"${key}": writes to /data, which only its source changes. Call a tool that changes it, or use another path.`,
        )
      }
    }
    return found
  })
}
