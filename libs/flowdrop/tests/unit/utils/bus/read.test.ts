import { describe, expect, it } from 'vitest';
import {
  busAttachments,
  edgeBus,
  isCableEdge,
  outputNode,
  readBus,
  readBuses
} from '$lib/utils/bus/read.js';
import { busId, busInputName, busLineName } from '$lib/utils/bus/names.js';
import { closesLoop } from '$lib/utils/bus/loop.js';
import { edge, node, workflow } from './fixtures.js';

const path = [
  [0, 0],
  [0, 100]
];

describe('reading buses', () => {
  it.each([undefined, null, [], {}, 'junk', 7, { a: null }, { a: [] }, { a: 'x' }])(
    'reads nothing from %j',
    (buses) => {
      expect(readBuses(workflow([], [], buses)).size).toBe(0);
    }
  );

  it.each([
    [[[0, 0]]],
    [
      [
        [0, 0],
        [10, 10]
      ]
    ],
    [
      [
        [0, 0],
        [0, 'a']
      ]
    ],
    [null]
  ])('cannot read a bus with path %j', (bad) => {
    expect(readBus({ label: 'x', path: bad })).toBeNull();
  });

  it('takes [] and junk members as empty', () => {
    expect(readBus({ path, lines: [], plugs: {}, pins: [null, { for: 1 }] })).toEqual({
      label: '',
      path,
      lines: {},
      plugs: [],
      pins: []
    });
  });
});

describe('a list that names a node twice', () => {
  it('plugs it once, with the inputs of both', () => {
    const plugs = [
      { node: 'm.1', inputs: { a: 'm.1-input-a' } },
      { node: 'n', inputs: {} },
      { node: 'm.1', inputs: { b: 'm.1-input-b' } }
    ];
    expect(readBus({ path, plugs })!.plugs).toEqual([
      { node: 'm.1', inputs: { a: 'm.1-input-a', b: 'm.1-input-b' } },
      { node: 'n', inputs: {} }
    ]);
  });
});

describe('lines and plugs', () => {
  it('reads what it can and leaves the rest out', () => {
    const lines = {
      a: { from: 'x-output-a', to: ['y-input-i', 3, 'y-input-i'] },
      b: { from: 'x-output-b' },
      c: 'x-output-c',
      d: { to: ['y-input-i'] }
    };
    const bus = readBus({ path, lines, plugs: ['m.1', { node: 'm.1' }, { inputs: {} }] })!;
    expect(bus.lines).toEqual({
      a: { from: 'x-output-a', to: ['y-input-i'] },
      b: { from: 'x-output-b', to: [] }
    });
    expect(bus.plugs).toEqual([]);
  });
});

describe('which edges are on a bus', () => {
  const line = (...to: string[]) => ({ from: 'a-output-title', to });
  const buses = (members: Record<string, unknown>) =>
    readBuses(
      workflow(
        [],
        [],
        Object.fromEntries(
          Object.entries(members).map(([id, m]) => [id, { path, ...(m as object) }])
        )
      )
    );
  const wire = edge('a', 'title', 'b', 'x');

  it('is on the bus that lists its two ports, on a line or in a cable', () => {
    const on = { bus: 'bus', line: 'title' };
    expect(edgeBus(wire, buses({ bus: { lines: { title: line('b-input-x') } } }))).toEqual(on);
    const plugs = [{ node: 'b', inputs: { title: 'b-input-x' } }];
    expect(edgeBus(wire, buses({ bus: { lines: { title: line() }, plugs } }))).toEqual(on);
  });

  it.each([
    ['nothing', {}],
    ['only its source', { lines: { title: line() } }],
    ['its source with another input', { lines: { title: line('b-input-y') } }],
    [
      'its input on another output',
      { lines: { title: { from: 'a-output-body', to: ['b-input-x'] } } }
    ],
    [
      'its input in a cable, for a line that is not there',
      {
        lines: { title: line() },
        plugs: [{ node: 'b', inputs: { constructor: 'b-input-x' } }]
      }
    ]
  ])('is a plain wire when the bus lists %s', (_name, bus) => {
    expect(edgeBus(wire, buses({ bus }))).toBeNull();
  });

  it('is a plain wire without an input to end at', () => {
    const open = { ...wire };
    delete open.targetHandle;
    expect(edgeBus(open, buses({ bus: { lines: { title: line('undefined') } } }))).toBeNull();
  });

  it('takes no notice of what the edge itself says', () => {
    const says = { ...wire, data: { bus: 'bus', line: 'title' } } as typeof wire;
    expect(edgeBus(says, buses({ bus: { lines: { title: line() } } }))).toBeNull();
  });

  it('is on one bus when two list it, whichever order they are saved in', () => {
    const both = { lines: { title: line('b-input-x') } };
    expect(edgeBus(wire, buses({ b1: both, b2: both }))?.bus).toBe('b1');
    expect(edgeBus(wire, buses({ b2: both, b1: both }))?.bus).toBe('b1');
    const document = workflow([node('a', { outputs: ['title'] }), node('b')], [wire], {
      b2: { path, ...both },
      b1: { path, ...both }
    });
    const read = readBuses(document);
    const taps = (id: string) =>
      busAttachments(document, id, read.get(id)!).filter((a) => a.kind === 'tap');
    expect(taps('b1')).toHaveLength(1);
    expect(taps('b2')).toHaveLength(0);
  });
});

