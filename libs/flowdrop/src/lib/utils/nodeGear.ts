import { getContext, setContext } from 'svelte';

/**
 * Whether a node shows the gear that opens its config. UniversalNode knows the
 * node's data and answers here; the gear itself asks, so no node component has to
 * pass it on.
 */
const KEY = Symbol('fd-node-gear');

export function provideNodeGear(hidden: () => boolean): void {
  setContext(KEY, hidden);
}

/** True inside a node whose type has no config panel. False outside a UniversalNode. */
export function nodeGearHidden(): () => boolean {
  return getContext<(() => boolean) | undefined>(KEY) ?? (() => false);
}
