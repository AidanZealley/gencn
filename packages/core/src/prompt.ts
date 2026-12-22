import type { z } from 'zod'
import type { BlockDef } from './block.js'
import { CALL_TOOL, type Catalog } from './catalog.js'

/** Wrappers a model may leave out: `.optional()`, `.default()`, `.prefault()`. */
const omittable = new Set(['optional', 'default', 'prefault'])

/** A zod type as a short TypeScript-like type, for the model to read. */
function typeOf(schema: z.ZodType): string {
  const def = schema._zod.def as unknown as Record<string, unknown> & {
    type: string
  }
  switch (def.type) {
    case 'object': {
      const shape = def.shape as Record<string, z.ZodType>
      const fields = Object.entries(shape).map(([key, value]) => {
        const optional = omittable.has(value._zod.def.type)
        return `${key}${optional ? '?' : ''}: ${typeOf(value)}`
      })
      return fields.length ? `{ ${fields.join(', ')} }` : '{}'
    }
    case 'optional':
    case 'default':
    case 'prefault':
    case 'nullable':
      return typeOf(def.innerType as z.ZodType)
    case 'array':
      return `${typeOf(def.element as z.ZodType)}[]`
    case 'union':
      return (def.options as z.ZodType[]).map(typeOf).join(' | ')
    case 'enum':
      return Object.values(def.entries as Record<string, string>)
        .map((value) => JSON.stringify(value))
        .join(' | ')
    case 'literal':
      return (def.values as unknown[])
        .map((value) => JSON.stringify(value))
        .join(' | ')
    case 'record':
      return `Record<string, ${typeOf(def.valueType as z.ZodType)}>`
    case 'any':
    case 'unknown':
      return 'any'
    default:
      return def.type
  }
}

/** One line per block: its props, what it does, and what it takes. */
function blockLine(block: BlockDef) {
  const extras = [
    block.slots?.length && 'Takes children.',
    block.events?.length && `Events: ${block.events.join(', ')}.`,
  ].filter(Boolean)
  return [
    `- ${block.name}: ${typeOf(block.props)} -`,
    block.description,
    ...extras,
  ].join(' ')
}

export type ToolPromptOptions = {
  /**
   * How to write a source, in the app's own terms, such as
   * `{ "tool": "<read-only tool>", "args"?: {...} }`. Without it the model
   * isn't told of `data`, and its views hold only what it writes.
   */
  sources?: string
}

/**
 * What a model needs to write a view as a tool's arguments: the spec's
 * shape, its live data and expressions, `callTool`, and one line per block,
 * generated from the catalog. Unlike json-render's `prompt()`, it says
 * nothing about streaming patches. Apps put their own framing (what a view
 * is for, when to show one) around it.
 */
export function toolPrompt(
  catalog: Catalog,
  { sources }: ToolPromptOptions = {},
): string {
  const live = sources !== undefined
  return [
    'The spec is flat. `root` is the key of the top element. `elements` maps each key to { "type", "props", "children" }, where children lists child keys in screen order ([] for none). Use only the blocks and props below. Show only what you know or a tool returned; image URLs come only from tool results.',
    ...(live
      ? [
          '',
          `\`data\` names the live sources the view shows: { "<name>": <source> }. ${sources} Each source's whole JSON value is at /data/<name> and stays up to date by itself, so read it there and never copy its values into the spec. Read a source before you use it, to know its fields. A field that is missing shows as "—".`,
        ]
      : []),
    '',
    'Values: { "$state": "/path" } reads state. { "$template": "${/path} of ${/other}" } puts state in text. { "$format": "number" | "percent" | "currency" | "date" | "duration", "value": <expression>, "options"?: <Intl options> } formats it; percent takes 0 to 1, duration takes seconds. { "$cond": { "$state": "/path", "eq": value }, "$then": a, "$else": b } picks a value. Beside "props", "visible": { "$state": "/path", "eq": value } hides an element otherwise.',
    `For a list, give a Stack or Grid "repeat": { "statePath": "${live ? '/data/<name>' : '/items'}", "key": "id" } beside "props"; its children are drawn for each item and read its fields with { "$item": "field" }.`,
    '',
    `Controls call a tool in "on", beside "props": "on": { "<event>": { "action": "${CALL_TOOL}", "params": { "tool": "<name>", "args": { ... } } } }. In args, { "$value": true } is the control's new value, and $state and $item work as in props. Give the control its current value with $state or $item: it shows a change at once, and goes back if the tool fails. A tool that only toggles goes on a Button, never a Switch.`,
    'For a form, bind each field\'s value with { "$bindState": "/form/<field>" } and no "on", set its initial value in `state`, and let a Button read those paths in its args.',
    '',
    'Blocks:',
    ...catalog.blocks.map(blockLine),
  ].join('\n')
}
