/**
 * Unit Test - drawn buses in the WorkflowStore
 *
 * Every case asserts the edges and `metadata.buses` together: the two must
 * never drift, whichever way the workflow is changed.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFlowDropInstance,
  type FlowDropInstance
} from '$lib/stores/instanceContainer.svelte.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { executeCommand } from '$lib/commands/executor.js';
import {
  buildSwapPreviewFromState,
  computeInteractiveState,
  computeSwapPreview,
  executeSwap
} from '$lib/utils/nodeSwap.js';
import type { Workflow } from '$lib/types/index.js';
import { edgeBus, readBuses } from '$lib/utils/bus/read.js';
import { edge, node, sketch, withBus, workflow } from '../utils/bus/fixtures.js';

/** Edges as `source handle > target handle [bus.line]`, and the stored buses. */
function drawn(source: Workflow) {
  return {
    edges: source.edges.map((e) => {
      const found = edgeBus(e, readBuses(source));
      const on = found ? ` [${found.bus}.${found.line}]` : '';
      return `${e.sourceHandle}>${e.targetHandle}${on}`;
    }),
    buses: JSON.parse(JSON.stringify(source.metadata.buses ?? null))
  };
}

const TITLE = 'read.1-output-title';
const BODY = 'read.1-output-body';
const AUTHOR = 'user.1-output-author';
const PATH = [
  [290, 30],
  [290, 450],
  [880, 450]
];
const LINES = { title: { from: TITLE }, body: { from: BODY }, author: { from: AUTHOR } };
const BUS = { label: 'Article fields', path: PATH, lines: LINES };
/** The bus with title taken by email. */
const TAPPED = { ...BUS, lines: { ...LINES, title: { from: TITLE, to: ['email.1-input-to'] } } };
const merge = (...lines: string[]) => ({
  node: 'merge.1',
  inputs: Object.fromEntries(lines.map((line) => [line, `merge.1-input-${line}`]))
});

/** The sketch with title taken by email and the bus plugged into the merge node. */
function wired(): Workflow {
  const fd = createFlowDropInstance({ id: 'wired' });
  fd.workflow.initialize(withBus());
  fd.workflow.takeBusLine({ busId: 'bus', line: 'title', nodeId: 'email.1', portId: 'to' });
  fd.workflow.plugBus({ busId: 'bus', nodeId: 'merge.1' });
  return JSON.parse(JSON.stringify(fd.workflow.current)) as Workflow;
}

const TAP = `${TITLE}>email.1-input-to [bus.title]`;
const CABLE = [
  `${TITLE}>merge.1-input-title [bus.title]`,
  `${BODY}>merge.1-input-body [bus.body]`,
  `${AUTHOR}>merge.1-input-author [bus.author]`
];

