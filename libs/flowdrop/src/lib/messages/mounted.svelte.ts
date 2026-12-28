/**
 * The messages of a component a mount function puts on the page itself, with no
 * `App` above it to merge and provide them.
 */

import { defaultMessages } from './defaults.js';
import { mergeMessages } from './merge.js';
import { messagesContext } from './context.js';
import type { Messages, MessagesOverride } from './types.js';

/** What a mount option `messages` takes: a partial tree, or a getter for one. */
export type MessagesOption = MessagesOverride | (() => MessagesOverride);

/**
 * Provide `option` to a mounted component and to the instance's code outside the
 * component tree.
 *
 * @returns `context` for `mount()`, and `release` for when it is destroyed
 */
export function provideMountMessages(
  instance: { setMessages(get: () => Messages): void },
  option: MessagesOption | undefined
): { context: Map<unknown, unknown> | undefined; release: () => void } {
  if (!option) return { context: undefined, release: () => {} };
  const merged = $derived(
    mergeMessages(defaultMessages, typeof option === 'function' ? option() : option)
  );
  const get = () => merged;
  instance.setMessages(get);
  return {
    context: messagesContext(get),
    release: () => instance.setMessages(() => defaultMessages)
  };
}
