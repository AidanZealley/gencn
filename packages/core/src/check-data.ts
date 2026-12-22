import {
  createDirectiveRegistry,
  getByPath,
  resolvePropValue,
  type PropResolutionContext,
} from '@json-render/core'
import { fit } from './block.js'
import type { Catalog } from './catalog.js'
import { objectsIn, pathsOf } from './check.js'
import { directives } from './expressions.js'
import { isDataPath, type Spec } from './spec.js'

/** Rows of a list worth looking at to know its fields. */
const ROWS = 50

const short = (value: unknown) => {
  const text = JSON.stringify(value) ?? String(value)
  return text.length > 80 ? `${text.slice(0, 79)}…` : text
}

/** What's at `path`'s nearest existing parent, to choose a field from. */
function fieldsNear(root: unknown, path: string) {
  let at = path
  for (;;) {
    at = at.slice(0, at.lastIndexOf('/'))
    const parent = at === '' ? root : getByPath(root as never, at)
    if (typeof parent === 'object' && parent !== null) {
      const fields = Object.keys(parent)
      return fields.length ? ` There is: ${fields.join(', ')}.` : ''
    }
    if (at === '') return ''
  }
}

/**
 * Checks a spec that passed `checkSpec` against its sources' values, by
 * name, as read when it's generated. Leave out a source that can't be read. `wrong` is what can't be shown, for the
 * model to fix. `missing` is fields that aren't there now: a mistake, or
 * something that comes and goes, such as an offline printer's temperature,
 * which only the model can tell. Both are text for it, or nothing.
 */
export function checkData(
  catalog: Catalog,
  spec: Spec,
  values: Readonly<Record<string, unknown>>,
): { wrong?: string; missing?: string } {
  const state = { ...spec.state, data: values }
  const registry = createDirectiveRegistry(directives)
  const wrong = new Set<string>()
  /** By what reads it: a row's field counts as there if any row has it. */
  const absent = new Map<string, string>()
  const present = new Set<string>()

  const look = (
    key: string,
    value: unknown,
    context: PropResolutionContext,
  ) => {
    const note = (id: string, found: unknown, hint: () => string) => {
      if (found !== undefined) present.add(id)
      else if (!absent.has(id)) absent.set(id, `${id} isn't there.${hint()}`)
    }
    for (const object of objectsIn(value)) {
      for (const path of pathsOf(object)) {
        if (!isDataPath(path)) continue
        // One left out couldn't be read, so nothing is known of its fields.
        if (!Object.hasOwn(values, path.split('/')[2] ?? '')) continue
        note(`"${key}" reads "${path}", which`, getByPath(state, path), () =>
          fieldsNear(state, path),
        )
      }
      if (typeof object.$item === 'string' && object.$item !== '') {
        const path = `/${object.$item.replace(/^\//, '')}`
        const { repeatItem } = context
        note(
          `"${key}" reads item field "${object.$item}", which`,
          getByPath(repeatItem as never, path),
          () => fieldsNear(repeatItem, path),
        )
      }
    }
  }

  const walk = (key: string, context: PropResolutionContext) => {
    const element = spec.elements[key]
    const block = catalog.blocks.find(({ name }) => name === element?.type)
    if (!element || !block) return
    const { props = {}, on, visible, repeat, children = [] } = element
    look(key, [props, on, visible], context)
    for (const [prop, written] of Object.entries(props)) {
      const value = resolvePropValue(written, context)
      if (value === undefined || value === null) continue
      const { problem } = fit(block, prop, value)
      if (problem) {
        wrong.add(`"${key}".${prop} can't show ${short(value)}: ${problem}`)
      }
    }
    if (!repeat) {
      children.forEach((child) => walk(child, context))
      return
    }
    const written: unknown = repeat.statePath
    const rows =
      typeof written === 'string'
        ? getByPath(state, written)
        : resolvePropValue(written, context)
    look(key, { statePath: written }, context)
    if (rows === undefined || rows === null) return
    if (!Array.isArray(rows)) {
      wrong.add(`"${key}" repeats over ${short(rows)}, which isn't a list.`)
      return
    }
    rows.slice(0, ROWS).forEach((repeatItem, repeatIndex) =>
      children.forEach((child) =>
        walk(child, {
          ...context,
          repeatItem,
          repeatIndex,
          repeatBasePath: `${String(written)}/${repeatIndex}`,
        }),
      ),
    )
  }
  walk(spec.root, { stateModel: state, directives: registry })

  const missing = [...absent].flatMap(([id, text]) =>
    present.has(id) ? [] : [text],
  )
  const list = (heading: string, lines: string[]) =>
    lines.length
      ? [heading, ...lines.map((line) => `- ${line}`)].join('\n')
      : undefined
  return {
    wrong: list("The view can't show what its sources returned:", [...wrong]),
    missing: list(
      "The view reads fields its sources don't have now. Fix the name, or leave it if the field comes and goes:",
      missing,
    ),
  }
}
