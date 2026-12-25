import { expect } from 'vitest';
import type { SizeOf } from '$lib/utils/swimlanes/draft.js';
import type { Workflow, WorkflowEdge, WorkflowNode, WorkflowSwimlanes } from '$lib/types/index.js';

/** Every card is this large. */
export const sizeOf: SizeOf = () => ({ width: 200, height: 100 });

export function node(id: string, x: number, y: number): WorkflowNode {
  return {
    id,
    type: 'universalNode',
    position: { x, y },
    data: {
      label: id,
      config: {},
      metadata: {
        node_type_id: id,
        name: id,
        description: '',
        category: 'data',
        version: '1.0.0',
        inputs: [],
        outputs: []
      }
    }
  };
}

const EDGES: WorkflowEdge[] = [{ id: 'e', source: 'a1', target: 'b1' }];

export function workflow(nodes: WorkflowNode[], swimlanes?: unknown): Workflow {
  return {
    id: 'w',
    name: 'w',
    nodes,
    edges: EDGES,
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      ...(swimlanes !== undefined && {
        swimlanes: swimlanes as Record<string, WorkflowSwimlanes>
      })
    }
  };
}

export function lane(id: string, size: number, nodes: string[] = []) {
  return { id, label: id.toUpperCase(), size, nodes };
}

export function set(
  lanes: ReturnType<typeof lane>[],
  at: [number, number] = [0, 0],
  length = 600
): WorkflowSwimlanes {
  return { label: 'Chat', at, length, lanes };
}

/**
 * One set from (0, 0) to (600, 440) with the lanes `a` (rows 40 to 240) and `b`
 * (240 to 440), a card in each, and `l1` loose beside it. Both the set and lane
 * `a` carry a member nobody knows.
 */
export function chat(extra: WorkflowNode[] = []): Workflow {
  return workflow([node('a1', 140, 60), node('b1', 140, 260), node('l1', 700, 100), ...extra], {
    s: {
      ...set([{ ...lane('a', 200, ['a1']), mood: 1 } as never, lane('b', 200, ['b1'])]),
      color: 'red'
    }
  });
}

export const at = (document: Workflow, id: string) => {
  const found = document.nodes.find((candidate) => candidate.id === id);
  return found && [found.position.x, found.position.y];
};

export const stored = (document: Workflow, setId = 's') => document.metadata?.swimlanes?.[setId];

export const lists = (document: Workflow, setId = 's') =>
  stored(document, setId)?.lanes.map((entry) => entry.nodes);

export const sizes = (document: Workflow, setId = 's') =>
  stored(document, setId)?.lanes.map((entry) => entry.size);

/** Edges are the same list and a node is the same object or only somewhere else. */
export function expectSafe(before: Workflow, after: Workflow): void {
  expect(after.edges).toBe(before.edges);
  expect(after.nodes).toHaveLength(before.nodes.length);
  after.nodes.forEach((next, i) => {
    const was = before.nodes[i];
    if (next === was) return;
    expect({ ...next, position: was.position }).toEqual(was);
    expect(next.data).toBe(was.data);
  });
}

/** Run an edit and check what no edit may do. */
export function run<A>(
  edit: (document: Workflow, args: A) => Workflow,
  before: Workflow,
  args: A
): Workflow {
  const after = edit(before, args);
  expectSafe(before, after);
  return after;
}
