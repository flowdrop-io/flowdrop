import { describe, expect, it } from 'vitest';
import { WorkflowAdapter } from '$lib/adapters/WorkflowAdapter.js';
import { edgeBus, readBuses } from '$lib/utils/bus/read.js';
import { reconcileBuses } from '$lib/utils/bus/reconcile.js';
import { reconcileSwimlanes } from '$lib/utils/swimlanes/reconcile.js';
import type { Workflow } from '$lib/types/index.js';
import { edge, node, workflow } from '../utils/bus/fixtures.js';

// Ids out of order, so that a new id is another node's old one.
function drawn(): Workflow {
  const result = workflow(
    [
      node('read.2', { outputs: ['title'] }),
      node('read.1', { outputs: ['title'] }),
      node('merge.9', {
        dynamic: true,
        config: { dynamicInputs: [{ name: 'title', label: 'title', dataType: 'string' }] }
      })
    ],
    [edge('read.2', 'title', 'merge.9', 'title'), edge('read.1', 'title', 'merge.9', 'title')],
    {
      bus: {
        label: 'B',
        later: true,
        path: [
          [0, 0],
          [0, 100]
        ],
        lines: {
          a: { from: 'read.2-output-title', to: ['merge.9-input-title'], colour: 'red' },
          b: { from: 'read.1-output-title' }
        },
        plugs: [{ node: 'merge.9', inputs: { b: 'merge.9-input-title' } }],
        pins: [
          { for: 'read.2-output-title', at: [0, 10] },
          { for: 'merge.9', at: [0, 20] }
        ]
      }
    }
  );
  // New ids are numbered per node type.
  for (const entry of result.nodes) entry.data.metadata.node_type_id = entry.id.split('.')[0];
  result.metadata.swimlanes = {
    set: {
      label: 'S',
      at: [0, 0],
      length: 500,
      lanes: [{ id: 'l', label: 'L', size: 200, nodes: ['read.2', 'merge.9', 'gone.1'] }]
    }
  };
  return result;
}

describe('WorkflowAdapter.cloneWorkflow: the drawing', () => {
  const adapter = new WorkflowAdapter();
  const clone = () => adapter.cloneWorkflow(adapter.fromSvelteFlow(drawn()));

  it('maps buses to the new node ids, keeping what it does not know', () => {
    expect(clone().metadata!.buses!.bus).toEqual({
      label: 'B',
      later: true,
      path: [
        [0, 0],
        [0, 100]
      ],
      lines: {
        a: { from: 'read.1-output-title', to: ['merge.1-input-title'], colour: 'red' },
        b: { from: 'read.2-output-title' }
      },
      plugs: [{ node: 'merge.1', inputs: { b: 'merge.1-input-title' } }],
      pins: [
        { for: 'read.1-output-title', at: [0, 10] },
        { for: 'merge.1', at: [0, 20] }
      ]
    });
  });

  it('leaves out a line of no node, which could name one of the new nodes', () => {
    const source = adapter.fromSvelteFlow(drawn());
    const { lines } = source.metadata!.buses!.bus;
    // The clone names its merge node this.
    lines.stale = { from: 'merge.1-output-title' };
    const copy = adapter.cloneWorkflow(source);
    expect(Object.keys(copy.metadata!.buses!.bus.lines)).toEqual(['a', 'b']);
  });

  it('maps lane membership and drops ids of no node', () => {
    expect(clone().metadata!.swimlanes!.set.lanes[0].nodes).toEqual(['read.1', 'merge.1']);
  });

  it('leaves a drawing that matches the cloned wires', () => {
    const copy = adapter.toSvelteFlow(clone());
    const buses = readBuses(copy);
    expect(copy.edges.map((wire) => edgeBus(wire, buses)?.line)).toEqual(['a', 'b']);
    expect(reconcileSwimlanes(copy)).toBe(copy);
    expect(reconcileBuses(copy, null).metadata.buses).toEqual(copy.metadata.buses);
  });
});
