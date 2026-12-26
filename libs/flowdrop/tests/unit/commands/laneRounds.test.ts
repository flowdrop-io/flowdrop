/**
 * Unit Test — how often a Tidy of a lane is run over: a round costs as much as
 * a whole Tidy of its cards, so many cards get one.
 */

import { describe, expect, it, vi } from 'vitest';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { executeCommand } from '$lib/commands/executor.js';
import { tidyLanes } from '$lib/layout/laneTidy.js';
import { lane, node, set, workflow } from '../utils/swimlanes/fixtures.js';

vi.mock('$lib/layout/laneTidy.js', async (original) => {
  const real = await original<typeof import('$lib/layout/laneTidy.js')>();
  return { ...real, tidyLanes: vi.fn(real.tidyLanes) };
});

/** A lane of cards in a row, all to be moved to its top. */
function rounds(count: number): number {
  const nodes = Array.from({ length: count }, (_, i) => node(`n${i}`, 140 + i * 280, 160));
  const fd = createFlowDropInstance({ id: `rounds-${count}` });
  fd.workflow.initialize(
    workflow(nodes, {
      s: set(
        [
          lane(
            'a',
            400,
            nodes.map((one) => one.id)
          )
        ],
        [0, 0],
        140 + count * 280
      )
    })
  );
  const context = createStoreCommandContext([], undefined, fd)!;
  context.measureNode = () => ({ width: 200, height: 100 });
  vi.mocked(tidyLanes).mockClear();
  expect(executeCommand({ type: 'lanes_tidy', target: 'a' }, context).ok).toBe(true);
  return vi.mocked(tidyLanes).mock.calls.length;
}

describe('rounds of "Tidy this lane"', () => {
  it('is one for many cards', () => {
    expect(rounds(40)).toBe(1);
  });

  it('goes on until nothing moves for a few', () => {
    expect(rounds(4)).toBeGreaterThan(1);
  });
});
