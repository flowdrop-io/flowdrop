/**
 * Unit Test - the `swap` command in an editor, where it differs from a workflow
 * as it is saved
 */

import { describe, expect, it } from 'vitest';
import { apply } from '$lib/engine/core/index.js';
import type { Command } from '$lib/commands/types.js';
import { defaultMessages } from '$lib/messages/index.js';
import type { NodeMetadata, Workflow } from '$lib/types/index.js';
import { approvalText } from '$lib/webmcp/approvalLines.js';
import { openBaseline } from './baselineRunner.js';
import { NODE_TYPES, workflow } from './engineFixtures.js';

/** text.1 to be swapped, with the interface still naming a writer.1 that is gone. */
function leftover(): Workflow {
  const before = workflow();
  before.interface!.outputs![0].bindings = [{ nodeId: 'writer.1', portId: 'answer' }];
  return before;
}

describe('the swap command in an editor', () => {
  it('deletes the step the approval text named', () => {
    const commands: Command[] = [
      { type: 'swap_node', nodeId: 'text.1', newTypeId: 'writer' },
      { type: 'add_node', nodeTypeId: 'writer' },
      { type: 'delete_node', nodeId: 'writer.2' }
    ];
    const { lines } = approvalText(commands, {
      workflow: leftover(),
      nodeTypes: NODE_TYPES,
      messages: defaultMessages
    });
    // The added one: the swapped step is still "Text" to the person.
    expect(lines[2]).toContain('Writer');

    const store = openBaseline({ workflow: leftover(), nodeTypes: NODE_TYPES });
    for (const line of ['swap text.1 with writer', 'add writer', 'delete writer.2']) {
      expect(store.run(line)).toEqual({ ok: true });
    }
    expect(store.snapshot().nodes.map((node) => node.id)).toEqual([
      'reader.1',
      'writer.1',
      'sink.1'
    ]);
  });

  it('gives a node of an unknown type its whole new type, so it can be wired', () => {
    const before = workflow();
    before.nodes[1].data.metadata = { node_type_id: 'gone' } as NodeMetadata;
    const store = openBaseline({ workflow: before, nodeTypes: NODE_TYPES });

    expect(store.run('swap text.1 with writer')).toEqual({ ok: true });
    expect(store.run('connect reader.1:title to writer.1:prompt')).toEqual({ ok: true });
  });
});

it('a swap copes with an interface side that is null', () => {
  const before = workflow();
  before.interface = { inputs: null, outputs: [] } as never;
  expect(
    apply(before, { type: 'swap', id: 'text.1', nodeType: 'writer' }, { nodeTypes: NODE_TYPES }).ok
  ).toBe(true);
});
