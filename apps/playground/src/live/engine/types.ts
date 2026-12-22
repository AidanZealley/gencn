import type { Spec as JsonRenderSpec } from '@json-render/core'

/**
 * Where a value comes from, as the host understands it: a tool, an MCP
 * resource, a webhook. gencn never looks inside.
 */
export type Source = Record<string, unknown>

/** A source's value now, or why it's unknown. */
export type Update = { value: unknown } | { problem: string }

/** A source being watched. */
export type Watch = {
  stop(): void
  /** Reads it again now. Pushed sources have no need of it. */
  refresh?(): void
}

/** What became of an action. `declined`: the host asked, and got a no. */
export type Outcome =
  | { outcome: 'done' }
  | { outcome: 'failed'; message?: string }
  | { outcome: 'declined' }

/** All gencn needs of an app: how to follow a value, and how to run a tool. */
export type Host = {
  /** Calls `onUpdate` with the value now, then each time it changes. */
  watch(source: Source, onUpdate: (update: Update) => void): Watch
  /** Runs a tool for the person, once. Asks them first if it needs to. */
  run(tool: string, args: Record<string, unknown>): Promise<Outcome>
}

/** A json-render spec, plus the sources whose values it reads at `/data`. */
export type LiveSpec = JsonRenderSpec & { data?: Record<string, Source> }

export type SourceStatus =
  | { kind: 'loading' }
  | { kind: 'live'; at: number }
  /** It had a value, which is still shown, but can't be reached now. */
  | { kind: 'stale'; at: number; problem: string }
  /** It never had a value. */
  | { kind: 'failed'; problem: string }
