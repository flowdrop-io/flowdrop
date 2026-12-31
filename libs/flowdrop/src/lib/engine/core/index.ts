/**
 * The core of the workflow engine: nodes, wires, config, interface and
 * Playground chat. No Svelte, no DOM, no clock, no random, and nothing of the
 * drawing layer (lanes, buses).
 *
 * @module engine/core
 */

export {
  apply,
  type Applied,
  type ApplyFailure,
  type Change,
  type Edit,
  type Env
} from './apply.js';
export { withoutNode, withoutRepliesOnRemovedNodes } from './delete.js';
export { followSwap, planSwap, type SwapPortMapping } from './swap.js';
export type * from './types.js';
