import { z } from 'zod'
import { autoFixSpec, getByPath, validateSpec } from '@json-render/core'
import type { BlockDef } from './block.js'
import type { Catalog } from './catalog.js'
import { toolCalls } from './calls.js'
import { extract, patternProblem } from './extract.js'
import { rejected, type Rejected } from './json-render.js'
import {
  pathsOverlap,
  refreshRecipes,
  refreshSpecSchema,
  statePathPattern,
  type Refresh,
  type Spec,
} from './spec.js'

/** A problem json-render's own validation can't see. */
export type BlockIssue = {
  severity: 'error'
  code:
    | 'invalid_props'
    | 'unknown_event'
    | 'unknown_action'
    | 'invalid_binding'
    | Rejected['code']
    | 'call_tool_name'
    | 'switch_binding'
    | 'tool_control_binding'
    | 'form_refresh_overlap'
    | 'nullable_refresh_binding'
  elementKey: string
  message: string
}

/** A value written as an expression, such as `{ "$state": "/on" }`. */
export const isExpression = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).some((key) => key.startsWith('$'))

/** Parses the props written as literals; expressions resolve at render. */
function parseProps(block: BlockDef, props: Record<string, unknown>) {
  const dynamic = Object.keys(props).filter(
    (key) => key in block.props.shape && isExpression(props[key]),
  )
  const without = (entries: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(entries).filter(([key]) => !dynamic.includes(key)),
    )
  const shape = without(block.props.shape) as z.ZodRawShape
  return z.strictObject(shape).safeParse(without(props))
}

// Tool arguments can contain nested objects beyond the upstream action schema.
const eventBinding = z.object({
  action: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
})
const eventBindings = z
  .record(z.string(), z.union([eventBinding, z.array(eventBinding)]))
  .optional()

/** json-render accepts numeric aliases when reading arrays. Require a single index spelling. */
function canonicalArrayIndices(state: Spec['state'], path: string) {
  const segments = path.slice(1).split('/')
  let parent = ''
  for (const segment of segments) {
    if (
      Array.isArray(getByPath(state, parent)) &&
      !/^(0|[1-9]\d*)$/.test(segment)
    )
      return false
    parent += '/' + segment
  }
  return true
}

/**
 * Checks what json-render's own validation doesn't: each element's props
 * against its block (strict: no `className`), its events, the actions they
 * name, and gencn's rules: what it refuses of json-render (see
 * `json-render.ts`), `callTool` names a tool or a `$cond` between names,
 * and a Switch binds turnOn/turnOff or change, not both.
 */
export function validateBlocks(catalog: Catalog, spec: Spec): BlockIssue[] {
  const blocks = new Map(catalog.blocks.map((block) => [block.name, block]))
  const { actions = {} } = catalog.jsonRender.data as {
    actions?: Record<string, unknown>
  }
  const builtIns =
    catalog.jsonRender.schema.builtInActions?.map((a) => a.name) ?? []
  const calls = toolCalls(spec)
  const toolControls = new Set(calls.map(({ element }) => element))
  const issues: BlockIssue[] = []
  const report = (code: BlockIssue['code'], key: string, message: string) =>
    issues.push({ severity: 'error', code, elementKey: key, message })

  const refresh = refreshSpecSchema.safeParse(spec.refresh)
  const recipes = refresh.success ? refreshRecipes(refresh.data) : []
  const livePaths = recipes.flatMap(({ extract }) => Object.keys(extract))
  const clearPaths = new Set(
    recipes
      .filter(({ onMissing }) => onMissing === 'clear')
      .flatMap(({ extract }) => Object.keys(extract)),
  )
  for (const [key, element] of Object.entries(spec.elements)) {
    const block = blocks.get(element.type)
    if (!block) continue // the catalog's schema reports unknown types
    const parsed = parseProps(block, element.props ?? {})
    if (!parsed.success) {
      const why = z.prettifyError(parsed.error).replaceAll('\n', ' ')
      report('invalid_props', key, `"${key}" (${element.type}): ${why}`)
    }
    for (const [prop, value] of Object.entries(element.props ?? {})) {
      const path = directStatePath(value)
      const schema = block.props.shape[prop] as z.ZodType | undefined
      if (
        path &&
        [...clearPaths].some((parent) => path.startsWith(parent + '/'))
      )
        report(
          'nullable_refresh_binding',
          key,
          `"${key}".${prop} reads "${path}" below a refresh path that can be null. Extract "${path}" directly or provide a fallback expression.`,
        )
      if (
        path &&
        clearPaths.has(path) &&
        schema &&
        !schema.safeParse(null).success
      )
        report(
          'nullable_refresh_binding',
          key,
          `"${key}".${prop} reads "${path}", which can be null. Use a block that supports unavailable values or provide a fallback expression.`,
        )
    }
    const prop = block.valueProp
    if (prop && (block.formValue || toolControls.has(key))) {
      const value = element.props?.[prop] as
        { $bindState?: unknown } | undefined
      const path = value?.$bindState
      if (block.formValue && typeof path === 'string') {
        const overlap = livePaths.find((live) => pathsOverlap(path, live))
        if (overlap !== undefined)
          report(
            'form_refresh_overlap',
            key,
            `"${key}" edits "${path}", which overlaps refresh path "${overlap}". Bind the input to a separate form path and display the live value alongside it.`,
          )
      }
      const initial =
        typeof path === 'string' &&
        statePathPattern.test(path) &&
        (!block.formValue || canonicalArrayIndices(spec.state, path))
          ? getByPath(spec.state ?? {}, path)
          : undefined
      if (
        initial === undefined ||
        (initial === null &&
          (typeof path !== 'string' || !clearPaths.has(path))) ||
        !block.props.shape[prop]?.safeParse(initial).success
      ) {
        report(
          'tool_control_binding',
          key,
          `"${key}" (${element.type}): bind "${prop}" with { "$bindState": "/path" } and set a valid initial value at that path in "state".`,
        )
      }
    }
    const events = eventBindings.safeParse(element.on)
    if (!events.success) {
      const why = z.prettifyError(events.error).replaceAll('\n', ' ')
      report('invalid_binding', key, `"${key}".on: ${why}`)
      continue
    }
    const on = events.data ?? {}
    for (const [event, bound] of Object.entries(on)) {
      if (!block.events?.includes(event)) {
        report('unknown_event', key, `"${key}" has no "${event}" event`)
      }
      for (const { action } of [bound].flat()) {
        if (action in actions || builtIns.includes(action)) continue
        report('unknown_action', key, `"${key}" uses unknown "${action}"`)
      }
    }
    if (
      element.type === 'Switch' &&
      'change' in on &&
      ('turnOn' in on || 'turnOff' in on)
    ) {
      report(
        'switch_binding',
        key,
        `"${key}" binds change and turnOn/turnOff: a toggle would call twice. Bind turnOn and turnOff, or change alone.`,
      )
    }
  }

  for (const { code, elementKey, message } of rejected(spec)) {
    report(code, elementKey, message)
  }
  for (const call of calls) {
    if (!call.tools) {
      report(
        'call_tool_name',
        call.element,
        `"${call.element}" ${call.event}: tool must be a tool's name, or a $cond choosing between names.`,
      )
    }
  }
  return issues
}

