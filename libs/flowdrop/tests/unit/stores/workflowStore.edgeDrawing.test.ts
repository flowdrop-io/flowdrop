/**
 * Unit Test - how a wire is drawn is no part of the workflow
 *
 * `style`, `class` and `markerEnd` are worked out by the canvas; the store never
 * holds them and a save never carries them.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  createFlowDropInstance,
  type FlowDropInstance
} from '$lib/stores/instanceContainer.svelte.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { executeCommand } from '$lib/commands/executor.js';
import { parseCommand } from '$lib/commands/parser.js';
import { updateEdgeStyles } from '$lib/utils/edgeStyling.js';
import { withoutEdgeDrawing, withoutWorkflowEdgeDrawing } from '$lib/utils/edgeDrawing.js';
import { keepUnchangedEdges } from '$lib/utils/unchangedNodes.js';
import { buildSaveBody } from '$lib/utils/workflowDraft.js';
import type { Workflow, WorkflowEdge } from '$lib/types/index.js';
import { createTestNode, createTestNodeMetadata, createTestWorkflow } from '../../utils/index.js';
import { withBus } from '../utils/bus/fixtures.js';

const meta = createTestNodeMetadata({ node_type_id: 'test_node' });

const nodes = () => [
  createTestNode({ id: 'a', data: { label: 'A', config: {}, metadata: meta } }),
  createTestNode({ id: 'b', data: { label: 'B', config: {}, metadata: meta } })
];

/** A wire as an earlier editor saved it, with members that are not about drawing. */
const oldWire = (): WorkflowEdge =>
  ({
    id: 'w1',
    source: 'a',
    target: 'b',
    sourceHandle: 'a-output-output',
    targetHandle: 'b-input-input',
    style: 'stroke: var(--fd-edge-data);',
    class: 'flowdrop--edge--data',
    markerEnd: { type: 'arrowclosed', color: 'var(--fd-edge-data)' },
    animated: true,
    label: 'kept',
    type: 'default',
    hidden: false,
    selected: false,
    unknown: { kept: true },
    data: { metadata: { edgeType: 'data' }, targetNodeType: 'default' }
  }) as WorkflowEdge;

const DRAWING = ['style', 'class', 'markerEnd'];

function expectNoDrawing(edges: WorkflowEdge[]): void {
  expect(edges.length).toBeGreaterThan(0);
  for (const edge of edges) {
    for (const key of DRAWING) expect(edge).not.toHaveProperty(key);
  }
}

describe('wire drawing stays out of the workflow', () => {
  let fd: FlowDropInstance;
  const current = () => fd.workflow.current as Workflow;

  beforeEach(() => {
    fd = createFlowDropInstance({ id: `drawing-${Math.random().toString(36).slice(2)}` });
  });

  it('connect writes what the wire carries and nothing about its drawing', () => {
    fd.workflow.initialize(createTestWorkflow({ nodes: nodes() }));
    const context = createStoreCommandContext([meta], undefined, fd)!;
    const parsed = parseCommand('connect a:output to b:input');
    if (!parsed.ok) throw new Error(parsed.error);

    expect(executeCommand(parsed.command, context).ok).toBe(true);

    expectNoDrawing(current().edges);
    expect(current().edges[0].data).toEqual({
      metadata: { edgeType: 'data', sourcePortDataType: 'string' },
      targetNodeType: 'default',
      targetCategory: 'processing'
    });
  });

  it('taking and plugging a bus adds wires without drawing fields', () => {
    fd.workflow.initialize(withBus());
    fd.workflow.takeBusLine({ busId: 'bus', line: 'title', nodeId: 'email.1', portId: 'to' });
    fd.workflow.plugBus({ busId: 'bus', nodeId: 'merge.1' });

    expectNoDrawing(current().edges);
    for (const edge of current().edges) {
      expect(edge.data?.metadata?.edgeType).toBe('data');
      expect(edge.data?.targetNodeType).toBeDefined();
    }
  });

  it('loads an old workflow clean, without the fields, with everything else', () => {
    const { style: _style, class: _class, markerEnd: _marker, ...kept } = oldWire();

    fd.workflow.initialize(createTestWorkflow({ nodes: nodes(), edges: [oldWire()] }));

    expect(fd.workflow.isDirty).toBe(false);
    expect(current().edges).toEqual([kept]);
  });

  it('stays clean and free of the fields through an edit, undo and redo', () => {
    fd.workflow.initialize(createTestWorkflow({ nodes: nodes(), edges: [oldWire()] }));
    const context = createStoreCommandContext([meta], undefined, fd)!;

    fd.workflow.updateName('Renamed');
    fd.workflow.pushHistory('Rename');
    expect(context.dispatch.undo()).toBe(true);
    expect(fd.workflow.isDirty).toBe(false);
    expectNoDrawing(current().edges);
    expect(context.dispatch.redo()).toBe(true);
    expect(current().name).toBe('Renamed');
    expectNoDrawing(current().edges);
  });

  it('drops the fields of an edge a host adds', () => {
    fd.workflow.initialize(createTestWorkflow({ nodes: nodes() }));

    fd.workflow.addEdge(oldWire());

    expectNoDrawing(current().edges);
  });

  it("syncs the canvas's styled wires without rewriting the store's", () => {
    fd.workflow.initialize(createTestWorkflow({ nodes: nodes() }));
    const context = createStoreCommandContext([meta], undefined, fd)!;
    const parsed = parseCommand('connect a:output to b:input');
    if (!parsed.ok) throw new Error(parsed.error);
    executeCommand(parsed.command, context);
    const stored = current().edges;
    const canvas = updateEdgeStyles(stored, current().nodes);
    expect(canvas[0].class).toBe('flowdrop--edge--data');

    // As `syncFlowToStore` does it: the same array comes back, so nothing changed.
    expect(keepUnchangedEdges(withoutEdgeDrawing(canvas), stored)).toBe(stored);
    // And a write that did not strip them is cleaned by the store.
    fd.workflow.updateWorkflow({ ...current(), edges: canvas });
    expectNoDrawing(current().edges);
    expect(current().edges).toEqual(stored);
  });

  it('returns the same objects when there is nothing to drop', () => {
    const plain: WorkflowEdge = { id: 'w2', source: 'a', target: 'b' };
    const clean = createTestWorkflow({ nodes: nodes(), edges: [plain] });
    expect(withoutWorkflowEdgeDrawing(clean)).toBe(clean);

    const mixed = [plain, oldWire()];
    const stripped = withoutEdgeDrawing(mixed);
    expect(stripped).not.toBe(mixed);
    expect(stripped[0]).toBe(plain);
    expectNoDrawing(stripped);
  });

  it('saves none of them', () => {
    fd.workflow.initialize(createTestWorkflow({ nodes: nodes(), edges: [oldWire()] }));

    const body = buildSaveBody(current(), current().id);

    expectNoDrawing(body.edges);
    expect(JSON.stringify(body)).not.toContain('markerEnd');
  });
});
