import { autoFixSpec, getByPath, validateSpec } from '@json-render/core'
import { z } from 'zod'
import type { BlockDef } from './block.js'
import { toolCalls } from './calls.js'
import type { Catalog } from './catalog.js'
import { EXPRESSIONS } from './expressions.js'
import { rejected } from './json-render.js'
import { isDataPath, type Spec } from './spec.js'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A value written as an expression, such as `{ "$state": "/on" }`. */
export const isExpression = (value: unknown): boolean =>
  isObject(value) && Object.keys(value).some((key) => key.startsWith('$'))

/** Every object in `value` at any depth, itself included. */
export function objectsIn(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(objectsIn)
  if (!isObject(value)) return []
  return [value, ...Object.values(value).flatMap(objectsIn)]
}

/** The state paths an object reads itself, not those of what's inside it. */
export const pathsOf = (object: Record<string, unknown>): string[] => [
  ...[object.$state, object.$bindState, object.statePath].filter(
    (path) => typeof path === 'string',
  ),
  ...(typeof object.$template === 'string'
    ? [...object.$template.matchAll(/\$\{(\/[^}]+)\}/g)].map(
        ([, path]) => path!,
      )
    : []),
]

/** Keys that belong to an expression without being one. */
const PARTS = ['$then', '$else', '$and', '$or']

const eventBinding = z.object({
  action: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
})
const eventBindings = z
  .record(z.string(), z.union([eventBinding, z.array(eventBinding)]))
  .optional()

const dataSchema = z
  .record(
    z.string().regex(/^[\w-]+$/, 'use letters, digits, _ and - in names'),
    z.record(z.string(), z.unknown()),
  )
  .optional()

/** What's wrong with the props written out; expressions wait for a value. */
function propProblems(block: BlockDef, props: Record<string, unknown>) {
  const dynamic = Object.keys(props).filter(
    (key) =>
      key in block.props.shape && objectsIn(props[key]).some(isExpression),
  )
  const without = (entries: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(entries).filter(([key]) => !dynamic.includes(key)),
    )
  const shape = without(block.props.shape) as z.ZodRawShape
  const { error } = z.strictObject(shape).safeParse(without(props))
  return error && z.prettifyError(error).replaceAll('\n', ' ')
}

/**
 * A control either shows a value and calls a tool, or is a field of a form
 * that a Button sends: never both, so there's one owner of what it shows.
 */
function controlProblem(
  block: BlockDef,
  element: Spec['elements'][string],
  state: Spec['state'],
) {
  if (!block.events?.length) return undefined
  const used = Object.keys(element.on ?? {}).length > 0
  const prop = block.valueProp
  const path =
    prop &&
    (element.props?.[prop] as { $bindState?: unknown } | undefined)?.$bindState
  if (typeof path !== 'string') {
    return used
      ? undefined
      : `does nothing: bind an event in "on"${prop ? `, or bind "${prop}" with $bindState if a Button sends it` : ''}.`
  }
  if (used) {
    return `has both $bindState and "on". To call a tool, read "${prop}" with $state or $item and pass { "$value": true } in args. $bindState is only for a form's fields, which a Button sends.`
  }
  if (isDataPath(path)) {
    return `binds "${path}", which only its source changes. Read it with $state and call a tool in "on".`
  }
  const initial = getByPath(state ?? {}, path)
  return initial === undefined ||
    !block.props.shape[prop!]?.safeParse(initial).success
    ? `set a valid initial value at "${path}" in "state".`
    : undefined
}

