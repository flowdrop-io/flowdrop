import { describe, expect, it } from 'vitest';
import { reconcileSwimlanes } from '$lib/utils/swimlanes/reconcile.js';
import { chat, lane, lists, node, set, stored, workflow } from './fixtures.js';

describe('reconcileSwimlanes', () => {
  it('returns the workflow itself when there is nothing to drop', () => {
    const document = chat();
    expect(reconcileSwimlanes(document)).toBe(document);
    const none = workflow([]);
    expect(reconcileSwimlanes(none)).toBe(none);
    const php = workflow([], []);
    expect(reconcileSwimlanes(php)).toBe(php);
  });

  it('leaves a lane without a list as it is', () => {
    const document = workflow([], { s: set([{ id: 'a', size: 100 } as never]) });
    expect(reconcileSwimlanes(document)).toBe(document);
  });

  it('drops nodes that are gone, keeping what it does not know', () => {
    const before = chat();
    const document = { ...before, nodes: before.nodes.filter((entry) => entry.id !== 'a1') };
    const after = reconcileSwimlanes(document);
    expect(lists(after)).toEqual([[], ['b1']]);
    expect(stored(after)).toMatchObject({ color: 'red', lanes: [{ mood: 1 }, {}] });
    expect(after.nodes).toBe(document.nodes);
    expect(after.edges).toBe(document.edges);
  });

  it('keeps a node in one lane: the first by set id and lane order', () => {
    const document = workflow([node('a1', 140, 60), node('b1', 140, 260)], {
      z: set([lane('a', 200, ['a1'])]),
      s: set([lane('a', 200, ['b1', 'b1']), lane('b', 200, ['a1', 'b1'])])
    });
    const after = reconcileSwimlanes(document);
    expect(lists(after, 's')).toEqual([['b1'], ['a1']]);
    expect(lists(after, 'z')).toEqual([[]]);
    expect(reconcileSwimlanes(after)).toBe(after);
  });

  it('keeps a set it cannot read, and does not count its lists', () => {
    const broken = { lanes: [{ id: 'a', nodes: ['a1', 'gone'] }] };
    const document = workflow([node('a1', 140, 60)], {
      a: broken,
      s: set([lane('a', 200, ['a1', 'gone'])])
    });
    const after = reconcileSwimlanes(document);
    expect(stored(after, 'a')).toBe(broken);
    expect(lists(after)).toEqual([['a1']]);
  });
});
