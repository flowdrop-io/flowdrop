/**
 * Unit Test - engine core: `apply` on plain and on deep-frozen data
 */

import { describe, expect, it } from 'vitest';
import { apply } from '$lib/engine/core/index.js';
import { deepFreeze, NODE_TYPES, node, nodeType, workflow } from './engineFixtures.js';

const env = { nodeTypes: NODE_TYPES };

function applied(...args: Parameters<typeof apply<ReturnType<typeof workflow>>>) {
  const result = apply(...args);
  if (!result.ok) throw new Error(result.code);
  return result;
}

describe.each([
  ['plain', <T>(value: T) => value],
  ['deep-frozen', deepFreeze]
])('apply on %s data', (_, prepare) => {
  it('deletes a node, its wires and its replies, and keeps the bindings', () => {
    const before = prepare(workflow());
    const { workflow: after, changes } = applied(before, { type: 'delete', id: 'text.1' }, env);

    expect(after.nodes.map((entry) => entry.id)).toEqual(['reader.1', 'sink.1']);
    expect(after.edges).toEqual([]);
    expect(after.playground?.chat).toBeNull();
    expect(after.interface).toEqual(before.interface);
    expect(changes).toEqual([
      { type: 'node_removed', id: 'text.1' },
      { type: 'wire_removed', id: 'e1' },
      { type: 'wire_removed', id: 'e2' }
    ]);
    // The drawing is for `settle`.
    expect(after.metadata).toBe(before.metadata);
    expect(before).toEqual(workflow());
  });

  it('swaps a node with its wires, bindings and replies', () => {
    const before = prepare(workflow());
    const { workflow: after, changes } = applied(
      before,
      { type: 'swap', id: 'text.1', nodeType: 'writer' },
      env
    );

    const swapped = after.nodes[1];
    expect(swapped.id).toBe('writer.1');
    expect(swapped.data.metadata).toBe(NODE_TYPES[2]);
    expect(swapped.data.config).toEqual({ model: 'large' });
    expect(after.edges.map((edge) => [edge.sourceHandle, edge.targetHandle])).toEqual([
      ['reader.1-output-title', 'writer.1-input-prompt'],
      ['writer.1-output-answer', 'sink.1-input-subject']
    ]);
    expect(after.interface?.outputs?.[0].bindings).toEqual([
      { nodeId: 'writer.1', portId: 'answer' }
    ]);
    expect(after.playground?.chat?.replies).toEqual([{ node_id: 'writer.1', port: 'answer' }]);
    expect(changes).toMatchObject([{ type: 'node_swapped', from: 'text.1', to: 'writer.1' }]);
    expect(before).toEqual(workflow());
  });

  it('keeps a stored node stored: a slim node is swapped for a slim one', () => {
    const before = prepare(workflow(true));
    const { workflow: after } = applied(
      before,
      { type: 'swap', id: 'text.1', nodeType: 'writer' },
      env
    );

    expect(after.nodes[1].data.metadata).toEqual({ node_type_id: 'writer', version: '2.0.0' });
    expect(after.edges).toHaveLength(2);
  });

  it('refuses with a code and its parameters', () => {
    const before = prepare(workflow());
    expect(apply(before, { type: 'delete', id: 'text.9' }, env)).toEqual({
      ok: false,
      code: 'NODE_NOT_FOUND',
      params: { node: 'text.9' }
    });
    expect(apply(before, { type: 'swap', id: 'text.1', nodeType: 'nope' }, env)).toEqual({
      ok: false,
      code: 'NODE_TYPE_NOT_FOUND',
      params: { type: 'nope' }
    });
    expect(apply(before, { type: 'swap', id: 'text.1', nodeType: 'locked' }, env)).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      params: { type: 'locked' }
    });
  });
});

describe('the type of a node', () => {
  it('lets a node of a type the user may not add be swapped for the same type', () => {
    const before = workflow();
    before.nodes[1] = node('locked.1', 400);
    before.edges = [];
    expect(apply(before, { type: 'swap', id: 'locked.1', nodeType: 'locked' }, env).ok).toBe(true);
  });

  it('reads the ports of a node of an unlisted type from the node', () => {
    const before = workflow();
    const { workflow: after } = applied(
      before,
      { type: 'swap', id: 'text.1', nodeType: 'writer' },
      { nodeTypes: NODE_TYPES.filter((type) => type.node_type_id !== 'text') }
    );
    expect(after.edges).toHaveLength(2);
  });

  it('reads a full node its own ports when the same type has a newer version', () => {
    const before = workflow();
    const newer = nodeType('text', ['input'], ['answer'], { version: '2.0.0' });
    newer.inputs[0].name = 'prompt';
    const { workflow: after } = applied(
      before,
      { type: 'swap', id: 'text.1', nodeType: 'text' },
      { nodeTypes: [newer] }
    );
    expect(after.edges[0].targetHandle).toBe('text.2-input-input');
  });

  it('reads a full node its own ports for another type too', () => {
    const before = workflow();
    // The listed type has moved on: it no longer has the port the wire is on.
    const moved = nodeType('text', ['input'], ['answer']);
    const { workflow: after } = applied(
      before,
      { type: 'swap', id: 'text.1', nodeType: 'writer' },
      { nodeTypes: [moved, ...NODE_TYPES.filter((type) => type.node_type_id !== 'text')] }
    );
    expect(after.edges).toHaveLength(2);
  });
});
