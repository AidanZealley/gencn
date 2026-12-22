// gencn's renderer. React is an optional peer of gencn: only this
// subpath needs it.
export {
  createBlocks,
  defineBlock,
  type Block,
  type BlockView,
  type ExactCover,
  type ViewBlocks,
} from './blocks.js'
export {
  useGencnView,
  type GencnView,
  type GencnViewOptions,
} from './useGencnView.js'
// For blocks whose controls change something, so apps never import
// json-render themselves; it stays one copy, gencn's.
export { useAction, useControl } from './useControl.js'
