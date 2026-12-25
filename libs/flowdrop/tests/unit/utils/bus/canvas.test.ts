import { describe, expect, it } from 'vitest';
import { putWiresOnBus } from '$lib/utils/bus/edits.js';
import { hideBusEdges, unhideBusEdges } from '$lib/utils/bus/canvas.js';
import { edge, withBus } from './fixtures.js';

describe('edges on a bus, on the canvas', () => {
  const onBus = edge('read.1', 'title', 'email.1', 'subject', { label: 'mine' });
  const plain = edge('read.1', 'body', 'email.1', 'to');
  const workflow = putWiresOnBus(
    { ...withBus(), edges: [onBus, plain] },
    { busId: 'bus', edgeIds: [onBus.id] }
  );

  it('hides the edges a bus draws and no other', () => {
    const [hidden, shown] = hideBusEdges([onBus, plain], workflow);
    expect(hidden.hidden).toBe(true);
    expect(shown).toBe(plain);
    expect(onBus.hidden).toBeUndefined();
  });

  it('takes the flag off again before the edges are stored', () => {
    const saved = unhideBusEdges(hideBusEdges([onBus, plain], workflow), workflow.edges);
    expect(saved[0]).toEqual(onBus);
    expect('hidden' in saved[0]).toBe(false);
    expect(saved[1]).toBe(plain);
  });

  it('keeps a flag the workflow already had', () => {
    const stored = { ...plain, hidden: true };
    expect(unhideBusEdges([stored], [stored])[0]).toBe(stored);
  });

  it('hands back the same list when there is nothing to do', () => {
    const edges = [plain];
    expect(unhideBusEdges(edges, [])).toBe(edges);
  });
});
