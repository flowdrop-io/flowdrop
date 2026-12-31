/**
 * Unit Test - engine drawing: `settle` after an edit
 */

import { describe, expect, it } from 'vitest';
import { apply, type Edit } from '$lib/engine/core/index.js';
import { settle, type SwapHint } from '$lib/engine/drawing/settle.js';
import { deepFreeze, NODE_TYPES, workflow } from './engineFixtures.js';

/** `apply` + `settle`, on frozen data. */
function edited(edit: Edit) {
  const before = deepFreeze(workflow());
  const result = apply(before, edit, { nodeTypes: NODE_TYPES });
  if (!result.ok) throw new Error(result.code);
  const swapped = result.changes.find((change) => change.type === 'node_swapped');
  const hint: SwapHint | undefined = swapped;
  return settle(before, deepFreeze(result.workflow), hint);
}

describe('settle', () => {
  it('returns the same object when nothing has to change', () => {
    const clean = deepFreeze(workflow());
    expect(settle(clean, clean)).toBe(clean);
    expect(settle(null, clean)).toBe(clean);
    const renamed = deepFreeze({ ...clean, name: 'Other' });
    expect(settle(clean, renamed)).toBe(renamed);
  });

  it('takes a deleted node out of the lanes and off the buses', () => {
    const after = edited({ type: 'delete', id: 'text.1' });
    expect(after.metadata.swimlanes?.team.lanes[0].nodes).toEqual([]);
    expect(after.metadata.buses?.fields.lines).toBeUndefined();
  });

  it('gives a swapped node the place of the old one in its lane and on its buses', () => {
    const after = edited({ type: 'swap', id: 'text.1', nodeType: 'writer' });
    expect(after.metadata.swimlanes?.team.lanes[0].nodes).toEqual(['writer.1']);
    expect(after.metadata.buses?.fields.lines?.answer.from).toBe('writer.1-output-answer');
  });

  it('can leave the buses for later', () => {
    const before = workflow();
    const after = { ...before, nodes: [], edges: [] };
    const next = settle(before, after, undefined, { buses: false });
    expect(next.metadata.buses).toBe(before.metadata.buses);
    expect(next.metadata.swimlanes?.team.lanes[0].nodes).toEqual([]);
  });

  it('drops how a wire is drawn', () => {
    const before = workflow();
    const styled = { ...before, edges: [{ ...before.edges[0], style: 'x', class: 'y' }] };
    expect(settle(null, styled).edges[0]).toEqual(before.edges[0]);
  });
});
