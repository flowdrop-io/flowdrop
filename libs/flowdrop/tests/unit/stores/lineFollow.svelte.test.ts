/** What the canvas follows: a kept wire that is gone is noticed, and stays let go of. */
import { describe, it, expect } from 'vitest';
import { LineFollow } from '$lib/stores/lineFollow.svelte.js';
import type { Workflow } from '$lib/types/index.js';
import { edge, node, workflow } from '../utils/bus/fixtures.js';

const nodes = [node('a', { outputs: ['title'] }), node('b', { inputs: ['in'] })];
const wire = edge('a', 'title', 'b', 'in');

describe('LineFollow', () => {
  it('says when the kept wire is gone', () => {
    let current = $state.raw<Workflow>(workflow(nodes, [wire]));
    const follow = new LineFollow(() => ({ workflow: current, selected: null, enabled: true }));
    expect(follow.keptGone).toBe(false);

    follow.keep({ edgeId: wire.id });
    expect(follow.keptGone).toBe(false);
    expect(follow.current?.edgeIds.has(wire.id)).toBe(true);

    current = workflow(nodes, []);
    expect(follow.keptGone).toBe(true);
    follow.keep(null);
    current = workflow(nodes, [wire]);
    expect(follow.current).toBeNull();
  });
});
