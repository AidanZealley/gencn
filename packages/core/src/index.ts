import type * as blocks from './blocks/index.js'

export * from './blocks/index.js'
export { defineBlockDef, gap, type BlockDef, type PropsOf } from './block.js'
// gencn's own zod, for apps writing their own blocks: one copy, one version.
export { z } from 'zod'
export { CALL_TOOL, createCatalog, type Catalog } from './catalog.js'
export { toolPrompt, type ToolPromptOptions } from './prompt.js'
export { isDataPath, type Source, type Spec } from './spec.js'
export { prepareSpec, type Prepared, type PrepareOptions } from './prepare.js'
export { checkSpec, isExpression } from './check.js'
export { checkData } from './check-data.js'
export { toolCalls, type ToolCall } from './calls.js'
export type {
  Args,
  Host,
  Outcome,
  SourceStatus,
  Update,
  Watch,
} from './host.js'
export { poll } from './poll.js'

/** Every block gencn defines, by name, as a type only. */
export type Blocks = typeof blocks
export type BlockName = keyof Blocks
