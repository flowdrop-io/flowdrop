/**
 * Unit Test - drawn lanes in the WorkflowStore
 *
 * Cases assert the lists, sizes and positions together: undo and redo must
 * bring them back as one, whichever way the workflow was changed.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFlowDropInstance,
  type FlowDropInstance
} from '$lib/stores/instanceContainer.svelte.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { executeCommand } from '$lib/commands/executor.js';
import { WorkflowOperationsHelper } from '$lib/helpers/workflowEditorHelper.js';
import { duplicateNodeData, duplicatePosition } from '$lib/utils/duplicateNode.js';
import {
  buildSwapPreviewFromState,
  computeInteractiveState,
  executeSwap
} from '$lib/utils/nodeSwap.js';
import type { Workflow, WorkflowNode } from '$lib/types/index.js';
import { chat, lane, node, set, sizeOf, workflow } from '../utils/swimlanes/fixtures.js';

/** The lists and sizes of the lanes, and where every node is. */
function drawn(source: Workflow) {
  return {
    swimlanes: JSON.parse(JSON.stringify(source.metadata?.swimlanes ?? null)),
    at: Object.fromEntries(source.nodes.map((n) => [n.id, [n.position.x, n.position.y]]))
  };
}

describe('WorkflowStore: drawn lanes', () => {
  let fd: FlowDropInstance;
  let onChange: ReturnType<typeof vi.fn>;
  let onDirty: ReturnType<typeof vi.fn>;

  const store = () => fd.workflow;
  const now = () => drawn(store().current!);
  const entries = () => fd.history.getState().historyLength;
  const lists = () =>
    store().current!.metadata!.swimlanes?.s.lanes.map((entry) => [...entry.nodes]);
  const sizes = () => store().current!.metadata!.swimlanes?.s.lanes.map((entry) => entry.size);
  const find = (id: string) => store().nodes.find((n) => n.id === id)!;

  function load(source: Workflow): void {
    store().initialize(source);
    onChange = vi.fn();
    onDirty = vi.fn();
    store().setOnWorkflowChange(onChange);
    store().setOnDirtyStateChange(onDirty);
  }

  /** What the canvas does with its nodes: into the store, settle, one history entry. */
  function canvas(nodes: WorkflowNode[], dropped: string[] = []): void {
    const current = store().current!;
    store().updateWorkflow(WorkflowOperationsHelper.updateWorkflow(current, nodes, current.edges));
    if (dropped.length > 0) store().dropCards({ ids: dropped, leadId: dropped[0], sizeOf });
    store().pushHistory('Canvas', store().current!);
  }

  const dragged = (id: string, x: number, y: number) =>
    store().nodes.map((n) => (n.id === id ? { ...n, position: { x, y } } : n));

  beforeEach(() => {
    fd = createFlowDropInstance({ id: `lanes-${Math.random().toString(36).slice(2)}` });
  });

  describe('each lane action is one step', () => {
    type Case = [name: string, act: () => unknown, changeType: string];
    const box = { x: 900, y: 500, width: 300, height: 200 };
    const ids = { setId: 's', sizeOf };
    const cases: Case[] = [
      [
        'addSwimlanes',
        () => store().addSwimlanes({ label: 'New', lane: { label: 'L' }, box, sizeOf }),
        'metadata'
      ],
      ['addLane', () => store().addLane({ ...ids, lane: { label: 'L' }, index: 0 }), 'node_move'],
      ['removeLane', () => store().removeLane({ setId: 's', laneId: 'b' }), 'metadata'],
      ['removeSwimlanes', () => store().removeSwimlanes({ setId: 's' }), 'metadata'],
      ['renameSwimlanes', () => store().renameSwimlanes({ setId: 's', label: 'N' }), 'metadata'],
      ['renameLane', () => store().renameLane({ setId: 's', laneId: 'a', label: 'N' }), 'metadata'],
      ['reorderLane', () => store().reorderLane({ ...ids, laneId: 'b', index: 0 }), 'node_move'],
      ['moveSwimlanes', () => store().moveSwimlanes({ ...ids, by: { x: 0, y: 100 } }), 'node_move'],
      ['resizeLane', () => store().resizeLane({ ...ids, laneId: 'a', size: 300 }), 'node_move'],
      ['resizeSwimlanes', () => store().resizeSwimlanes({ ...ids, length: 500 }), 'metadata'],
      ['putInLane', () => store().putInLane({ ...ids, laneId: 'b', nodeIds: ['a1'] }), 'node_move'],
      ['takeOutOfLanes', () => store().takeOutOfLanes({ nodeIds: ['a1'], sizeOf }), 'node_move']
    ];

    it.each(cases)(
      '%s: one entry, one version, one notification, undo and redo',
      (_name, act, changeType) => {
        load(chat());
        const before = now();
        const { edges } = store().current!;

        expect(act()).toBeTruthy();
        const after = now();

        expect(after).not.toEqual(before);
        expect(store().current!.edges).toBe(edges);
        expect(entries()).toBe(2);
        expect(store().editVersion).toBe(1);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange.mock.calls[0][1]).toBe(changeType);
        expect(onDirty.mock.calls).toEqual([[true]]);

        fd.historyBindings.undo();
        expect(now()).toEqual(before);
        expect(store().isDirty).toBe(false);
        fd.historyBindings.redo();
        expect(now()).toEqual(after);
      }
    );

    it.each(cases)('%s: refused while locked', (_name, act) => {
      load(chat());
      const before = store().current;
      store().setLocked(true);

      expect(act()).toBeFalsy();

      expect(store().current).toBe(before);
      expect(entries()).toBe(1);
      expect(store().editVersion).toBe(0);
      expect(onChange).not.toHaveBeenCalled();
      expect(onDirty).not.toHaveBeenCalled();
    });

    it('gives new sets and lanes free ids', () => {
      load(chat());
      const first = store().addSwimlanes({ label: 'One', lane: { label: 'L' }, box, sizeOf });
      const second = store().addSwimlanes({
        label: 'Two',
        lane: { label: 'L' },
        box: { ...box, x: 1500 },
        sizeOf
      });
      expect([first, second]).toEqual(['lanes', 'lanes_2']);
      expect(store().addLane({ setId: first!, lane: { label: 'M' }, sizeOf })).toBe('lane_2');
    });

    it('records nothing when there is nothing to do', () => {
      load(chat());
      expect(
        store().addSwimlanes({
          label: 'x',
          lane: { label: 'L' },
          box: { ...box, x: 0, y: 0 },
          sizeOf
        })
      ).toBeNull();
      expect(store().addLane({ setId: 'no', lane: { label: 'L' }, sizeOf })).toBeNull();
      expect(store().renameSwimlanes({ setId: 's', label: 'Chat' })).toBe(false);
      expect(entries()).toBe(1);
      expect(store().editVersion).toBe(0);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('closes an open config edit first, as its own step', () => {
      load(chat());
      store().updateNodeConfig('a1', { data: { ...find('a1').data, config: { a: 1 } } });
      store().renameSwimlanes({ setId: 's', label: 'N' });
      expect(entries()).toBe(3);
      fd.historyBindings.undo();
      expect(find('a1').data.config).toEqual({ a: 1 });
      expect(store().current!.metadata!.swimlanes!.s.label).toBe('Chat');
    });
  });

  it('takes the bus in a set along, and one undo puts it all back', () => {
    const source = chat();
    const buses = {
      one: {
        label: 'Bus',
        path: [
          [380, 100],
          [500, 100]
        ]
      }
    };
    load({ ...source, metadata: { ...source.metadata!, buses: buses as never } });
    const before = now();

    store().moveSwimlanes({ setId: 's', sizeOf, by: { x: 0, y: 100 } });

    expect(store().current!.metadata!.buses!.one.path).toEqual([
      [380, 200],
      [500, 200]
    ]);
    expect(entries()).toBe(2);
    fd.historyBindings.undo();
    expect(now()).toEqual(before);
    expect(store().current!.metadata!.buses).toEqual(buses);
  });

  describe('dropCards', () => {
    it('a drag is one step: move, join, grow and push', () => {
      load(chat());
      const before = now();

      canvas(dragged('a1', 140, 280), ['a1']);
      const after = now();

      expect(lists()).toEqual([[], ['b1', 'a1']]);
      expect(sizes()).toEqual([200, 260]);
      expect(after.at.a1).toEqual([140, 380]);
      expect(entries()).toBe(2);
      fd.historyBindings.undo();
      expect(now()).toEqual(before);
      fd.historyBindings.redo();
      expect(now()).toEqual(after);
    });

    it('records no history of its own, and reports the moved cards', () => {
      load(chat());
      store().updateNodes(dragged('a1', 140, 280));
      onChange.mockClear();

      expect(store().dropCards({ ids: ['a1'], leadId: 'a1', sizeOf })).toBe(true);

      expect(entries()).toBe(1);
      expect(onChange.mock.calls.map((call) => call[1])).toEqual(['node_move']);
    });

    it('does nothing for cards that are where they belong, or when locked', () => {
      load(chat());
      expect(store().dropCards({ ids: ['a1'], leadId: 'a1', sizeOf })).toBe(false);
      expect(store().editVersion).toBe(0);
      store().updateNodes(dragged('a1', 140, 280));
      store().setLocked(true);
      expect(store().dropCards({ ids: ['a1'], leadId: 'a1', sizeOf })).toBe(false);
      expect(lists()).toEqual([['a1'], ['b1']]);
    });

    it('a copy joins the lane it lands on', () => {
      load(chat());
      const before = now();
      const source = find('a1');
      // As the editor duplicates: a new node beside its source, on the canvas first.
      const copy: WorkflowNode = {
        ...node('a2', 0, 0),
        data: { ...node('a2', 0, 0).data, ...duplicateNodeData(source)! },
        position: duplicatePosition(source, 20)
      };

      canvas([...store().nodes, copy], ['a2']);

      expect(lists()).toEqual([['a1', 'a2'], ['b1']]);
      expect(entries()).toBe(2);
      fd.historyBindings.undo();
      expect(now()).toEqual(before);
    });
  });

  describe('the lanes follow the graph', () => {
    const without = () => store().nodes.filter((n) => n.id !== 'a1');
    const routes: [string, () => void][] = [
      ['removeNode', () => store().removeNode('a1')],
      ['updateNodes', () => store().updateNodes(without())],
      ['batchUpdate', () => store().batchUpdate({ nodes: without() })],
      ['the canvas', () => canvas(without())],
      [
        'the delete command',
        () => {
          const context = createStoreCommandContext([], undefined, fd)!;
          expect(executeCommand({ type: 'delete_node', nodeId: 'a1' }, context).ok).toBe(true);
        }
      ]
    ];

    it.each(routes)(
      'delete by %s drops the node from its lane, and undo puts it back',
      (name, act) => {
        load(chat());
        const before = now();

        act();

        expect(lists()).toEqual([[], ['b1']]);
        // updateNodes records no history by itself.
        if (name === 'updateNodes') store().pushHistory('Delete');
        fd.historyBindings.undo();
        expect(now()).toEqual(before);
      }
    );

    it('swap: the new node keeps the place in the lane', () => {
      load(
        workflow([node('a1', 140, 60), node('a2', 380, 60)], {
          s: set([lane('a', 200, ['a1', 'a2'])])
        })
      );
      const before = now();
      const { nodes } = store().current!;
      const type = { ...nodes[0].data.metadata, node_type_id: 'other' };
      const state = computeInteractiveState(nodes[0], type, [], nodes);
      const preview = buildSwapPreviewFromState(state, []);
      const swapped = executeSwap(nodes[0], type, preview, nodes, []);

      store().swapNode({
        nodes: swapped.updatedNodes,
        edges: swapped.updatedEdges,
        oldNodeId: 'a1',
        newNodeId: preview.newNodeId,
        portMappings: preview.portMappings
      });

      expect(lists()).toEqual([[preview.newNodeId, 'a2']]);
      expect(entries()).toBe(2);
      fd.historyBindings.undo();
      expect(now()).toEqual(before);
    });

    it('import: bad lists are healed and the workflow is clean', () => {
      load(
        workflow([node('a1', 140, 60)], {
          s: set([lane('a', 200, ['a1', 'gone', 'a1']), lane('b', 200, ['a1'])])
        })
      );
      expect(lists()).toEqual([['a1'], []]);
      expect(store().isDirty).toBe(false);

      store().renameSwimlanes({ setId: 's', label: 'N' });
      fd.historyBindings.undo();
      expect(lists()).toEqual([['a1'], []]);
      expect(store().isDirty).toBe(false);
    });
  });

  describe('adoptSwimlanes', () => {
    /** `a1` is listed in the lane below the one it lies on. */
    const stale = () =>
      workflow([node('a1', 140, 60)], { s: set([lane('a', 200), lane('b', 200, ['a1'])]) });

    it('takes the positions, stays clean and tells nobody', () => {
      load(stale());
      const { loadGeneration } = store();
      const { nodes, edges } = store().current!;

      expect(store().adoptSwimlanes({ sizeOf })).toBe(true);

      expect(lists()).toEqual([['a1'], []]);
      expect(store().current!.nodes).toEqual(nodes);
      expect(store().current!.edges).toEqual(edges);
      expect(store().isDirty).toBe(false);
      expect(store().editVersion).toBe(0);
      expect(store().loadGeneration).toBe(loadGeneration);
      expect(entries()).toBe(1);
      expect(onChange).not.toHaveBeenCalled();
      expect(onDirty).not.toHaveBeenCalled();
    });

    it('undo back to the start is the adopted workflow, and clean', () => {
      load(stale());
      store().adoptSwimlanes({ sizeOf });
      store().renameSwimlanes({ setId: 's', label: 'N' });
      expect(store().isDirty).toBe(true);

      fd.historyBindings.undo();

      expect(lists()).toEqual([['a1'], []]);
      expect(store().isDirty).toBe(false);
    });

    it('does nothing when the lists are right', () => {
      load(chat());
      const current = store().current;
      expect(store().adoptSwimlanes({ sizeOf })).toBe(false);
      expect(store().current).toBe(current);
    });

    it('is refused once something was edited, and when locked', () => {
      load(stale());
      store().setLocked(true);
      expect(store().adoptSwimlanes({ sizeOf })).toBe(false);
      store().setLocked(false);
      store().updateName('n');
      expect(store().adoptSwimlanes({ sizeOf })).toBe(false);
      expect(lists()).toEqual([[], ['a1']]);
    });
  });
});

describe('WorkflowStore: two nodes that grew', () => {
  it('grows the lane of a step only for a node that was like this in it', () => {
    const fd = createFlowDropInstance({ id: 'grown-in-history' });
    fd.workflow.initialize(
      workflow([node('a', 140, 60), node('b', 500, 60)], {
        s: set([lane('l1', 200, ['a', 'b'])], [0, 0], 900)
      })
    );
    const rename = (id: string) => {
      const { data } = fd.workflow.nodes.find((n) => n.id === id)!;
      fd.workflow.updateNode(id, { data: { ...data, label: 'Longer' } });
    };
    rename('a');
    rename('b');
    const height: Record<string, number> = { a: 300, b: 600 };
    fd.workflow.growSwimlanes({
      nodeIds: ['a', 'b'],
      sizeOf: (id) => ({ width: 200, height: height[id] })
    });
    const size = () => fd.workflow.current!.metadata.swimlanes!.s.lanes[0].size;
    expect(size()).toBeGreaterThanOrEqual(620);
    fd.historyBindings.undo();
    // Only `a` was already as tall as this.
    expect(size()).toBeLessThan(600);
    expect(size()).toBeGreaterThanOrEqual(320);
  });
});

describe('WorkflowStore: what growing lanes reports', () => {
  function grow(second: number) {
    const fd = createFlowDropInstance({ id: `grown-report-${second}` });
    fd.workflow.initialize(
      workflow([node('a', 140, 60), node('b', 140, second)], {
        s: set([lane('l1', 200, ['a']), lane('l2', 200, second > 200 ? ['b'] : [])])
      })
    );
    const onChange = vi.fn();
    fd.workflow.setOnWorkflowChange(onChange);
    expect(
      fd.workflow.growSwimlanes({ nodeIds: ['a'], sizeOf: () => ({ width: 200, height: 300 }) })
    ).toBe(true);
    return onChange.mock.calls.map((call) => call[1]);
  }

  it('is metadata when only a lane grew', () => {
    // `b` is loose, beside the set and above where it would be pushed.
    expect(grow(-500)).toEqual(['metadata']);
  });

  it('is a node move when a card in the lane below moved down', () => {
    expect(grow(260)).toEqual(['node_move']);
  });
});
