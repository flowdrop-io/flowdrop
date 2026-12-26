import { describe, it, expect } from 'vitest';
import { compareWorkflows } from '$lib/utils/workflowCompare.js';
import type { Workflow } from '$lib/types/index.js';

function wf(over: Partial<Workflow> = {}): Workflow {
  return {
    id: 'w',
    name: 'Flow',
    nodes: [
      {
        id: 'a',
        type: 't',
        position: { x: 0, y: 0 },
        data: { label: 'Summarise', config: { x: 1, y: { b: 2, a: 1 } } }
      },
      { id: 'b', type: 't', position: { x: 10, y: 10 }, data: { label: 'Send', config: {} } }
    ],
    edges: [{ id: 'e1', source: 'a', target: 'b', sourceHandle: 'o', targetHandle: 'i' }],
    metadata: { schemaVersion: '1', createdAt: '', updatedAt: '' },
    ...over
  } as unknown as Workflow;
}

describe('compareWorkflows', () => {
  it('reports identical workflows as same', () => {
    const r = compareWorkflows(wf(), wf());
    expect(r.same).toBe(true);
    expect(r.nodesChanged).toEqual([]);
  });

  it('finds added, removed and changed steps', () => {
    const theirs = wf();
    theirs.nodes = [
      { ...theirs.nodes[0], data: { label: 'Summarise', config: { x: 2 } } },
      { id: 'c', type: 't', position: { x: 0, y: 0 }, data: { label: 'New', config: {} } }
    ] as Workflow['nodes'];
    const r = compareWorkflows(wf(), theirs);
    expect(r.nodesOnlyMine).toEqual([{ id: 'b', label: 'Send' }]);
    expect(r.nodesOnlyTheirs).toEqual([{ id: 'c', label: 'New' }]);
    expect(r.nodesChanged).toEqual([{ id: 'a', label: 'Summarise', what: ['settings'] }]);
    expect(r.same).toBe(false);
  });

  it('ignores key order in settings and sub-pixel position jitter', () => {
    const theirs = wf();
    theirs.nodes[0] = {
      ...theirs.nodes[0],
      position: { x: 0.5, y: -0.9 },
      data: { label: 'Summarise', config: { y: { a: 1, b: 2 }, x: 1 } }
    } as Workflow['nodes'][number];
    expect(compareWorkflows(wf(), theirs).same).toBe(true);
  });

  it('reports a move and a rename', () => {
    const theirs = wf();
    theirs.nodes[1] = {
      ...theirs.nodes[1],
      position: { x: 50, y: 10 },
      data: { label: 'Mail', config: {} }
    } as Workflow['nodes'][number];
    const r = compareWorkflows(wf(), theirs);
    expect(r.nodesChanged[0].what).toEqual(['label', 'position']);
  });

  it('counts wires only on one side', () => {
    const theirs = wf({ edges: [] });
    const r = compareWorkflows(wf(), theirs);
    expect(r.edgesOnlyMine).toBe(1);
    expect(r.edgesOnlyTheirs).toBe(0);
  });

  it('flags a change of the drawn buses, and of which wires run through them', () => {
    const buses = {
      bus: {
        label: 'B',
        path: [
          [0, 0],
          [0, 100]
        ]
      }
    };
    const drawn = wf();
    drawn.metadata.buses = buses as unknown as Workflow['metadata']['buses'];
    expect(compareWorkflows(drawn, wf())).toMatchObject({ busesChanged: true, same: false });
    expect(compareWorkflows(drawn, structuredClone(drawn)).same).toBe(true);

    const onBus = structuredClone(drawn);
    onBus.metadata.buses!.bus.lines = { o: { from: 'a-output-o', to: ['b-input-i'] } };
    expect(compareWorkflows(drawn, onBus)).toMatchObject({ busesChanged: true, same: false });

    // A PHP backend writes an empty map as a list.
    const empty = wf();
    empty.metadata.buses = [] as unknown as Workflow['metadata']['buses'];
    expect(compareWorkflows(wf(), empty).same).toBe(true);
  });

  it('flags a change of the drawn lanes, and of which steps are in them', () => {
    const drawn = wf();
    drawn.metadata.swimlanes = {
      lanes: {
        label: 'L',
        at: [0, 0],
        length: 300,
        lanes: [{ id: 'lane', label: 'A', size: 100, nodes: [] }]
      }
    };
    expect(compareWorkflows(drawn, wf())).toMatchObject({ swimlanesChanged: true, same: false });
    expect(compareWorkflows(drawn, structuredClone(drawn)).same).toBe(true);

    const joined = structuredClone(drawn);
    joined.metadata.swimlanes!.lanes.lanes[0].nodes = ['a'];
    expect(compareWorkflows(drawn, joined)).toMatchObject({
      swimlanesChanged: true,
      busesChanged: false,
      same: false
    });

    // A PHP backend writes an empty map as a list.
    const empty = wf();
    empty.metadata.swimlanes = [] as unknown as Workflow['metadata']['swimlanes'];
    expect(compareWorkflows(wf(), empty).same).toBe(true);
  });

  it('does not flag a lane that only lists its steps in another order', () => {
    const drawn = (nodes: string[]) =>
      wf({
        metadata: {
          schemaVersion: '1',
          createdAt: '',
          updatedAt: '',
          swimlanes: {
            lanes: {
              label: 'L',
              at: [0, 0],
              length: 300,
              lanes: [{ id: 'lane', label: 'A', size: 100, nodes }]
            }
          }
        }
      });
    expect(compareWorkflows(drawn(['a', 'b']), drawn(['b', 'a'])).same).toBe(true);
    expect(compareWorkflows(drawn(['a', 'b']), drawn(['b'])).swimlanesChanged).toBe(true);
  });

  it('flags interface, chat, name and description changes', () => {
    const theirs = wf({
      name: 'Other',
      description: 'd',
      interface: { inputs: [] } as unknown as Workflow['interface'],
      playground: { chat: null } as unknown as Workflow['playground']
    });
    const r = compareWorkflows(wf(), theirs);
    expect(r.interfaceChanged).toBe(true);
    expect(r.chatChanged).toBe(true);
    expect(r.name).toEqual({ mine: 'Flow', theirs: 'Other' });
    expect(r.description).toBeDefined();
  });

  it('names a step by its instance title first', () => {
    const mine = wf();
    const theirs = wf({
      nodes: [
        {
          id: 'a',
          type: 't',
          position: { x: 0, y: 0 },
          data: { label: 'Summarise', config: { instanceTitle: 'My summary' } }
        }
      ]
    });
    const r = compareWorkflows(theirs, mine);
    expect(r.nodesChanged.find((n) => n.id === 'a')?.label).toBe('My summary');
  });
});

describe('compareWorkflows: buses', () => {
  const path = [
    [0, 0],
    [0, 100]
  ];
  const listing = (to?: string[]) => ({
    ...wf().metadata,
    buses: { bus: { label: 'B', path, lines: { l: { from: 'a-output-o', ...(to && { to }) } } } }
  });
  const nodes = () => wf().nodes;

  it('does not count a wire a stored bus still lists but no edge answers', () => {
    const mine = wf({ nodes: nodes(), edges: [], metadata: listing() as never });
    const theirs = wf({ nodes: nodes(), edges: [], metadata: listing(['b-input-i']) as never });
    expect(compareWorkflows(mine, theirs).busesChanged).toBe(false);
    expect(compareWorkflows(theirs, mine).busesChanged).toBe(false);
  });

  it('counts a wire that is drawn on the bus in one of them', () => {
    const edges = [
      { id: 'e', source: 'a', target: 'b', sourceHandle: 'a-output-o', targetHandle: 'b-input-i' }
    ];
    const mine = wf({ edges, metadata: listing(['b-input-i']) as never });
    const theirs = wf({ edges, metadata: listing() as never });
    expect(compareWorkflows(mine, theirs).busesChanged).toBe(true);
  });
});
