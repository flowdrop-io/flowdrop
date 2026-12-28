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
 *   - Override leaves replace base leaves wholesale. A string also stands in for
 *     a function, for a host whose texts come from JSON.
 *   - What cannot be a text there (a list for a branch, a string for a term) is
 *     left out with a warning in the console, so bad data does not stop the editor.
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

export function mergeMessages(
  base: Messages,
  partial: MessagesOverride | null | undefined
): Messages {
  if (partial === undefined || partial === null) return base;
  const start = base === defaultMessages ? englishFor(partial.terms) : base;
  return mergeNode(start, partial, 'messages') as Messages;
}

/** English trees by their terms, so an override that is written inline keeps its identity. */
const englishByTerms = new Map<string, Messages>();

function englishFor(override: MessagesOverride['terms']): Messages {
  const terms = mergeNode(defaultTerms, override, 'messages.terms') as Terms;
  if (terms === defaultTerms) return defaultMessages;
  const key = JSON.stringify(terms);
  let english = englishByTerms.get(key);
  if (!english) englishByTerms.set(key, (english = buildMessages(terms)));
  return english;
}

/** Paths warned about: a merge runs again whenever what the host's getter reads changes. */
const warned = new Set<string>();

/** What the host gave at `path`, or undefined when a text of that shape cannot be used there. */
function usable(base: unknown, given: unknown, path: string): unknown {
  if (given === undefined || given === null) return undefined;
  // A few texts are lists (the assistant's suggestions), which a host may also empty.
  if (Array.isArray(base) && Array.isArray(given)) return given;
  // PHP writes an empty array as `[]`, also where it means an object.
  if (Array.isArray(given) && given.length === 0) return undefined;
  const isText = typeof given === 'string' || typeof given === 'function';
  const fits = isPlainObject(base) ? isPlainObject(given) : isText && !Array.isArray(base);
  if (fits) {
    // JSON has no functions: a plain text then stands in, without the parameters.
    return typeof base === 'function' && typeof given === 'string' ? () => given : given;
  }
  if (!warned.has(path)) {
    warned.add(path);
    // eslint-disable-next-line no-console -- a mistake of the host, which the logger would keep quiet
    console.warn(
      `[FlowDrop] ${path} should be ${isPlainObject(base) ? 'an object' : Array.isArray(base) ? 'a list' : 'a text'}. The default is used.`
    );
  }
  return undefined;
}

function mergeNode(base: unknown, partial: unknown, path: string): unknown {
  const given = usable(base, partial, path);
  if (given === undefined) return base;
  if (!isPlainObject(base) || !isPlainObject(given)) return given;
  let out: Record<string, unknown> | null = null;
  for (const key of Object.keys(given)) {
    const baseChild = base[key];
    // A key we do not know has no shape to compare with: it stays as the host wrote it.
    const merged =
      baseChild === undefined ? given[key] : mergeNode(baseChild, given[key], `${path}.${key}`);
    if (merged !== baseChild) {
      if (out === null) out = { ...base };
      out[key] = merged;
    }
  }
  return out ?? base;
}