/**
 * How to write `refresh`, in full. `toolPrompt` gives only its shape, so
 * this goes to the model with any refresh problem, when it's needed.
 */
const REFRESH_GUIDE = `How to write refresh: [{ "tool", "args", "from"?, "extract": { "/state/path": { "match", "map"?, "as"?, "scale"? } } }]. The tool's output is text; "from" is a JSON pointer into it when it's JSON (such as "/result"). Each "match" is an RE2 regex over that text whose first group is the value: write it from the output you just read, anchored on the item's name or id so it can't match another, e.g. "id: pump-2\\n(?:  .*\\n)*?  status: (on|off)". "map" turns the text into a value ({ "on": true, "off": false }); "as": "number" reads a number. When the tool reads a number in other units than the control's tool takes, such as a 0–1023 reading for a tool that takes a 0–100 percentage, "scale": [1023, 100] converts it (rounded). Seed state in the control's units, or use null for paths from a recipe with "onMissing": "clear".`

/** What `refresh` gets wrong in its own shape: text for the model, or nothing. */
function refreshProblems(refresh: unknown, state: Spec['state']) {
  const parsed = refreshSpecSchema.safeParse(refresh)
  if (!parsed.success) {
    return [`refresh: ${z.prettifyError(parsed.error).replaceAll('\n', ' ')}`]
  }
  const owners: { path: string; index: number }[] = []
  return refreshRecipes(parsed.data).flatMap(({ extract, onMissing }, index) =>
    Object.entries(extract).flatMap(([path, { match }]) => {
      const errors: string[] = []
      if (!canonicalArrayIndices(state, path))
        errors.push(
          `refresh ${path}: use a canonical array index such as "0" or "1".`,
        )
      const overlap = owners.find(
        (owner) =>
          (owner.index !== index || onMissing === 'clear') &&
          pathsOverlap(owner.path, path),
      )
      if (overlap)
        errors.push(
          `refresh recipe ${index + 1} path "${path}" overlaps recipe ${overlap.index + 1} path "${overlap.path}"`,
        )
      owners.push({ path, index })
      const problem = patternProblem(match)
      if (problem) errors.push(`refresh ${path}: match ${problem}`)
      return errors
    }),
  )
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
 * Every check a spec must pass before it's accepted or drawn: its shape and
 * block names (the catalog's schema), its tree (`validateSpec`), its blocks
 * and gencn's rules (`validateBlocks`), and its refresh's shape. Returns
 * text for the model to fix, or nothing.
 */
export function checkSpec(catalog: Catalog, spec: unknown) {
  const parsed = catalog.jsonRender.zodSchema().safeParse(spec)
  if (!parsed.success) return z.prettifyError(parsed.error)
  const valid = spec as Spec // parsed.data drops fields like `on`
  const errors = [
    ...validateSpec(valid)
      .issues.filter((issue) => issue.severity === 'error')
      .map((issue) => issue.message),
    ...validateBlocks(catalog, valid).map((issue) => issue.message),
    ...(valid.refresh === undefined
      ? []
      : refreshProblems(valid.refresh, valid.state)),
  ]
  if (errors.length === 0) return undefined
  return [
    'The spec has errors:',
    ...errors.map((e) => `- ${e}`),
    ...(errors.some((e) => e.startsWith('refresh')) ? ['', REFRESH_GUIDE] : []),
  ].join('\n')
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const short = (text: string) =>
  JSON.stringify(text.length > 120 ? `${text.slice(0, 119)}…` : text)

/**
 * Checks a spec's refresh against a sample of its tool's output, read once
 * when the view is generated: every value extracts, fits the props bound
 * to it, and agrees with seeded state for recipes without a missing-value
 * policy. Returns text for the model to fix, showing what each
 * regex matched, or nothing.
 */
export function checkRefresh(
  catalog: Catalog,
  spec: Spec,
  outputs: string | readonly string[],
) {
  const recipes = refreshRecipes(spec.refresh)
  const samples = typeof outputs === 'string' ? [outputs] : outputs
  if (!recipes.length) return undefined
  if (samples.length !== recipes.length)
    return `Provide one refresh tool output per recipe, in recipe order (expected ${recipes.length}, got ${samples.length}).`
  const problems = recipes.flatMap((recipe, index) => {
    const problem = checkRecipe(catalog, spec, recipe, samples[index]!)
    return problem
      ? [
          recipes.length === 1
            ? problem
            : `Refresh recipe ${index + 1} (${recipe.tool})\n${problem}`,
        ]
      : []
  })
  return problems.length ? problems.join('\n\n') : undefined
}

function directStatePath(value: unknown) {
  if (!isExpression(value)) return undefined
  const { $state, $bindState } = value as {
    $state?: unknown
    $bindState?: unknown
  }
  return typeof $bindState === 'string'
    ? $bindState
    : typeof $state === 'string'
      ? $state
      : undefined
}

/** Checks runtime values against props directly bound to their paths. */
export function refreshBindings(catalog: Catalog, spec: Spec) {
  const blocks = new Map(catalog.blocks.map((block) => [block.name, block]))
  const bindings = new Map<string, { label: string; schema: z.ZodType }[]>()
  for (const [key, element] of Object.entries(spec.elements)) {
    for (const [prop, value] of Object.entries(element.props ?? {})) {
      const path = directStatePath(value)
      const schema = blocks.get(element.type)?.props.shape[prop] as
        z.ZodType | undefined
      if (!path || !schema) continue
      const binding = { label: `"${key}".${prop}`, schema }
      const existing = bindings.get(path)
      if (existing) existing.push(binding)
      else bindings.set(path, [binding])
    }
  }
  return (path: string, value: unknown) =>
    (bindings.get(path) ?? [])
      .filter(({ schema }) => !schema.safeParse(value).success)
      .map(({ label }) => label)
}

function checkRecipe(
  catalog: Catalog,
  spec: Spec,
  recipe: Refresh,
  output: string,
) {
  const invalidBindings = refreshBindings(catalog, spec)
  const problems = extract(output, recipe).flatMap((result) => {
    const seen =
      result.snippet === undefined ? '' : ` (matched ${short(result.snippet)})`
    if ('problem' in result)
      return [`- ${result.path}: ${result.problem}${seen}`]
    const misfits = invalidBindings(result.path, result.value).map(
      (label) =>
        `- ${result.path}: read ${JSON.stringify(result.value)}${seen}, which ${label} can't show`,
    )
    if (misfits.length || recipe.onMissing === 'clear') return misfits
    const says = getByPath(spec.state ?? {}, result.path)
    return same(says, result.value)
      ? []
      : [
          `- ${result.path}: read now ${JSON.stringify(result.value)}${seen}; your state says ${JSON.stringify(says)}. If the snippet is the right device, update state.`,
        ]
  })
  const json = recipe.from === undefined && jsonTextFields(output)
  return problems.length
    ? [
        "The view's refresh doesn't read back its state:",
        ...problems,
        ...(json && json.length
          ? [
              `The output is JSON, so the regexes read it with its newlines escaped. Set "from" to the field holding the text: ${json.map((pointer) => JSON.stringify(pointer)).join(' or ')}.`,
            ]
          : []),
        '',
        REFRESH_GUIDE,
      ].join('\n')
    : undefined
}

/** JSON pointers to `output`'s top-level text fields, if it's a JSON object. */
function jsonTextFields(output: string) {
  let parsed: unknown
  try {
    parsed = JSON.parse(output)
  } catch {
    return undefined
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    return undefined
  return Object.entries(parsed)
    .filter(([, value]) => typeof value === 'string')
    .map(([key]) => `/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`)
}
