/**
 * Unit Test - the id of a swapped node skips ids the workflow still names
 */

import { describe, expect, it } from 'vitest';
import { apply } from '$lib/engine/core/index.js';
import { runCommands } from '$lib/engine/headless.js';
import type { Workflow } from '$lib/types/index.js';
import { deepFreeze, NODE_TYPES, workflow } from './engineFixtures.js';

/** The id `text.1` gets when swapped for a writer. */
function swappedId(change: (before: Workflow) => void): string {
  const before = workflow();
  change(before);
  const result = apply(
    deepFreeze(before),
    { type: 'swap', id: 'text.1', nodeType: 'writer' },
    { nodeTypes: NODE_TYPES }
  );
  if (!result.ok) throw new Error(result.code);
  return result.workflow.nodes[1].id;
}

describe('the id a swap creates', () => {
  it('is the next of its type when nothing names that', () => {
    expect(swappedId(() => {})).toBe('writer.1');
  });

  it.each<[string, (before: Workflow) => void]>([
    [
      'an interface binding',
      (w) => (w.interface!.outputs![0].bindings = [{ nodeId: 'writer.1', portId: 'answer' }])
    ],
    [
      'a Playground reply',
      (w) => (w.playground!.chat!.replies = [{ node_id: 'writer.1', port: 'answer' }])
    ],
    ['a lane', (w) => w.metadata.swimlanes!.team.lanes[0].nodes.push('writer.1')],
    ['a bus line', (w) => (w.metadata.buses!.fields.lines!.answer.from = 'writer.1-output-answer')],
    [
      'a wire of a bus',
      (w) => (w.metadata.buses!.fields.lines!.answer.to = ['writer.1-input-prompt'])
    ]
  ])('skips one that %s names', (_, change) => {
    expect(swappedId(change)).toBe('writer.2');
  });

  it('skips several, and is not confused by an id that only begins alike', () => {
    expect(
      swappedId((w) => w.metadata.swimlanes!.team.lanes[0].nodes.push('writer.1', 'writer.2'))
    ).toBe('writer.3');
    expect(swappedId((w) => w.metadata.swimlanes!.team.lanes[0].nodes.push('writer.10'))).toBe(
      'writer.1'
    );
  });

  it('skips one a node without a type has', () => {
    expect(
      swappedId((w) => {
        w.nodes[2].id = 'writer.1';
        w.nodes[2].data.metadata = undefined as never;
      })
    ).toBe('writer.2');
  });

  it('is the same from the swap command', () => {
    const input = workflow();
    input.interface!.outputs![0].bindings = [{ nodeId: 'writer.1', portId: 'answer' }];
    const output = runCommands({
      workflow: input,
      nodeTypes: NODE_TYPES,
      commands: ['swap text.1 with writer']
    });
    expect(output.ok && output.workflow.nodes[1].id).toBe('writer.2');
    // The binding of the node that is gone stays where it was.
    expect(output.ok && output.workflow.interface?.outputs?.[0].bindings[0].nodeId).toBe(
      'writer.1'
    );
  });
});
