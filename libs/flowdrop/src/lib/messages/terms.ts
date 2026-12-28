/**
 * What the things on the canvas are called.
 *
 * "Node" and "edge" are the words of the graph and the engine; the texts say what a
 * thing is. The English texts in `./defaults.ts` are built from these terms, so a
 * host that says "stage" for a step replaces one term, not every text.
 */

import type { NodeKindCounts } from '../utils/nodeKind.js';

/** A noun in the singular and the plural, in lower case unless it is always written with a capital. */
export interface Term {
  one: string;
  many: string;
}

export interface Terms {
  /** A node that can run. */
  step: Term;
  note: Term;
  caption: Term;
  /** A node of a host's own type that cannot run (`NodeMetadata.executable: false`). */
  item: Term;
  /** An edge: the line between two ports. */
  wire: Term;
}

export const defaultTerms: Terms = {
  step: { one: 'step', many: 'steps' },
  note: { one: 'note', many: 'notes' },
  caption: { one: 'caption', many: 'captions' },
  item: { one: 'item', many: 'items' },
  wire: { one: 'wire', many: 'wires' }
};

/** "a step", "an action". By the first letter; a "u" is mostly said "you". */
export function a(word: string): string {
  return `${/^[aeio]/i.test(word) ? 'an' : 'a'} ${word}`;
}

/** "step" → "Step", for the start of a text. */
export function capitalized(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** The words the English texts take from the terms. A capital one starts a text. */
export function wordsOf({ step, wire }: Terms) {
  return {
    step: step.one,
    steps: step.many,
    Step: capitalized(step.one),
    Steps: capitalized(step.many),
    wire: wire.one,
    wires: wire.many,
    Wire: capitalized(wire.one),
    Wires: capitalized(wire.many)
  };
}

/** How many of each to name: kinds of node, and wires. */
export type TermCounts = NodeKindCounts & { wire?: number };

const ORDER = ['step', 'note', 'caption', 'item', 'wire'] as const satisfies (keyof Terms)[];

/** What `countTerms` needs of the messages. */
export interface CountingMessages {
  terms?: Terms;
  counted?: {
    count: (p: { n: number; term: Term }) => string;
    list: (p: { parts: string[] }) => string;
  };
}

/** The English way to count and to list; `messages.counted` by default. */
export const englishCounted = {
  count: ({ n, term }: { n: number; term: Term }) => `${n} ${n === 1 ? term.one : term.many}`,
  list: ({ parts }: { parts: string[] }) =>
    parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
};

/**
 * A mixed selection in words: "2 steps and 1 note". A kind with none is left out;
 * when there is nothing at all it says "0 steps".
 *
 * A host may provide a whole tree of its own through `setMessages`, written before
 * `terms` and `counted` existed: those fall back to English.
 */
export function countTerms(messages: CountingMessages, counts: TermCounts): string {
  const { terms = defaultTerms, counted = englishCounted } = messages;
  const parts = ORDER.filter((key) => counts[key]).map((key) =>
    counted.count({ n: counts[key]!, term: terms[key] })
  );
  return parts.length > 0 ? counted.list({ parts }) : counted.count({ n: 0, term: terms.step });
}
