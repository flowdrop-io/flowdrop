/**
 * Svelte context plumbing for the messages system.
 *
 * The context value is a **getter** `() => Messages`, not a snapshot. Storing
 * a getter lets the consumer's i18n library drive reactivity, if it reads Svelte state:
 * they pass `messages={() => somethingReactive()}` to `<FlowDrop>`, the root
 * `$derived`s the merged tree, and `m()` re-reads it on every access. No
 * subscription, no store, no flowdrop-owned reactive primitive.
 *
 * Components rendered outside the root provider (Storybook stories, ad-hoc
 * mounts) silently fall back to `defaultMessages` rather than throwing — see
 * `getMessages()` below. Trade-off: a missing provider produces English
 * regardless of the consumer's locale, by design.
 */

import { getContext, hasContext, setContext } from 'svelte';
import { defaultMessages } from './defaults.js';
import type { Messages } from './types.js';

const KEY = Symbol('flowdrop.messages');

const defaultGetter: () => Messages = () => defaultMessages;

type Tree = Record<string, unknown>;
const isBranch = (value: unknown): value is Tree => typeof value === 'object' && value !== null;

/** Whether `tree` has every text there is. */
function isWhole(tree: Tree, base: Tree): boolean {
  return Object.keys(base).every((key) => {
    const own = tree[key];
    if (own === undefined || own === null) return false;
    const wanted = base[key];
    return !isBranch(wanted) || !isBranch(own) || isWhole(own, wanted);
  });
}

/** `tree` with what it lacks from `base`. It reads `tree` each time: a host may change it in place. */
function filled(tree: Tree, base: Tree): Tree {
  const out: Tree = {};
  const branches = new WeakMap<Tree, Tree>();
  for (const key of new Set([...Object.keys(base), ...Object.keys(tree)])) {
    Object.defineProperty(out, key, {
      enumerable: true,
      get() {
        const own = tree[key] ?? base[key];
        const wanted = base[key];
        if (own === wanted || !isBranch(own) || !isBranch(wanted)) return own;
        let branch = branches.get(own);
        if (!branch) branches.set(own, (branch = filled(own, wanted)));
        return branch;
      }
    });
  }
  return out;
}

/**
 * A host's own whole tree can be from an older version, without the texts that
 * came since. Those are then the English ones. Looked at once per tree.
 */
const completed = new WeakMap<Messages, Messages>();

function complete(getter: () => Messages): () => Messages {
  return () => {
    const tree = getter();
    if (tree === defaultMessages) return tree;
    let whole = completed.get(tree);
    if (!whole) {
      const [own, base] = [tree as unknown as Tree, defaultMessages as unknown as Tree];
      whole = isWhole(own, base) ? tree : (filled(own, base) as unknown as Messages);
      completed.set(tree, whole);
    }
    return whole;
  };
}

export function setMessages(getter: () => Messages): void {
  setContext(KEY, complete(getter));
}

/**
 * The context entry `setMessages` would create, for code that mounts a
 * component imperatively (`mount(Component, { target, context })`) and so has
 * no provider above it. The WebMCP confirm dialog is mounted this way.
 */
export function messagesContext(getter: () => Messages): Map<unknown, unknown> {
  return new Map([[KEY, complete(getter)]]);
}

/**
 * Returns the current messages getter. Components should call the result on
 * every read so locale switches in the consumer's i18n library propagate
 * without a subscription.
 *
 * Outside a provider, returns a getter that always yields `defaultMessages`.
 */
export function getMessages(): () => Messages {
  return getContext<() => Messages>(KEY) ?? defaultGetter;
}

/** Whether a provider stands above this component. Call it during initialisation. */
export function hasMessages(): boolean {
  return hasContext(KEY);
}

/**
 * Shorthand for the common pattern `getMessages()()` — read the current
 * merged messages tree once. Use inside templates: `m().form.array.moveUp`.
 */
export function m(): Messages {
  return getMessages()();
}
