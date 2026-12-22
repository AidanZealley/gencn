import {
  defineDirective,
  resolvePropValue,
  type DirectiveDefinition,
} from '@json-render/core'
import { formatDirective } from '@json-render/directives'
import { z } from 'gencn'

/**
 * `{ "$value": true }` in an action's args: the control's new value.
 *
 * json-render's `emit` takes only an event name. It resolves the event's
 * first binding before its first await, so a value held for just that long
 * reaches the right args, however many controls are used at once.
 */
let sending: { value: unknown } | undefined

export const valueDirective = defineDirective({
  name: '$value',
  description: "The control's new value, in an action's args.",
  schema: z.object({ $value: z.literal(true) }),
  resolve: () => sending?.value,
})

/** Fires `event` with `value` for its args; settles as its action does. */
export function emitValue(
  emit: (event: string) => void,
  event: string,
  value: unknown,
): Promise<void> {
  sending = { value }
  try {
    // Typed as void, but json-render returns the action's promise.
    return Promise.resolve(emit(event) as void | Promise<void>)
  } finally {
    sending = undefined
  }
}

function duration(value: unknown) {
  const minutes = Math.floor(Number(value) / 60)
  if (!Number.isFinite(minutes)) return undefined
  return minutes < 60
    ? `${minutes}m`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

/** json-render's `$format`, plus "duration"; a missing value stays missing. */
const safeFormat: DirectiveDefinition = {
  ...formatDirective,
  schema: z.looseObject({ $format: z.string(), value: z.unknown() }),
  resolve: (raw, context) => {
    const { $format, value } = raw as { $format: string; value: unknown }
    const resolved = resolvePropValue(value, context)
    if (resolved === undefined || resolved === null) return undefined
    return $format === 'duration'
      ? duration(resolved)
      : formatDirective.resolve(
          { ...(raw as object), value: resolved } as never,
          context,
        )
  },
}

export const directives = [valueDirective, safeFormat]
