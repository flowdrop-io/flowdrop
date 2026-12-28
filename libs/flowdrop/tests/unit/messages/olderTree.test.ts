/**
 * A host can provide a whole tree of its own, written for an older version.
 * The texts that came since are then the English ones, and nothing throws.
 */
import { describe, expect, it } from 'vitest';
import { defaultMessages, messagesContext, type Messages } from '$lib/messages/index.js';
import { canvasTexts } from '$lib/utils/canvasNames.js';

const provided = (tree: Messages) => [...messagesContext(() => tree).values()][0] as () => Messages;

describe('a tree from an older version', () => {
  const { canvas, library, terms, counted, ...rest } = defaultMessages;
  const older = {
    ...rest,
    layout: { ...rest.layout, nodesTab: 'Knoten' }
  } as unknown as Messages;

  it('gets the texts it lacks and keeps its own', () => {
    const messages = provided(older)();
    expect(messages.layout.nodesTab).toBe('Knoten');
    expect([messages.canvas, messages.library]).toEqual([canvas, library]);
    expect([messages.terms, messages.counted]).toEqual([terms, counted]);
    expect(() => canvasTexts(messages)).not.toThrow();
  });

  it('is completed once', () => {
    const get = provided(older);
    expect(get()).toBe(get());
    expect(provided(defaultMessages)()).toBe(defaultMessages);
  });

  it('is read each time: a host can change its tree in place', () => {
    for (const tree of [
      structuredCloneTexts(defaultMessages),
      { ...older, common: { ...older.common } }
    ]) {
      const get = provided(tree);
      expect(get().common.save).toBe('Save');
      (tree.common as { save: string }).save = 'Sichern';
      expect(get().common.save).toBe('Sichern');
    }
  });
});

/** A copy whose branches can be written; the functions stay. */
function structuredCloneTexts<T>(tree: T): T {
  if (typeof tree !== 'object' || tree === null || Array.isArray(tree)) return tree;
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => [key, structuredCloneTexts(value)])
  ) as T;
}