function elementProblems(catalog: Catalog, spec: Spec, key: string) {
  const element = spec.elements[key]!
  const block = catalog.blocks.find(({ name }) => name === element.type)
  if (!block) return [] // the catalog's schema reports unknown types
  const at = `"${key}" (${element.type})`
  const problems: string[] = []

  const props = propProblems(block, element.props ?? {})
  if (props) problems.push(`${at}: ${props}`)
  const control = controlProblem(block, element, spec.state)
  if (control) problems.push(`${at} ${control}`)

  for (const [prop, value] of Object.entries(element.props ?? {})) {
    const bound = objectsIn(value).filter((object) => '$bindState' in object)
    if (bound.some((object) => prop !== block.valueProp || object !== value)) {
      problems.push(
        `${at}: only ${block.valueProp ? `"${block.valueProp}"` : "a control's value"} can use $bindState; read "${prop}" with $state.`,
      )
    }
  }

  const parsed = eventBindings.safeParse(element.on)
  if (!parsed.success) {
    const why = z.prettifyError(parsed.error).replaceAll('\n', ' ')
    return [...problems, `"${key}".on: ${why}`]
  }
  const on = parsed.data ?? {}
  const { actions = {} } = catalog.jsonRender.data as { actions?: object }
  const known = [
    ...Object.keys(actions),
    ...(catalog.jsonRender.schema.builtInActions ?? []).map(({ name }) => name),
  ]
  for (const [event, bound] of Object.entries(on)) {
    if (!block.events?.includes(event)) {
      problems.push(`"${key}" has no "${event}" event`)
    }
    for (const { action } of [bound].flat()) {
      if (!known.includes(action)) {
        problems.push(`"${key}" uses unknown "${action}"`)
      }
    }
  }
  if ('change' in on && ('turnOn' in on || 'turnOff' in on)) {
    problems.push(
      `${at} binds change and turnOn/turnOff, so it would call twice. Bind turnOn and turnOff, or change alone.`,
    )
  }

  // $value lasts only while an event's first binding is resolved.
  const sent = Object.values(on).flatMap((bound) =>
    objectsIn([bound].flat()[0]?.params),
  )
  for (const object of objectsIn(element)) {
    if ('$value' in object && !sent.includes(object)) {
      problems.push(
        `${at}: { "$value": true } only works in the args of an event's first action.`,
      )
    }
    for (const name of Object.keys(object)) {
      if (!name.startsWith('$')) continue
      if (EXPRESSIONS.includes(name) || PARTS.includes(name)) continue
      problems.push(`${at}: there is no "${name}" expression.`)
    }
    for (const path of pathsOf(object)) {
      const source = path.split('/')[2]
      if (!isDataPath(path) || Object.hasOwn(spec.data ?? {}, source ?? ''))
        continue
      problems.push(
        `${at} reads "${path}", but "data" has no source named "${source ?? ''}".`,
      )
    }
  }
  return problems
}

/**
 * `spec` with json-render's lossless fixes (such as props moved out of the
 * wrong place). Never drops anything; `checkSpec` judges the result.
 */
export function autoFix<S extends Spec>(spec: S): S {
  const { spec: fixed } = autoFixSpec(spec, { lossy: false })
  return { ...spec, ...fixed }
}

/**
 * `spec` without its elements' events. json-render says only "Invalid input"
 * of a bad one, so gencn checks them, in words a model can act on.
 */
function withoutEvents(spec: unknown) {
  if (!isObject(spec) || !isObject(spec.elements)) return spec
  const elements = Object.entries(spec.elements).map(([key, element]) => [
    key,
    isObject(element) ? { ...element, on: undefined } : element,
  ])
  return { ...spec, elements: Object.fromEntries(elements) }
}

/**
 * Every check a spec must pass before it's accepted or drawn, without
 * knowing its sources' values (see `checkData`). Returns text for the model
 * to fix, or nothing.
 */
export function checkSpec(catalog: Catalog, spec: unknown) {
  const parsed = catalog.jsonRender.zodSchema().safeParse(withoutEvents(spec))
  if (!parsed.success) return z.prettifyError(parsed.error)
  const valid = spec as Spec // parsed.data drops fields like `on`
  const data = dataSchema.safeParse(valid.data)
  const problems = [
    ...validateSpec(valid)
      .issues.filter(
        ({ severity, code, elementKey }) =>
          severity === 'error' &&
          // It looks for every list in `state`; a source's isn't there.
          !(
            code === 'repeat_state_mismatch' &&
            isDataPath(String(valid.elements[elementKey!]?.repeat?.statePath))
          ),
      )
      .map(({ message }) => message),
    ...(data.success
      ? []
      : [`data: ${z.prettifyError(data.error).replaceAll('\n', ' ')}`]),
    ...(valid.state && 'data' in valid.state
      ? ['state: "data" is where sources go. Use another name.']
      : []),
    ...Object.keys(valid.elements).flatMap((key) =>
      elementProblems(catalog, valid, key),
    ),
    ...rejected(valid),
    ...toolCalls(valid).flatMap(({ element, event, tools, args }) => [
      ...(tools
        ? []
        : [
            `"${element}" ${event}: tool must be a tool's name, or a $cond choosing between names.`,
          ]),
      ...(isObject(args) && !isExpression(args)
        ? []
        : [`"${element}" ${event}: args must be an object of named values.`]),
    ]),
  ]
  return problems.length
    ? ['The spec has errors:', ...problems.map((p) => `- ${p}`)].join('\n')
    : undefined
}
