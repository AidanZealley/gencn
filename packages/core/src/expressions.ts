import {
  defineDirective,
  resolvePropValue,
  type DirectiveDefinition,
} from '@json-render/core'
import { formatDirective } from '@json-render/directives'
import { z } from 'zod'

/** Every expression a spec may use. `$value` is only for an event's args. */
export const EXPRESSIONS = [
  '$state',
  '$item',
  '$index',
  '$bindState',
  '$cond',
  '$template',
  '$format',
  '$value',
]

let sending: { value: unknown } | undefined

/**
 * `{ "$value": true }` in an event's args: the control's new value.
 *
 * json-render's `emit` takes only an event's name, but resolves the first
 * binding's params before it first awaits. So a value held for just that
 * long reaches the right args, however many controls are used at once.
 * react/render.test.tsx fails if json-render ever changes that.
 */
const value = defineDirective({
  name: '$value',
  description: "The control's new value, in an event's args.",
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
    // Typed as void, but it returns the action's promise.
    return Promise.resolve(emit(event) as void | Promise<void>)
  } finally {
    sending = undefined
  }
}

const NUMERIC = ['number', 'percent', 'currency', 'duration']

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return minutes < 60
    ? `${minutes}m`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

/**
 * json-render's `$format`, plus "duration" (from seconds). What can't be
 * formatted is missing, for the block to show as such, never "NaN%".
 */
const format: DirectiveDefinition = {
  ...formatDirective,
  schema: z.looseObject({ $format: z.string(), value: z.unknown() }),
  resolve: (raw, context) => {
    const written = raw as { $format: string; value: unknown }
    const resolved = resolvePropValue(written.value, context)
    if (resolved === undefined || resolved === null || resolved === '') {
      return undefined
    }
    if (NUMERIC.includes(written.$format) && !Number.isFinite(Number(resolved)))
      return undefined
    if (written.$format === 'duration') return duration(Number(resolved))
    try {
      return formatDirective.resolve(
        { ...written, value: resolved } as never,
        context,
      )
    } catch {
      return undefined // such as text that isn't a date
    }
  },
}

export const directives = [value, format]
