import { z } from 'zod'

/**
 * A block's behaviour, in json-render's catalog entry shape plus its name.
 * No React and no styling: the look comes from the registry item an app
 * installs (see `defineBlock` in `gencn/react`).
 */
export type BlockDef<
  Name extends string = string,
  Props extends z.ZodObject = z.ZodObject,
  Events extends readonly string[] = readonly string[],
> = {
  name: Name
  /** What the block does, so the model can match a task to it. */
  description: string
  props: Props
  /** The prop that holds the value the person changes. */
  valueProp?: string
  /** `['default']` when the block takes children. */
  slots?: readonly string[]
  /** Events an element can bind to actions with `on`. All are a person's. */
  events?: Events
}

/** A block definition, its name and events kept as literal types. */
export const defineBlockDef = <
  const Name extends string,
  Props extends z.ZodObject,
  const Events extends readonly string[] = readonly [],
>(
  def: BlockDef<Name, Props, Events> & {
    valueProp?: Extract<keyof NoInfer<Props>['shape'], string>
  },
): BlockDef<Name, Props, Events> => def

/**
 * A block's props as its view gets them. Any may be missing, whatever the
 * schema says: live values come and go, and one that doesn't fit its schema
 * is left out (see `createBlocks`).
 */
export type PropsOf<D extends BlockDef> = {
  [K in keyof z.output<D['props']>]?: z.output<D['props']>[K] | undefined
}

/** Spacing between children, mapped to classes in each block file. */
export const gap = z.enum(['sm', 'md', 'lg'])

/** Holes in lists as null, which a schema can allow; JSON has no undefined. */
const withoutHoles = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map((item) => (item === undefined ? null : withoutHoles(item)))
    : value

/** `value` if `block`'s `prop` can show it, else why not. */
export function fit(
  block: BlockDef,
  prop: string,
  value: unknown,
): { value?: unknown; problem?: string } {
  const schema = block.props.shape[prop] as z.ZodType | undefined
  if (!schema) return {}
  const whole = hasHoles(value) ? withoutHoles(value) : value
  const parsed = schema.safeParse(whole)
  if (!parsed.success) {
    return { problem: z.prettifyError(parsed.error).replaceAll('\n', ' ') }
  }
  // As given, so an unchanged list stays the same one; only a default is new.
  return { value: whole ?? parsed.data }
}

const hasHoles = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.some((item) => item === undefined || hasHoles(item))
