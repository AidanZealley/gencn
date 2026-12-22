import type { Spec as JsonRenderSpec } from '@json-render/core'

/**
 * Where a value comes from, in the host's own terms: a tool to call, an MCP
 * resource, a webhook. gencn never looks inside.
 */
export type Source = Record<string, unknown>

/**
 * A view: a json-render spec, plus the sources it shows. Each source's whole
 * value is state at `/data/<name>`, which only its host writes.
 */
export type Spec = JsonRenderSpec & { data?: Record<string, Source> }

/** Whether a state path is, or is inside, a source's value. */
export const isDataPath = (path: string) =>
  path === '/data' || path.startsWith('/data/')
