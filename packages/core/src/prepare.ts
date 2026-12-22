import { viewTools } from './calls.js'
import type { Catalog } from './catalog.js'
import { autoFix, checkSpec } from './check.js'
import { checkData } from './check-data.js'
import type { Source, Spec } from './spec.js'

export type PrepareOptions = {
  /**
   * Whether a view may follow this source. It's read again and again with
   * nobody asked, so allow only what's safe to read.
   */
  canRead(source: Source): boolean | Promise<boolean>
  /** Whether a view's controls may call this tool. `run` can still ask first. */
  canCall(tool: string): boolean | Promise<boolean>
  /**
   * Reads a source once, to check the view against real values. Only called
   * for sources `canRead` allows. Without it, wrong field names go unnoticed.
   */
  read?(source: Source): unknown
}

/** A view ready to show, with what to tell the model of it, or why it isn't. */
export type Prepared = { spec: Spec; note?: string } | { problem: string }

const list = (heading: string, lines: string[]) =>
  lines.length
    ? [heading, ...lines.map((line) => `- ${line}`)].join('\n')
    : undefined

/**
 * A model's view, ready to show: mended where that's safe, then checked
 * against the catalog, what the app allows, and its sources' values now.
 * `problem` and `note` are text for the model. A source that can't be
 * reached is only a note: the view shows it once it's back.
 */
export async function prepareSpec(
  catalog: Catalog,
  input: unknown,
  { canRead, canCall, read }: PrepareOptions,
): Promise<Prepared> {
  // Nothing to mend in what isn't a spec at all; checkSpec says so.
  let spec = input as Spec
  try {
    spec = autoFix(spec)
  } catch {}
  const invalid = checkSpec(catalog, spec)
  if (invalid) return { problem: invalid }

  const sources = Object.entries(spec.data ?? {})
  const refused = await Promise.all([
    ...sources.map(async ([name, source]) =>
      (await canRead(source))
        ? []
        : [`"${name}" in data: ${JSON.stringify(source)} can't be a source.`],
    ),
    ...viewTools(spec).map(async (tool) =>
      (await canCall(tool)) ? [] : [`There is no tool "${tool}" to call.`],
    ),
  ])
  const problem = list("The view uses what it can't:", refused.flat())
  if (problem) return { problem }
  if (!read) return { spec }

  const values: Record<string, unknown> = {}
  const unread: string[] = []
  await Promise.all(
    sources.map(async ([name, source]) => {
      try {
        values[name] = await read(source)
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error)
        unread.push(`"${name}": ${why}`)
      }
    }),
  )
  const { wrong, missing } = checkData(catalog, spec, values)
  if (wrong) return { problem: wrong }
  const note = [
    list(
      "The view is shown, but these sources can't be read now, so its use of them is unchecked:",
      unread,
    ),
    missing,
  ]
    .filter(Boolean)
    .join('\n\n')
  return { spec, ...(note && { note }) }
}