describe('WorkflowStore: drawn buses', () => {
  let fd: FlowDropInstance;
  let onChange: ReturnType<typeof vi.fn>;
  let onDirty: ReturnType<typeof vi.fn>;

  const store = () => fd.workflow;
  const now = () => drawn(store().current!);
  const entries = () => fd.history.getState().historyLength;

  function load(source: Workflow): void {
    store().initialize(source);
    onChange = vi.fn();
    onDirty = vi.fn();
    store().setOnWorkflowChange(onChange);
    store().setOnDirtyStateChange(onDirty);
  }

  beforeEach(() => {
    fd = createFlowDropInstance({ id: `bus-${Math.random().toString(36).slice(2)}` });
  });

  describe('each bus action is one step', () => {
    type Case = [name: string, start: () => Workflow, act: () => unknown, changeType: string];
    const actions = store;
    const cases: Case[] = [
      [
        'addBus',
        sketch,
        () =>
          actions().addBus({
            label: 'B',
            path: [
              [0, 0],
              [0, 100]
            ]
          }),
        'metadata'
      ],
      [
        'reshapeBus',
        withBus,
        () => actions().reshapeBus({ busId: 'bus', pins: [{ for: TITLE, at: [290, 120] }] }),
        'metadata'
      ],
      [
        'renameBus',
        withBus,
        () => actions().renameBus({ busId: 'bus', label: 'Fields' }),
        'metadata'
      ],
      ['removeBus', wired, () => actions().removeBus({ busId: 'bus' }), 'metadata'],
      [
        'addBusLine',
        withBus,
        () => actions().addBusLine({ busId: 'bus', nodeId: 'sum.1', portId: 'summary' }),
        'metadata'
      ],
      [
        'takeBusLine',
        withBus,
        () =>
          actions().takeBusLine({ busId: 'bus', line: 'title', nodeId: 'email.1', portId: 'to' }),
        'edge_add'
      ],
      [
        'removeBusLine',
        wired,
        () => actions().removeBusLine({ busId: 'bus', line: 'title' }),
        'metadata'
      ],
      [
        'plugBus',
        withBus,
        () => actions().plugBus({ busId: 'bus', nodeId: 'merge.1' }),
        'edge_add'
      ],
      [
        'unplugBus',
        wired,
        () => actions().unplugBus({ busId: 'bus', nodeId: 'merge.1' }),
        'metadata'
      ],
      [
        'leaveOutBusLines',
        wired,
        () => actions().leaveOutBusLines({ busId: 'bus', nodeId: 'merge.1', lines: ['title'] }),
        'edge_remove'
      ]
    ];

    it.each(cases)(
      '%s: one entry, one version, one notification, undo and redo',
      (_name, start, act, changeType) => {
        load(start());
        const before = now();

        expect(act()).toBeTruthy();
        const after = now();

        expect(after).not.toEqual(before);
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

    it.each(cases)('%s: refused while locked', (_name, start, act) => {
      load(start());
      const before = store().current;
      store().setLocked(true);

      expect(act()).toBeFalsy();

      expect(store().current).toBe(before);
      expect(entries()).toBe(1);
      expect(store().editVersion).toBe(0);
      expect(onChange).not.toHaveBeenCalled();
      expect(onDirty).not.toHaveBeenCalled();
    });

    it('reports a line nobody takes as a change of the drawing, not of the edges', () => {
      load(withBus());
      expect(store().removeBusLine({ busId: 'bus', line: 'title' })).toBe(true);
      expect(onChange.mock.calls[0][1]).toBe('metadata');
    });

    it('is offered on the store only, not on its actions', () => {
      expect(Object.keys(store().actions).filter((name) => /bus/i.test(name))).toEqual([]);
    });

    it('records nothing when there is nothing to do', () => {
      load(withBus());
      expect(store().renameBus({ busId: 'bus', label: 'Article fields' })).toBe(false);
      expect(
        store().takeBusLine({ busId: 'bus', line: 'nope', nodeId: 'email.1', portId: 'to' })
      ).toBe(false);
      expect(store().addBus({ label: 'B', path: [[0, 0]] })).toBeNull();
      expect(entries()).toBe(1);
      expect(store().editVersion).toBe(0);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('gives a new bus a free id', () => {
      load(withBus());
      const id = store().addBus({
        label: 'Second',
        path: [
          [0, 0],
          [100, 0]
        ]
      });
      expect(id).not.toBe('bus');
      expect(Object.keys(store().current!.metadata.buses!)).toEqual(['bus', id]);
    });

    it('closes an open config edit first, as its own step', () => {
      load(withBus());
      store().updateNodeConfig('sum.1', { data: { ...store().nodes[4].data, config: { a: 1 } } });
      store().renameBus({ busId: 'bus', label: 'Fields' });
      expect(entries()).toBe(3);
      fd.historyBindings.undo();
      expect(store().nodes[4].data.config).toEqual({ a: 1 });
      expect(now().buses.bus.label).toBe('Article fields');
    });
  });

  describe('the drawing follows the graph', () => {
    it('starts from what the fixtures expect', () => {
      expect(drawn(wired())).toEqual({
        edges: [TAP, ...CABLE],
        buses: { bus: { ...TAPPED, plugs: [merge('title', 'body', 'author')] } }
      });
    });

    it('delete node: its lines go; undo brings edges and lines back', () => {
      load(wired());
      const before = now();

      store().removeNode('read.1');

      expect(now()).toEqual({
        edges: [CABLE[2]],
        buses: {
          bus: {
            label: 'Article fields',
            path: PATH,
            lines: { author: { from: AUTHOR } },
            plugs: [merge('author')]
          }
        }
      });
      expect(entries()).toBe(2);
      fd.historyBindings.undo();
      expect(now()).toEqual(before);
    });

    it('delete the plugged node: the plug goes', () => {
      load(wired());
      store().removeNode('merge.1');
      expect(now()).toEqual({ edges: [TAP], buses: { bus: TAPPED } });
    });

    it('the canvas way (updateWorkflow, then pushHistory of the current) pushes the reconciled document', () => {
      load(wired());
      const current = store().current!;
      store().updateWorkflow({ ...current, edges: current.edges.slice(0, 1) });
      store().pushHistory('Delete connections', store().current!);
      const after = { edges: [TAP], buses: { bus: TAPPED } };
      expect(now()).toEqual(after);

      fd.historyBindings.undo();
      fd.historyBindings.redo();
      expect(now()).toEqual(after);
    });

    const paths: [string, (current: Workflow) => void][] = [
      ['updateNodes', (w) => store().updateNodes(w.nodes.filter((n) => n.id !== 'user.1'))],
      [
        'batchUpdate',
        (w) => store().batchUpdate({ nodes: w.nodes.filter((n) => n.id !== 'user.1') })
      ],
      [
        'updateNode',
        (w) =>
          store().updateNode('user.1', {
            data: { ...w.nodes[1].data, metadata: { ...w.nodes[1].data.metadata, outputs: [] } }
          })
      ]
    ];

    it.each(paths)('%s drops a line whose source is gone', (_name, act) => {
      load(withBus());
      act(store().current!);
      expect(now()).toEqual({
        edges: [],
        buses: {
          bus: {
            label: 'Article fields',
            path: PATH,
            lines: { title: { from: TITLE }, body: { from: BODY } }
          }
        }
      });
    });

    it.each<[string, () => void]>([
      [
        'removeEdge',
        () =>
          store()
            .edges.slice(1)
            .forEach((e) => store().removeEdge(e.id))
      ],
      ['updateEdges', () => store().updateEdges(store().edges.slice(0, 1))]
    ])('%s: the plug goes with its last edge', (_name, act) => {
      load(wired());
      act();
      expect(now()).toEqual({ edges: [TAP], buses: { bus: TAPPED } });
    });

    it('a wire disconnected and connected again is a plain one', () => {
      load(wired());
      const [tap, ...rest] = store().edges;
      store().updateEdges(rest);
      store().updateEdges([...rest, tap]);
      expect(now().edges.at(-1)).toBe(`${TITLE}>email.1-input-to`);
      expect(now().buses.bus.lines).toEqual(LINES);
    });

    it('a wire that only joins the bus is a change of the drawing', () => {
      load({ ...withBus(), edges: [edge('read.1', 'title', 'email.1', 'to')] });
      const { edges } = store().current!;
      expect(
        store().takeBusLine({ busId: 'bus', line: 'title', nodeId: 'email.1', portId: 'to' })
      ).toBe(true);
      expect(now()).toEqual({ edges: [TAP], buses: { bus: TAPPED } });
      expect(store().current!.edges).toBe(edges);
      expect(onChange).toHaveBeenLastCalledWith(expect.anything(), 'metadata');
    });

    it('updateMetadata cannot bring in a line without a source', () => {
      load(sketch());
      store().updateMetadata({
        buses: {
          bus: {
            label: 'B',
            path: [
              [0, 0],
              [0, 100]
            ],
            lines: { gone: { from: 'nobody-output-x', to: ['email.1-input-to'] } }
          }
        }
      });
      expect(now()).toEqual({
        edges: [],
        buses: {
          bus: {
            label: 'B',
            path: [
              [0, 0],
              [0, 100]
            ]
          }
        }
      });
    });

    it('a live config edit reconciles only once it is finished', () => {
      load(withBus());
      const user = store().nodes[1];
      const renamed = {
        data: { ...user.data, metadata: { ...user.data.metadata, outputs: [] } }
      };

      store().updateNodeConfig('user.1', renamed, { fieldKey: 'f' });
      expect(now()).toEqual({ edges: [], buses: { bus: BUS } });

      store().finalizeNodeConfig();
      const after = {
        edges: [],
        buses: { bus: { ...BUS, lines: { title: { from: TITLE }, body: { from: BODY } } } }
      };
      expect(now()).toEqual(after);
      expect(entries()).toBe(2);
      expect(onChange).toHaveBeenCalledTimes(1);

      fd.historyBindings.undo();
      expect(now()).toEqual({ edges: [], buses: { bus: BUS } });
      fd.historyBindings.redo();
      expect(now()).toEqual(after);
    });

    it('duplicate: the copy is on no bus', () => {
      load(wired());
      const before = now();
      const context = createStoreCommandContext([], undefined, fd)!;

      expect(executeCommand({ type: 'duplicate_node', nodeId: 'merge.1' }, context).ok).toBe(true);

      expect(store().nodes).toHaveLength(6);
      expect(now()).toEqual(before);
    });

    it('swap: lines, plugs and pins follow the swapped nodes with their edges', () => {
      load(wired());
      store().reshapeBus({
        busId: 'bus',
        pins: [
          { for: TITLE, at: [290, 120] },
          { for: 'email.1-input-to', at: [880, 450] }
        ]
      });
      const before = now();
      const { nodes, edges } = store().current!;
      const reader = nodes[0];
      const preview = computeSwapPreview(
        reader,
        { ...reader.data.metadata, node_type_id: 'reader2' },
        edges,
        nodes
      );
      const swapped = executeSwap(
        reader,
        { ...reader.data.metadata, node_type_id: 'reader2' },
        preview,
        nodes,
        edges
      );

      store().swapNode({
        nodes: swapped.updatedNodes,
        edges: swapped.updatedEdges,
        oldNodeId: reader.id,
        newNodeId: preview.newNodeId,
        portMappings: preview.portMappings
      });

      const moved = (value: string) => value.replaceAll('read.1-', `${preview.newNodeId}-`);
      expect(now()).toEqual({
        edges: before.edges.map(moved),
        buses: JSON.parse(moved(JSON.stringify(before.buses)))
      });
      expect(entries()).toBe(3);
      fd.historyBindings.undo();
      expect(now()).toEqual(before);
    });

    it('swap from the canvas: a line nobody takes follows too', () => {
      load(wired());
      const { nodes, edges } = store().current!;
      const reader = nodes[0];
      const type = { ...reader.data.metadata, node_type_id: 'reader2' };
      // Only title is taken, so body has no edge to be mapped by.
      const without = edges.filter((e) => e.sourceHandle !== BODY);
      const state = computeInteractiveState(reader, type, without, nodes);
      const preview = buildSwapPreviewFromState(state, without);
      const swapped = executeSwap(reader, type, preview, nodes, without);

      store().swapNode({
        nodes: swapped.updatedNodes,
        edges: swapped.updatedEdges,
        oldNodeId: reader.id,
        newNodeId: preview.newNodeId,
        portMappings: preview.portMappings
      });

      expect(store().current!.metadata.buses!.bus.lines).toEqual({
        title: { from: `${preview.newNodeId}-output-title`, to: ['email.1-input-to'] },
        body: { from: `${preview.newNodeId}-output-body` },
        author: { from: AUTHOR }
      });
    });

    it('import: loading reconciles and leaves the workflow clean', () => {
      const stale = workflow([node('read.1', { outputs: ['title'] })], [], {
        bus: {
          label: 'B',
          path: [
            [0, 0],
            [0, 100]
          ],
          lines: { title: { from: TITLE }, gone: { from: 'nobody-output-x' } },
          plugs: [{ node: 'nobody', inputs: { title: 'nobody-input-x' } }]
        }
      });
      const after = {
        edges: [],
        buses: {
          bus: {
            label: 'B',
            path: [
              [0, 0],
              [0, 100]
            ],
            lines: { title: { from: TITLE } }
          }
        }
      };

      load(stale);
      expect(now()).toEqual(after);
      expect(store().isDirty).toBe(false);

      store().renameBus({ busId: 'bus', label: 'C' });
      fd.historyBindings.undo();
      expect(now()).toEqual(after);
      expect(store().isDirty).toBe(false);
    });

    it('a restore from elsewhere is reconciled too', () => {
      load(sketch());
      store().restoreFromHistory(
        workflow([], [], {
          bus: {
            label: 'B',
            path: [
              [0, 0],
              [0, 100]
            ],
            lines: { title: { from: TITLE } }
          }
        })
      );
      expect(now()).toEqual({
        edges: [],
        buses: {
          bus: {
            label: 'B',
            path: [
              [0, 0],
              [0, 100]
            ]
          }
        }
      });
    });

    it('keeps the nodes and edges it was given when it reconciles', () => {
      const source = workflow([], [edge('a', 'x', 'b', 'y')], {
        bus: {
          label: 'B',
          path: [
            [0, 0],
            [0, 100]
          ],
          plugs: [{ node: 'a', inputs: { x: 'a-input-x' } }]
        }
      });
      load(source);
      expect(store().current!.edges).toHaveLength(1);
      expect(now().buses.bus.plugs).toBeUndefined();
    });
  });

  it('puts wires on a bus and takes them off, one step each', () => {
    const plain = [
      edge('read.1', 'title', 'email.1', 'to'),
      edge('user.1', 'author', 'email.1', 'subject')
    ];
    load({ ...withBus(), edges: plain });
    const ids = plain.map((e) => e.id);
    const before = entries();
    const start = now();

    expect(store().putWiresOnBus({ busId: 'bus', edgeIds: ids })).toBe(true);
    expect(entries()).toBe(before + 1);
    expect(onChange).toHaveBeenCalledTimes(1);
    const on = now();
    expect(on.edges).toEqual([TAP, `${AUTHOR}>email.1-input-subject [bus.author]`]);

    expect(store().takeWiresOffBus({ edgeIds: ids })).toBe(true);
    expect(entries()).toBe(before + 2);
    expect(now()).toEqual(start);
    expect(store().takeWiresOffBus({ edgeIds: ids })).toBe(false);

    fd.historyBindings.undo();
    expect(now()).toEqual(on);
    fd.historyBindings.undo();
    expect(now()).toEqual(start);
    fd.historyBindings.redo();
    expect(now()).toEqual(on);
  });

  it('refuses both when locked', () => {
    load({ ...withBus(), edges: [edge('read.1', 'title', 'email.1', 'to')] });
    const ids = store().current!.edges.map((e) => e.id);
    store().setLocked(true);
    expect(store().putWiresOnBus({ busId: 'bus', edgeIds: ids })).toBe(false);
    expect(store().takeWiresOffBus({ edgeIds: ids })).toBe(false);
  });
});

describe('WorkflowStore: loading buses', () => {
  it('keeps the lines of nodes that arrive with empty port lists', () => {
    const fd = createFlowDropInstance();
    const source = withBus();
    fd.workflow.initialize({
      ...source,
      nodes: source.nodes.map((n) => ({
        ...n,
        data: { ...n.data, metadata: { ...n.data.metadata, outputs: [] } }
      }))
    });
    expect(Object.keys(fd.workflow.current!.metadata.buses!.bus.lines!)).toEqual([
      'title',
      'body',
      'author'
    ]);
  });
});
