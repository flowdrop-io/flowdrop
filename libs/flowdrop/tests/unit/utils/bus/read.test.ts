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
  it('plugs it once', () => {
    expect(readBus({ path, plugs: ['m.1', 'n', 'm.1'] })!.plugs).toEqual(['m.1', 'n']);
  });
});

describe('which edges are on a bus', () => {
  const buses = readBuses(
    workflow([], [], { bus: { label: 'B', path, lines: { title: 'a-output-title' } } })
  );

  it('is on the bus when bus, line and source agree', () => {
    const on = edge('a', 'title', 'b', 'x', { bus: 'bus', line: 'title' });
    expect(edgeBus(on, buses)).toEqual({ bus: 'bus', line: 'title' });
  });

  it.each([
    undefined,
    {},
    { bus: 'other', line: 'title' },
    { bus: 'bus', line: 'other' },
    { bus: 'bus', line: 'constructor' },
    { bus: 'bus' }
  ])('is a plain wire with data %j', (data) => {
    expect(edgeBus(edge('a', 'title', 'b', 'x', data), buses)).toBeNull();
  });

  it('is a plain wire without an input to end at', () => {
    const open = edge('a', 'title', 'b', 'x', { bus: 'bus', line: 'title' });
    delete open.targetHandle;
    expect(edgeBus(open, buses)).toBeNull();
  });

  it('is a plain wire when the source is not the line source', () => {
    expect(edgeBus(edge('a', 'body', 'b', 'x', { bus: 'bus', line: 'title' }), buses)).toBeNull();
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
      config: { dynamicInputs: [{ name: 'title', dataType: 'string' }] }
    });
    const data = { bus: 'bus', line: 'title' };
    const cable = edge('a', 'title', 'm.1', 'title', { ...data, cable: true });
    const alone = { ...edge('a', 'title', 'm.1', 'title', data), id: 'alone' };
    const tap = edge('a', 'title', 'm.1', 'still', data);
    const document = workflow([node('a', { outputs: ['title'] }), merge], [cable, alone, tap], {
      bus: { label: '', path, lines: { title: 'a-output-title' }, plugs: ['m.1'] }
    });
    const bus = readBuses(document).get('bus')!;
    expect(isCableEdge(cable, bus, document.nodes)).toBe(true);
    expect(isCableEdge(alone, bus, document.nodes)).toBe(false);
    expect(isCableEdge(tap, bus, document.nodes)).toBe(false);
    expect(busAttachments(document, 'bus', bus).map((a) => [a.kind, a.for])).toEqual([
      ['line', 'a-output-title'],
      ['tap', 'm.1-input-title'],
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
