/**
 * Messages module — typed, overridable, translation-ready user-facing strings.
 *
 * See `./defaults.ts` for the canonical shape, `./context.ts` for the runtime
 * plumbing, and the i18n guide in the docs site (`.docs/`) for consumer recipes.
 */

export { defaultMessages } from './defaults.js';
export { mergeMessages } from './merge.js';
export { setMessages, getMessages, hasMessages, messagesContext, m } from './context.js';
export { countTerms, defaultTerms } from './terms.js';
export type { Term, Terms, TermCounts } from './terms.js';
export type { Messages, MessagesOverride, DeepPartial } from './types.js';
export { provideMountMessages } from './mounted.svelte.js';
export type { MessagesOption } from './mounted.svelte.js';