describe('handles', () => {
  it('finds the node of a handle without parsing port names or dots', () => {
    const nodes = [node('a.1'), node('a.1-output-x')];
    expect(outputNode(nodes, 'a.1-output-p-input-q')?.id).toBe('a.1');
    expect(outputNode(nodes, 'a.1-output-x-output-y')?.id).toBe('a.1-output-x');
    expect(outputNode(nodes, 'b-output-y')).toBeUndefined();
  });

  it('tells cable edges from taps', () => {
    const merge = node('m.1', {
      inputs: ['still'],
      dynamic: true,
      config: {
        dynamicInputs: [
          { name: 'title', dataType: 'string' },
          { name: 'own', dataType: 'string' }
        ]
      }
    });
    const cable = edge('a', 'title', 'm.1', 'title');
    const alone = edge('a', 'title', 'm.1', 'own');
    const tap = edge('a', 'title', 'm.1', 'still');
    const document = workflow([node('a', { outputs: ['title'] }), merge], [cable, alone, tap], {
      bus: {
        label: '',
        path,
        lines: { title: { from: 'a-output-title', to: ['m.1-input-own', 'm.1-input-still'] } },
        plugs: [{ node: 'm.1', inputs: { title: 'm.1-input-title' } }]
      }
    });
    const bus = readBuses(document).get('bus')!;
    expect(isCableEdge(cable, bus, document.nodes)).toBe(true);
    expect(isCableEdge(alone, bus, document.nodes)).toBe(false);
    expect(isCableEdge(tap, bus, document.nodes)).toBe(false);
    expect(busAttachments(document, 'bus', bus).map((a) => [a.kind, a.for])).toEqual([
      ['line', 'a-output-title'],
      ['tap', 'm.1-input-own'],
      ['tap', 'm.1-input-still'],
      ['plug', 'm.1']
    ]);
  });
});

describe('names', () => {
  it.each([
    ['title', 'title'],
    ['my port.x', 'my_port_x'],
    ['a-input-b', 'a_input_b'],
    ['1st', 'line_1st'],
    ['', 'line'],
    ['error', 'error'],
    ['loop_back', 'loop_back']
  ])('%j becomes %j', (wanted, expected) => {
    expect(busLineName(wanted)).toBe(expected);
    expect(busLineName(wanted)).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/);
  });

  it('counts up past taken names', () => {
    expect(busLineName('title', ['title', 'title_2'])).toBe('title_3');
    expect(busInputName('error', ['line_error'])).toBe('line_error_2');
    expect(busId(['bus'])).toBe('bus_2');
  });
});

describe('loops', () => {
  const edges = [edge('a', 'o', 'b', 'i'), edge('b', 'o', 'c', 'i')];

  it('closes a loop only backwards', () => {
    expect(closesLoop(edges, 'c', 'a', 'a-input-i')).toBe(true);
    expect(closesLoop(edges, 'a', 'c', 'c-input-i')).toBe(false);
    expect(closesLoop(edges, 'a', 'a', 'a-input-i')).toBe(true);
  });

  it('ignores loopback edges, existing and new', () => {
    expect(closesLoop(edges, 'c', 'a', 'a-input-loop_back')).toBe(false);
    expect(closesLoop([edge('a', 'o', 'b', 'loop_back')], 'b', 'a', 'a-input-i')).toBe(false);
  });

  it('is not confused by a loop elsewhere', () => {
    const cyclic = [...edges, edge('x', 'o', 'y', 'i'), edge('y', 'o', 'x', 'i')];
    expect(closesLoop(cyclic, 'a', 'c', 'c-input-i')).toBe(false);
  });
});
