import type { Source } from './spec.js'

/** A source's value now, or why it's unknown. */
export type Update = { value: unknown } | { problem: string }

/** A source being followed. */
export type Watch = {
  stop(): void
  /** Reads it again now. A pushed source needs none. */
  refresh?(): void
}

export type Args = Record<string, unknown>

/** What became of a tool call. `declined`: the person said no when asked. */
export type Outcome =
  | { outcome: 'done' }
  /** `message` is for the person: the view gives it as `actionProblem`. */
  | { outcome: 'failed'; message?: string }
  | { outcome: 'declined' }

/** All gencn needs of an app: how to follow a value, and how to run a tool. */
export type Host = {
  /**
   * Calls `onUpdate` with the value as soon as it's known, then each time it
   * changes: polled (see `poll`) or pushed, which gencn never knows.
   */
  watch(source: Source, onUpdate: (update: Update) => void): Watch
  /**
   * Runs a tool for the person, at most once. A call that needs approval
   * asks here, in the app's own UI.
   */
  run(tool: string, args: Args): Promise<Outcome>
}

/** How current a source's value is. */
export type SourceStatus =
  | { kind: 'loading' }
  | { kind: 'live'; at: number }
  /** Its last value, from `at`, still shows, but it can't be reached now. */
  | { kind: 'stale'; at: number; problem: string }
  /** It can't be reached, and never had a value. */
  | { kind: 'failed'; problem: string }
