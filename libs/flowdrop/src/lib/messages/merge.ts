/**
 * Deep-merge a `MessagesOverride` onto the canonical `Messages` tree.
 *
 * Hand-written rather than pulled from lodash because the shape is known and
 * fixed: leaves are strings or functions, branches are plain objects. The
 * walker is smaller than the lodash import and has no edge cases we don't
 * want.
 *
 * Rules:
 *   - `undefined` partial returns the base reference unchanged (cheap path
 *     for the no-override case).
 *   - Override branches are walked recursively and merged with their base.
 *   - Override leaves replace base leaves wholesale. Functions and strings
 *     are interchangeable per `DeepPartial` (see `./types.ts`).
 *   - Keys not present in the override fall through to the base.
 *
 * `terms` are special: the English texts are built from them. So when the
 * override renames one and the base is `defaultMessages`, the base is built anew
 * with those terms before the host's own texts go on top. Any other base keeps its
 * texts, since they may be another language's: pass `terms` and texts in one call.
 *
 * Identity preservation: when a subtree of `partial` resolves to values that
 * are already `===` to the corresponding base values (string interning makes
 * this the common case for paraglide-style overrides — `p.save()` returns
 * the same `'Save'` string each call), the base reference is returned
 * unchanged. This stops downstream `$derived(m().branch)` reads in components
 * from invalidating on every parent re-render when the consumer passes an
 * inline `messages={{...}}` literal whose contents are stable but whose
 * outer identity churns. Function leaves still create fresh identities, but
 * they aren't read in render hotspots.
 */

import { buildMessages, defaultMessages } from './defaults.js';
import { defaultTerms, type Terms } from './terms.js';
import type { Messages, MessagesOverride } from './types.js';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  typeof value !== 'function';

export function mergeMessages(base: Messages, partial: MessagesOverride | undefined): Messages {
  if (partial === undefined) return base;
  const start = base === defaultMessages ? englishFor(partial.terms) : base;
  return mergeNode(start, partial) as Messages;
}

/** English trees by their terms, so an override that is written inline keeps its identity. */
const englishByTerms = new Map<string, Messages>();

function englishFor(override: MessagesOverride['terms']): Messages {
  const terms = mergeNode(defaultTerms, override) as Terms;
  if (terms === defaultTerms) return defaultMessages;
  const key = JSON.stringify(terms);
  let english = englishByTerms.get(key);
  if (!english) englishByTerms.set(key, (english = buildMessages(terms)));
  return english;
}

function mergeNode(base: unknown, partial: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(partial)) return partial ?? base;
  let out: Record<string, unknown> | null = null;
  for (const key of Object.keys(partial)) {
    const baseChild = base[key];
    const partialChild = partial[key];
    const merged =
      isPlainObject(baseChild) && isPlainObject(partialChild)
        ? mergeNode(baseChild, partialChild)
        : (partialChild ?? baseChild);
    if (merged !== baseChild) {
      if (out === null) out = { ...base };
      out[key] = merged;
    }
  }
  return out ?? base;
}
