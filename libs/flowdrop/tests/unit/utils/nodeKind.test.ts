/**
 * What a node is to the person reading: step, note, caption or item.
 */
import { describe, expect, it } from 'vitest';
import { countNodeKinds, nodeKind, nodeKindOf } from '$lib/utils/nodeKind.js';
import { NodeComponentRegistry } from '$lib/registry/nodeComponentRegistry.js';
import { BUILTIN_NODE_COMPONENTS } from '$lib/registry/builtinNodes.js';
import type { NodeMetadata, WorkflowNode } from '$lib/types/index.js';

const type = (over: Partial<NodeMetadata> = {}): NodeMetadata =>
  ({ node_type_id: 't', name: 'T', inputs: [], outputs: [], ...over }) as NodeMetadata;

const node = (metadata: NodeMetadata | undefined, config: Record<string, unknown> = {}) =>
  ({ id: 'n', data: { label: 'N', config, metadata } }) as unknown as WorkflowNode;

describe('nodeKind', () => {
  it.each(['default', 'simple', 'square', 'atom', 'tool', 'gateway', 'terminal', 'idea', 'mine'])(
    'a type drawn as %s is a step',
    (look) => expect(nodeKind(type({ type: look }))).toBe('step')
  );

  it('a type drawn as a note or a caption is one', () => {
    expect(nodeKind(type({ type: 'note' }))).toBe('note');
    expect(nodeKind(type({ type: 'caption' }))).toBe('caption');
  });

  it('`executable: false` makes a site’s own type an item, and leaves a note a note', () => {
    expect(nodeKind(type({ type: 'mine', executable: false }))).toBe('item');
    expect(nodeKind(type({ executable: false }))).toBe('item');
    expect(nodeKind(type({ type: 'note', executable: false }))).toBe('note');
  });

  it('`executable: true` makes a type a step, whatever it looks like', () => {
    expect(nodeKind(type({ type: 'note', executable: true }))).toBe('step');
  });

  it('does not read ports: a type without any can still run', () => {
    expect(nodeKind(type({ type: 'simple', inputs: [], outputs: [] }))).toBe('step');
  });

  it('an unknown type is a step', () => {
    expect(nodeKind(undefined)).toBe('step');
  });
});

describe('nodeKindOf', () => {
  const both = type({ type: 'note', supportedTypes: ['note', 'caption'] });

  it('follows the look chosen for this node', () => {
    expect(nodeKindOf(node(both))).toBe('note');
    expect(nodeKindOf(node(both, { nodeType: 'caption' }))).toBe('caption');
  });

  it('with the registry, a look that does not exist falls back as the canvas does', () => {
    const registry = new NodeComponentRegistry({
      registrations: BUILTIN_NODE_COMPONENTS,
      defaultType: 'workflowNode'
    });
    expect(nodeKindOf(node(both, { nodeType: 'gone' }), { registry })).toBe('note');
    expect(nodeKindOf(node(type({ type: 'simple' })), { registry })).toBe('step');
  });

  it('a node whose type is not known is a step, unless it is configured as a note', () => {
    expect(nodeKindOf(node(undefined))).toBe('step');
    expect(nodeKindOf(node(undefined, { nodeType: 'note' }))).toBe('note');
  });
});

it('can be handed to map', () => {
  const notes = [type({ type: 'note' }), type({ type: 'note' })];
  expect(notes.map(nodeKind as (t: NodeMetadata) => string)).toEqual(['note', 'note']);
  expect(notes.map((t) => node(t)).map(nodeKindOf as (n: WorkflowNode) => string)).toEqual([
    'note',
    'note'
  ]);
});

it('goes by the type as it is listed now', () => {
  const now = type({ executable: false });
  expect(nodeKindOf(node(type({})), { type: now })).toBe('item');
  expect(nodeKind(type({ executable: false }), { type: type({}) })).toBe('item');
});

describe('countNodeKinds', () => {
  it('counts each kind once', () => {
    expect(
      countNodeKinds([
        node(type()),
        node(type({ type: 'gateway' })),
        node(type({ type: 'note' })),
        node(type({ executable: false }))
      ])
    ).toEqual({ step: 2, note: 1, item: 1 });
    expect(countNodeKinds([])).toEqual({});
  });
});
