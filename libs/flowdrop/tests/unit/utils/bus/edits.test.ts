import { describe, expect, it } from 'vitest';
import {
  addBus,
  addBusLine,
  checkLine,
  checkPlug,
  checkPutWire,
  checkTake,
  followBusSwap,
  plugBus,
  putWiresOnBus,
  removeBus,
  removeBusLine,
  renameBus,
  reshapeBus,
  takeBusLine,
  takeWiresOffBus,
  leaveOutBusLines,
  unplugBus
} from '$lib/utils/bus/edits.js';
import { plugOffers } from '$lib/utils/bus/offers.js';
import { busAttachments, edgeBus, readBuses, unreadableBuses } from '$lib/utils/bus/read.js';
import { reconcileBuses } from '$lib/utils/bus/reconcile.js';
import type { Workflow } from '$lib/types/index.js';
import { drawnOn, edge, sketch, withBus, workflow } from './fixtures.js';

const bus = (workflow: Workflow) => readBuses(workflow).get('bus')!;
const plugs = (workflow: Workflow, id = 'bus') =>
  readBuses(workflow)
    .get(id)!
    .plugs.map((plug) => plug.node);
/** The output of each line. */
const sources = (workflow: Workflow) =>
  Object.fromEntries(Object.entries(bus(workflow).lines).map(([name, line]) => [name, line.from]));
const drawn = (workflow: Workflow) => workflow.edges.map((e) => drawnOn(workflow, e));
const inputs = (workflow: Workflow, id: string) =>
  workflow.nodes.find((n) => n.id === id)!.data.config.dynamicInputs as
    | { name: string; label: string; dataType: string }[]
    | undefined;
const take = (workflow: Workflow, line: string, nodeId = 'email.1', portId = 'to') =>
  takeBusLine(workflow, { busId: 'bus', line, nodeId, portId });

describe('the bus itself', () => {
  it('adds a bus without empty members', () => {
    const next = addBus(sketch(), {
      busId: 'bus',
      label: 'B',
      path: [
        [0, 0],
        [0, 50],
        [0, 100]
      ]
    });
    expect(next.metadata.buses).toEqual({
      bus: {
        label: 'B',
        path: [
          [0, 0],
          [0, 100]
        ]
      }
    });
  });

  it('refuses a taken id, a dotted id and a bad path', () => {
    const start = withBus();
    const path = bus(start).path;
    expect(addBus(start, { busId: 'bus', label: '', path })).toBe(start);
    expect(addBus(start, { busId: 'a.b', label: '', path })).toBe(start);
    // `__proto__` would be lost, and a number would turn the PHP map into a list.
    for (const busId of ['__proto__', '0', '1bus', '']) {
      expect(addBus(start, { busId, label: '', path })).toBe(start);
    }
    expect(addBus(start, { busId: 'b2', label: '', path: [[0, 0]] })).toBe(start);
  });

  it('renames, keeping members it does not know', () => {
    const start = withBus();
    (start.metadata.buses!.bus as unknown as Record<string, unknown>).colour = 'red';
    const next = renameBus(start, { busId: 'bus', label: ' Fields ' });
    expect(next.metadata.buses!.bus).toMatchObject({ label: 'Fields', colour: 'red' });
    expect(renameBus(next, { busId: 'bus', label: 'Fields' })).toBe(next);
    expect(renameBus(next, { busId: 'bus', label: '  ' })).toBe(next);
  });

  it('reshapes, keeping pins on the path', () => {
    const pinned = reshapeBus(withBus(), {
      busId: 'bus',
      pins: [
        { for: 'read.1-output-title', at: [300, 120] },
        { for: 'gone', at: [0, 0] }
      ]
    });
    expect(bus(pinned).pins).toEqual([{ for: 'read.1-output-title', at: [290, 120] }]);
    const moved = reshapeBus(pinned, {
      busId: 'bus',
      path: [
        [350, 30],
        [350, 450]
      ]
    });
    expect(bus(moved).pins).toEqual([{ for: 'read.1-output-title', at: [350, 120] }]);
    expect(reshapeBus(moved, { busId: 'bus', path: bus(moved).path })).toBe(moved);
  });

  it('removes a bus: the edges stay as plain wires', () => {
    const taken = take(withBus(), 'title');
    const next = removeBus(taken, { busId: 'bus' });
    expect('buses' in next.metadata).toBe(false);
    expect(next.edges).toHaveLength(1);
    expect(next.edges).toBe(taken.edges);
    expect(next.nodes).toBe(taken.nodes);
    expect(removeBus(next, { busId: 'bus' })).toBe(next);
  });
});

describe('lines', () => {
  it('names lines from the port, uniquely, without making edges', () => {
    const start = withBus();
    expect(start.edges).toEqual([]);
    const next = addBusLine(start, {
      busId: 'bus',
      nodeId: 'read.1',
      portId: 'a-input-b-output-c'
    });
    expect(sources(next)).toEqual({
      title: 'read.1-output-title',
      body: 'read.1-output-body',
      author: 'user.1-output-author',
      a_input_b_output_c: 'read.1-output-a-input-b-output-c'
    });
    expect(addBusLine(next, { busId: 'bus', nodeId: 'read.1', portId: 'title' })).toBe(next);
  });

  it('carries a port whose name looks like a handle, from a node with a dot in its id', () => {
    let next = addBusLine(withBus(), {
      busId: 'bus',
      nodeId: 'read.1',
      portId: 'a-input-b-output-c'
    });
    next = take(next, 'a_input_b_output_c');
    next = plugBus(next, { busId: 'bus', nodeId: 'merge.1', lines: ['a_input_b_output_c'] });
    expect(next.edges.map((e) => e.sourceHandle)).toEqual([
      'read.1-output-a-input-b-output-c',
      'read.1-output-a-input-b-output-c'
    ]);
    expect(reconcileBuses(next)).toBe(next);
    expect(plugs(next)).toEqual(['merge.1']);
    const gone = removeBusLine(next, { busId: 'bus', line: 'a_input_b_output_c' });
    expect(gone.edges).toBe(next.edges);
    expect(drawn(gone)).toEqual([null, null]);
    expect(plugs(gone)).toEqual([]);
  });

  it('refuses control outputs and unknown ports', () => {
    const start = withBus();
    for (const [nodeId, portId, reason] of [
      ['read.1', 'go', 'control-output'],
      ['user.1', 'lookup', 'control-output'],
      ['read.1', 'nope', 'unknown-port']
    ]) {
      expect(checkLine(start, { busId: 'bus', nodeId, portId })).toBe(reason);
      expect(addBusLine(start, { busId: 'bus', nodeId, portId })).toBe(start);
    }
  });

  it('takes a line as an ordinary styled edge', () => {
    const next = take(withBus(), 'title');
    expect(next.edges).toHaveLength(1);
    expect(next.edges[0]).toMatchObject({
      source: 'read.1',
      target: 'email.1',
      sourceHandle: 'read.1-output-title',
      targetHandle: 'email.1-input-to',
      data: { metadata: { edgeType: 'data' } }
    });
    expect(next.edges[0].data).not.toHaveProperty('bus');
    expect(next.metadata.buses!.bus.lines!.title).toEqual({
      from: 'read.1-output-title',
      to: ['email.1-input-to']
    });
    expect(drawn(next)).toEqual(['title']);
    expect(take(next, 'title')).toBe(next);
  });

  it('adds a wire and takes none away, as a plain connection does', () => {
    const start = withBus();
    start.edges = [edge('sum.1', 'summary', 'email.1', 'to')];
    const next = take(take(take(start, 'title'), 'body'), 'author');
    expect(next.edges.map((e) => e.sourceHandle)).toEqual([
      'sum.1-output-summary',
      'read.1-output-title',
      'read.1-output-body',
      'user.1-output-author'
    ]);
  });

  it('puts a plain wire from the same output onto the bus', () => {
    const start = withBus();
    start.edges = [edge('read.1', 'title', 'email.1', 'to')];
    const next = take(start, 'title');
    expect(next.edges).toBe(start.edges);
    expect(drawn(next)).toEqual(['title']);
  });

  it('refuses a loop, except into loop_back', () => {
    const start = withBus();
    start.edges = [edge('read.1', 'body', 'sum.1', 'content')];
    start.edges.push(edge('sum.1', 'summary', 'email.1', 'to'));
    const lined = addBusLine(start, { busId: 'bus', nodeId: 'email.1', portId: 'sent' });
    const args = { busId: 'bus', line: 'sent', nodeId: 'sum.1', portId: 'content' };
    expect(checkTake(lined, args)).toBe('loop');
    expect(takeBusLine(lined, args)).toBe(lined);
    expect(checkTake(lined, { ...args, nodeId: 'email.1', portId: 'loop_back' })).toBeNull();
  });

  it('refuses a trigger event input', () => {
    const start = withBus();
    start.nodes[3].data.metadata.inputs.push({
      id: 'event',
      name: 'event',
      type: 'input',
      dataType: 'object'
    });
    const args = { busId: 'bus', line: 'title', nodeId: 'email.1', portId: 'event' };
    expect(checkTake(start, args)).toBe('event-input');
  });

  it('removes a line and keeps its wires, as plain ones', () => {
    const start = take(take(withBus(), 'title'), 'body', 'email.1', 'subject');
    const next = removeBusLine(start, { busId: 'bus', line: 'title' });
    expect(Object.keys(bus(next).lines)).toEqual(['body', 'author']);
    expect(next.edges).toBe(start.edges);
    expect(drawn(next)).toEqual([null, 'body']);
  });
});

describe('plugs', () => {
  const plug = (workflow: Workflow, lines?: string[]) =>
    plugBus(workflow, { busId: 'bus', nodeId: 'merge.1', lines });

  it('gives the node one input per line and applies the type config once', () => {
    const next = plug(withBus());
    expect(inputs(next, 'merge.1')).toEqual(
      ['title', 'body', 'author'].map((name) => ({ name, label: name, dataType: 'string' }))
    );
    expect(next.edges.map((e) => e.targetHandle)).toEqual([
      'merge.1-input-title',
      'merge.1-input-body',
      'merge.1-input-author'
    ]);
    expect(next.nodes[2].data.config.output_mode).toBe('object');
    expect(next.metadata.buses!.bus.plugs).toEqual([
      {
        node: 'merge.1',
        inputs: {
          title: 'merge.1-input-title',
          body: 'merge.1-input-body',
          author: 'merge.1-input-author'
        }
      }
    ]);
    expect(drawn(next)).toEqual(['title (cable)', 'body (cable)', 'author (cable)']);
    expect(plug(next)).toBe(next);

    next.nodes[2].data.config.output_mode = 'array';
    const later = plug(addBusLine(next, { busId: 'bus', nodeId: 'sum.1', portId: 'summary' }), [
      'summary'
    ]);
    expect(later.nodes[2].data.config.output_mode).toBe('array');
    expect(inputs(later, 'merge.1')).toHaveLength(4);
  });

  it('applies the type config on the first plug of the node, not of each bus', () => {
    let start = plug(withBus());
    start.nodes[2].data.config.output_mode = 'array';
    start = addBus(start, { busId: 'second', label: '', path: bus(start).path });
    start = addBusLine(start, { busId: 'second', nodeId: 'sum.1', portId: 'summary' });
    const next = plugBus(start, { busId: 'second', nodeId: 'merge.1' });
    expect(plugs(next, 'second')).toEqual(['merge.1']);
    expect(next.nodes[2].data.config.output_mode).toBe('array');
    expect(inputs(next, 'merge.1')).toHaveLength(4);
  });

  it('avoids input names the node has', () => {
    const start = withBus();
    start.nodes[2].data.config.dynamicInputs = [{ name: 'title', dataType: 'string' }];
    const next = plug(start, ['title']);
    expect(inputs(next, 'merge.1')![1]).toMatchObject({ name: 'title_2', label: 'title' });
  });

  it('avoids the names of dynamic outputs and of config properties', () => {
    const start = withBus();
    start.nodes[2].data.config.dynamicOutputs = [{ name: 'title', dataType: 'string' }];
    start.nodes[2].data.metadata.configSchema!.properties.body = { type: 'string' };
    expect(inputs(plug(start), 'merge.1')!.map((i) => i.name)).toEqual([
      'title_2',
      'body_2',
      'author'
    ]);
  });

  it.each([undefined, ['title']])(
    'points the edge of a renamed input at a new one instead of adding another (lines %j)',
    (lines) => {
      const start = plug(withBus());
      const before = start.edges[0];
      inputs(start, 'merge.1')![0].name = 'heading';
      const next = plug(start, lines);
      expect(drawn(next)).toEqual(['title (cable)', 'body (cable)', 'author (cable)']);
      expect(next.edges[0]).toMatchObject({ id: before.id, targetHandle: 'merge.1-input-title' });
      expect(inputs(next, 'merge.1')!.map((i) => i.name)).toEqual([
        'heading',
        'body',
        'author',
        'title'
      ]);
      expect(plug(next)).toBe(next);
    }
  );

  it('leaves out lines that would loop', () => {
    const start = addBusLine(withBus(), { busId: 'bus', nodeId: 'sum.1', portId: 'summary' });
    start.edges = [edge('merge.1', 'merged', 'sum.1', 'content')];
    expect(inputs(plug(start), 'merge.1')!.map((i) => i.name)).toEqual(['title', 'body', 'author']);
  });

  it('refuses a node without dynamic inputs, and an empty bus', () => {
    const start = withBus();
    const args = { busId: 'bus', nodeId: 'email.1' };
    expect(checkPlug(start, args)).toBe('no-dynamic-inputs');
    expect(plugBus(start, args)).toBe(start);
    const empty = addBus(sketch(), { busId: 'bus', label: '', path: bus(start).path });
    expect(plug(empty)).toBe(empty);
  });

  it('unplugs a node and keeps its wires and inputs', () => {
    const plugged = plug(withBus());
    const off = unplugBus(plugged, { busId: 'bus', nodeId: 'merge.1' });
    expect(off.edges).toBe(plugged.edges);
    expect(off.nodes).toBe(plugged.nodes);
    expect(drawn(off)).toEqual([null, null, null]);
    expect(plugs(off)).toEqual([]);
    expect(Object.keys(bus(off).lines)).toEqual(Object.keys(bus(plugged).lines));
    expect(unplugBus(off, { busId: 'bus', nodeId: 'merge.1' })).toBe(off);
    // The same wires go back on the cable.
    const again = plug(off);
    expect(again.edges).toBe(plugged.edges);
    expect(inputs(again, 'merge.1')).toEqual(inputs(plugged, 'merge.1'));
    expect(drawn(again)).toEqual(drawn(plugged));
  });

  it('leaves out single lines, then the plug with the last one', () => {
    const plugged = plug(withBus());
    const some = leaveOutBusLines(plugged, { busId: 'bus', nodeId: 'merge.1', lines: ['body'] });
    expect(inputs(some, 'merge.1')!.map((i) => i.name)).toEqual(['title', 'author']);
    expect(some.edges).toHaveLength(2);
    expect(plugs(some)).toEqual(['merge.1']);

    const rest = { busId: 'bus', nodeId: 'merge.1', lines: ['title', 'author'] };
    const none = leaveOutBusLines(some, rest);
    expect(inputs(none, 'merge.1')).toEqual([]);
    expect(none.edges).toEqual([]);
    expect(none.metadata.buses!.bus).not.toHaveProperty('plugs');
    expect(Object.keys(bus(none).lines)).toHaveLength(3);
    expect(leaveOutBusLines(none, rest)).toBe(none);
  });

  it.each([
    { name: 'title', label: 'title', dataType: 'string', required: true },
    { name: 'title', label: 'My title', dataType: 'string' },
    { name: 'title', label: 'title', dataType: 'string', description: 'Mine' },
    { name: 'title', dataType: 'string' }
  ])('leaving a line out keeps an input the user made or changed: %j', (port) => {
    const plugged = plug(withBus(), ['title']);
    plugged.nodes[2].data.config.dynamicInputs = [port];
    const next = leaveOutBusLines(plugged, { busId: 'bus', nodeId: 'merge.1', lines: ['title'] });
    expect(next.edges).toEqual([]);
    expect(inputs(next, 'merge.1')).toEqual([port]);
  });

  it('removing a line takes it out of the cable and keeps the wire and its input', () => {
    const plugged = plug(withBus());
    const next = removeBusLine(plugged, { busId: 'bus', line: 'title' });
    expect(next.edges).toBe(plugged.edges);
    expect(next.nodes).toBe(plugged.nodes);
    expect(drawn(next)).toEqual([null, 'body (cable)', 'author (cable)']);
  });
});

describe('plugging into a node that already has inputs for the lines', () => {
  const args = { busId: 'bus', nodeId: 'merge.1' };
  const names = (w: Workflow) => inputs(w, 'merge.1')!.map((i) => i.name);
  const targets = (w: Workflow) => w.edges.map((e) => [e.targetHandle, drawnOn(w, e)]);
  const ALL = [
    ['merge.1-input-title', 'title (cable)'],
    ['merge.1-input-body', 'body (cable)'],
    ['merge.1-input-author', 'author (cable)']
  ];

  it('puts the wires of a deleted bus back on their inputs when it is drawn again', () => {
    let next = removeBus(plugBus(withBus(), args), { busId: 'bus' });
    next = addBus(next, { busId: 'bus', label: '', path: bus(withBus()).path });
    for (const [nodeId, portId] of [
      ['read.1', 'title'],
      ['read.1', 'body'],
      ['user.1', 'author']
    ]) {
      next = addBusLine(next, { busId: 'bus', nodeId, portId });
    }
    next = plugBus(next, args);
    expect(names(next)).toEqual(['title', 'body', 'author']);
    expect(targets(next)).toEqual(ALL);
    expect(plugBus(next, args)).toBe(next);
  });

  it.each([
    ['a plain one', { name: 'mine', dataType: 'string' }],
    ['one labelled like the line', { name: 'mine', label: 'title', dataType: 'string' }]
  ])('puts a hand-wired input on the bus, and keeps it afterwards: %s', (_name, port) => {
    const start = withBus();
    start.nodes[2].data.config.dynamicInputs = [port];
    start.edges = [edge('read.1', 'title', 'merge.1', 'mine')];
    const next = plugBus(start, { ...args, lines: ['title'] });
    expect(inputs(next, 'merge.1')).toEqual([port]);
    expect(next.edges).toBe(start.edges);
    expect(drawn(next)).toEqual(['title (cable)']);
    expect(plugs(next)).toEqual(['merge.1']);

    const out = unplugBus(next, args);
    expect(out.edges).toBe(start.edges);
    expect(drawn(out)).toEqual([null]);
    expect(inputs(out, 'merge.1')).toEqual([port]);
  });

  it('wires the input left over from a source that was removed and added again', () => {
    const plugged = plugBus(withBus(), args);
    let next = reconcileBuses({
      ...plugged,
      nodes: plugged.nodes.filter((n) => n.id !== 'read.1'),
      edges: plugged.edges.filter((e) => e.source !== 'read.1')
    });
    next = { ...next, nodes: [sketch().nodes[0], ...next.nodes] };
    next = addBusLine(next, { busId: 'bus', nodeId: 'read.1', portId: 'title' });
    next = plugBus(next, { ...args, lines: ['title'] });
    expect(names(next)).toEqual(['title', 'body', 'author']);
    expect(next.edges.at(-1)).toMatchObject({ targetHandle: 'merge.1-input-title' });
  });

  it('uses the unfed inputs of a copy of a plugged node', () => {
    const plugged = plugBus(withBus(), args);
    const copy = { ...structuredClone(plugged.nodes[2]), id: 'merge.2' };
    const next = plugBus(
      { ...plugged, nodes: [...plugged.nodes, copy] },
      { busId: 'bus', nodeId: 'merge.2' }
    );
    expect(inputs(next, 'merge.2')!.map((i) => i.name)).toEqual(['title', 'body', 'author']);
    expect(next.edges.slice(3).map((e) => e.targetHandle)).toEqual([
      'merge.2-input-title',
      'merge.2-input-body',
      'merge.2-input-author'
    ]);
  });

  it('does not take an unfed input of another data type', () => {
    const start = withBus();
    start.nodes[2].data.config.dynamicInputs = [
      { name: 'title', label: 'title', dataType: 'number' }
    ];
    expect(names(plugBus(start, { ...args, lines: ['title'] }))).toEqual(['title', 'title_2']);
  });
});

describe('following a node swap', () => {
  it('moves lines, plugs and pins with the port mappings', () => {
    let start = plugBus(withBus(), { busId: 'bus', nodeId: 'merge.1' });
    start = reshapeBus(start, {
      busId: 'bus',
      pins: [
        { for: 'read.1-output-title', at: [290, 100] },
        { for: 'merge.1', at: [290, 200] }
      ]
    });
    const mapping = (oldPortId: string, newPortId: string) => ({
      oldHandleId: '',
      newHandleId: '',
      oldPortId,
      newPortId,
      direction: 'output' as const
    });
    let next = followBusSwap(start, {
      oldNodeId: 'read.1',
      newNodeId: 'fetch.1',
      portMappings: [mapping('title', 'heading')]
    });
    next = followBusSwap(next, { oldNodeId: 'merge.1', newNodeId: 'join.1', portMappings: [] });
    expect(bus(next).lines.title.from).toBe('fetch.1-output-heading');
    expect(plugs(next)).toEqual(['join.1']);
    expect(bus(next).pins.map((p) => p.for)).toEqual(['fetch.1-output-heading', 'join.1']);
    expect(next.edges).toBe(start.edges);
    expect(followBusSwap(next, { oldNodeId: 'x', newNodeId: 'y', portMappings: [] })).toBe(next);
  });

  it('follows the wires into the swapped node, those into dynamic inputs too', () => {
    // Only a declared port has a mapping; the edges say where the others went.
    const start = take(plugBus(withBus(), { busId: 'bus', nodeId: 'merge.1' }), 'title');
    const swapped = {
      ...start,
      nodes: start.nodes.map((n) => (n.id === 'merge.1' ? { ...n, id: 'join.1' } : n)),
      edges: start.edges.map((e) =>
        e.target === 'merge.1'
          ? {
              ...e,
              target: 'join.1',
              targetHandle: e.targetHandle!.replace('merge.1-input-', 'join.1-input-')
            }
          : e
      )
    };
    const next = followBusSwap(swapped, {
      oldNodeId: 'merge.1',
      newNodeId: 'join.1',
      portMappings: [],
      edgesBefore: start.edges
    });
    expect(drawn(next)).toEqual(drawn(start));
    expect(reconcileBuses(next)).toBe(next);
  });
});

describe('names that mean something of their own', () => {
  const from = (port: string) => {
    let start = addBus(sketch(), {
      busId: 'bus',
      label: '',
      path: [
        [0, 0],
        [0, 100]
      ]
    });
    start.nodes[0].data.metadata.outputs.push({
      ...start.nodes[0].data.metadata.outputs[0],
      id: port
    });
    start = addBusLine(start, { busId: 'bus', nodeId: 'read.1', portId: port });
    return plugBus(start, { busId: 'bus', nodeId: 'merge.1' });
  };

  it.each([
    'input',
    'output',
    'trigger',
    'tool',
    'loop_back',
    'error',
    'active_branches',
    'artifacts',
    'branches',
    'nodeType',
    'instanceTitle',
    'instanceDescription',
    'maxRetries',
    'ports',
    'dynamicInputs',
    'dynamicOutputs',
    'event',
    'engine'
  ])('keeps "%s" as the line name and never as an input name', (port) => {
    const next = from(port);
    expect(Object.keys(bus(next).lines)).toEqual([port]);
    expect(inputs(next, 'merge.1')).toEqual([
      { name: `line_${port}`, label: port, dataType: 'string' }
    ]);
    const out = leaveOutBusLines(next, { busId: 'bus', nodeId: 'merge.1', lines: [port] });
    expect(inputs(out, 'merge.1')).toEqual([]);
  });

  it('never starts an input name with the loopback port name', () => {
    expect(inputs(from('loop_back_value'), 'merge.1')![0].name).toBe('line_loop_back_value');
  });

  it('never starts an input name with two underscores', () => {
    expect(inputs(from('__meta'), 'merge.1')![0].name).toMatch(/^[A-Za-z]/);
  });
});

describe('what this version does not know', () => {
  const later = { via: 'read.1-output-body' };
  const plugEntry = { group: ['merge.1'] };
  const pinEntry = { for: 'x', spline: [1, 2] };
  const pin = { for: 'read.1-output-title', at: [290, 100], colour: 'red' };

  /** A bus with entries of a later shape in its lines, plugs and pins. */
  function newer(): Workflow {
    const start = plugBus(withBus(), { busId: 'bus', nodeId: 'merge.1' });
    const stored = start.metadata.buses!.bus as unknown as Record<string, unknown>;
    stored.lines = { ...(stored.lines as object), later };
    stored.plugs = [...(stored.plugs as unknown[]), plugEntry];
    stored.pins = [pin, pinEntry];
    return start;
  }

  const swap = {
    oldNodeId: 'read.1',
    newNodeId: 'fetch.1',
    portMappings: [
      {
        oldHandleId: '',
        newHandleId: '',
        oldPortId: 'title',
        newPortId: 'title',
        direction: 'output' as const
      }
    ]
  };
  const edits: [string, (w: Workflow) => Workflow][] = [
    ['addBusLine', (w) => addBusLine(w, { busId: 'bus', nodeId: 'sum.1', portId: 'summary' })],
    ['removeBusLine', (w) => removeBusLine(w, { busId: 'bus', line: 'body' })],
    [
      'reshapeBus path',
      (w) =>
        reshapeBus(w, {
          busId: 'bus',
          path: [
            [350, 0],
            [350, 450]
          ]
        })
    ],
    ['reshapeBus pins', (w) => reshapeBus(w, { busId: 'bus', pins: [] })],
    ['renameBus', (w) => renameBus(w, { busId: 'bus', label: 'Other' })],
    [
      'plugBus',
      (w) =>
        plugBus(addBusLine(w, { busId: 'bus', nodeId: 'sum.1', portId: 'summary' }), {
          busId: 'bus',
          nodeId: 'merge.1'
        })
    ],
    ['unplugBus', (w) => unplugBus(w, { busId: 'bus', nodeId: 'merge.1' })],
    ['followBusSwap', (w) => followBusSwap(w, swap)],
    [
      'reconcileBuses',
      (w) => reconcileBuses({ ...w, nodes: w.nodes.filter((n) => n.id !== 'user.1') })
    ]
  ];

  it.each(edits)('%s keeps it', (name, edit) => {
    const start = newer();
    const next = edit(start);
    expect(next).not.toBe(start);
    const stored = next.metadata.buses!.bus as unknown as {
      lines: Record<string, unknown>;
      plugs: unknown[];
      pins: unknown[];
    };
    expect(stored.lines.later).toEqual(later);
    expect(stored.plugs).toContainEqual(plugEntry);
    expect(stored.pins).toContainEqual(pinEntry);
    if (name !== 'reshapeBus pins') {
      expect(stored.pins).toContainEqual(expect.objectContaining({ colour: 'red' }));
    }
  });

  it('keeps members of a pin that is moved onto the path or follows a swap', () => {
    const moved = reshapeBus(newer(), {
      busId: 'bus',
      path: [
        [350, 0],
        [350, 450]
      ]
    });
    expect(bus(moved).pins).toContainEqual({ ...pin, at: [350, 100] });
    expect(bus(followBusSwap(newer(), swap)).pins).toContainEqual({
      ...pin,
      for: 'fetch.1-output-title'
    });
  });

  it('gives a new line a name no stored entry has', () => {
    const start = withBus();
    const stored = start.metadata.buses!.bus as unknown as { lines: Record<string, unknown> };
    stored.lines.summary = later;
    const next = addBusLine(start, { busId: 'bus', nodeId: 'sum.1', portId: 'summary' });
    expect(next.metadata.buses!.bus.lines).toMatchObject({
      summary: later,
      summary_2: { from: 'sum.1-output-summary' }
    });
  });

  it('keeps members of a line and of a plug it knows', () => {
    const start = plugBus(withBus(), { busId: 'bus', nodeId: 'merge.1' });
    const stored = start.metadata.buses!.bus as unknown as {
      lines: Record<string, object>;
      plugs: object[];
    };
    stored.lines.title = { ...stored.lines.title, colour: 'red' };
    stored.plugs[0] = { ...stored.plugs[0], side: 'top' };
    let next = take(start, 'title');
    next = leaveOutBusLines(next, { busId: 'bus', nodeId: 'merge.1', lines: ['body'] });
    next = followBusSwap(next, swap);
    expect(next.metadata.buses!.bus.lines!.title).toEqual({
      from: 'fetch.1-output-title',
      to: ['email.1-input-to'],
      colour: 'red'
    });
    expect(next.metadata.buses!.bus.plugs![0]).toMatchObject({ node: 'merge.1', side: 'top' });
  });
});

describe('wires that are there already', () => {
  const title = edge('read.1', 'title', 'email.1', 'to');
  const twice = edge('read.1', 'title', 'sum.1', 'content');
  const author = edge('user.1', 'author', 'email.1', 'subject', { note: 'kept' });
  const trigger = edge('read.1', 'go', 'sum.1', 'content');
  const start = (): Workflow => ({
    ...addBus(sketch(), { busId: 'bus', label: 'B', path: bus(withBus()).path }),
    edges: [title, twice, author, trigger]
  });
  const put = (workflow: Workflow, ids: string[], busId = 'bus') =>
    putWiresOnBus(workflow, { busId, edgeIds: ids });
  const all = [title.id, twice.id, author.id, trigger.id];

  it('puts several on at once, starting each line once; no edge changes', () => {
    const before = start();
    const next = put(before, all);
    expect(next.edges).toBe(before.edges);
    expect(drawn(next)).toEqual(['title', 'title', 'author', null]);
    expect(next.nodes).toBe(before.nodes);
    expect(bus(next).lines).toEqual({
      title: { from: 'read.1-output-title', to: ['email.1-input-to', 'sum.1-input-content'] },
      author: { from: 'user.1-output-author', to: ['email.1-input-subject'] }
    });
    expect(put(next, all)).toBe(next);
  });

  it('uses the line the output has, and leaves wires that were not named', () => {
    const lined = addBusLine(start(), { busId: 'bus', nodeId: 'read.1', portId: 'title' });
    const next = put(lined, [twice.id]);
    expect(Object.keys(bus(next).lines)).toEqual(['title']);
    expect(next.edges).toBe(lined.edges);
    expect(drawn(next)).toEqual([null, 'title', null, null]);
  });

  it('says why a wire cannot go on', () => {
    const at = (edgeId: string, busId = 'bus') => checkPutWire(start(), { busId, edgeId });
    expect(at(title.id)).toBeNull();
    expect(at(trigger.id)).toBe('control-output');
    expect(at('gone')).toBe('unknown-port');
    expect(at(title.id, 'nope')).toBe('unknown-bus');
    const event = { ...start(), edges: [edge('read.1', 'title', 'email.1', 'event')] };
    event.nodes = event.nodes.map((n) =>
      n.id === 'email.1'
        ? {
            ...n,
            data: {
              ...n.data,
              metadata: {
                ...n.data.metadata,
                inputs: [{ id: 'event', name: 'event', type: 'input', dataType: 'string' }]
              }
            }
          }
        : n
    );
    expect(checkPutWire(event, { busId: 'bus', edgeId: event.edges[0].id })).toBe('event-input');
    expect(put(event, [event.edges[0].id])).toBe(event);
    expect(put(start(), [trigger.id, 'gone'])).toEqual(start());
  });

  it('moves a wire from the bus it was on: it is on one at a time', () => {
    const two = addBus(put(start(), [title.id, twice.id]), {
      busId: 'b2',
      label: 'C',
      path: bus(withBus()).path
    });
    const on = (w: Workflow) => w.edges.map((e) => edgeBus(e, readBuses(w))?.bus);
    const next = put(two, [title.id], 'b2');
    expect(on(next)).toEqual(['b2', 'bus', undefined, undefined]);
    expect(bus(next).lines.title.to).toEqual(['sum.1-input-content']);
    expect(next.edges).toBe(two.edges);

    // Taking the line at the input does the same.
    const back = take(next, 'title');
    expect(on(back)).toEqual(['bus', 'bus', undefined, undefined]);
    expect(readBuses(back).get('b2')!.lines.title).toEqual({
      from: 'read.1-output-title',
      to: []
    });
    expect(back.edges).toBe(two.edges);
  });

  it('takes a wire off for good when two buses list it', () => {
    const on = put(start(), [title.id]);
    const both = structuredClone(on);
    both.metadata.buses!.b2 = structuredClone(both.metadata.buses!.bus);
    const off = takeWiresOffBus(both, { edgeIds: [title.id] });
    expect(drawn(off)).toEqual([null, null, null, null]);
  });

  describe('a wire into a dynamic input of a plugged card', () => {
    const args = { busId: 'bus', nodeId: 'merge.1' };
    const wire = edge('read.1', 'title', 'merge.1', 'mine');
    const mine = { name: 'mine', dataType: 'string' };
    /** The merge node takes body through its cable, and title by a wire of its own. */
    const both = () => {
      const document = withBus();
      document.nodes[2].data.config.dynamicInputs = [mine];
      const plugged = plugBus(document, { ...args, lines: ['body'] });
      return put({ ...plugged, edges: [...plugged.edges, wire] }, [wire.id]);
    };
    const kinds = (w: Workflow) =>
      busAttachments(w, 'bus', bus(w)).flatMap((a) => (a.kind === 'line' ? [] : [a.for]));

    it('gets its own way to the bus, not the cable', () => {
      expect(drawn(both())).toEqual(['body (cable)', 'title']);
      expect(kinds(both())).toEqual(['merge.1-input-mine', 'merge.1']);
      const { taken, others } = plugOffers(both(), 'bus', 'merge.1');
      expect(taken.map((item) => item.line)).toEqual(['body']);
      expect(others.map((item) => item.line)).toEqual(['author']);
    });

    it('stays when the cable is unplugged', () => {
      const start = both();
      const out = unplugBus(start, args);
      expect(out.edges).toBe(start.edges);
      expect(drawn(out)).toEqual([null, 'title']);
      expect(inputs(out, 'merge.1')).toContainEqual(mine);
      expect(kinds(out)).toEqual(['merge.1-input-mine']);
    });

    it('is not doubled or taken over by plugging in later', () => {
      const all = plugBus(unplugBus(both(), args), args);
      expect(drawn(all)).toEqual(['body (cable)', 'title', 'author (cable)']);
      const alone = { ...unplugBus(both(), args) };
      expect(plugBus(alone, { ...args, lines: ['title'] })).toBe(alone);
    });

    it('is its own again after coming off a cable and going back on', () => {
      const document = both();
      const [first] = document.edges;
      expect(drawnOn(document, first)).toBe('body (cable)');
      const off = takeWiresOffBus(document, { edgeIds: [first.id] });
      expect(drawn(off)).toEqual([null, 'title']);
      expect(drawn(put(off, [first.id]))).toEqual(['body', 'title']);
    });
  });

  it('takes them off: the edges are as before, the lines stay', () => {
    const before = start();
    const on = put(before, all);
    const off = takeWiresOffBus(on, { edgeIds: all });
    expect(off.edges).toBe(before.edges);
    expect(Object.keys(bus(off).lines)).toEqual(['title', 'author']);
    expect(takeWiresOffBus(off, { edgeIds: all })).toBe(off);
  });

  it('drops the plug and the pin that have nothing left', () => {
    const plugged = plugBus(withBus(), { busId: 'bus', nodeId: 'merge.1' });
    const tapped = take(plugged, 'title');
    const pinned = reshapeBus(tapped, {
      busId: 'bus',
      pins: [{ for: 'email.1-input-to', at: [290, 200] }]
    });
    const off = takeWiresOffBus(pinned, { edgeIds: pinned.edges.map((e) => e.id) });
    expect(bus(off).plugs).toEqual([]);
    expect(bus(off).pins).toEqual([]);
    expect(off.nodes).toBe(pinned.nodes);
  });
});

describe('metadata.buses that cannot be read as a whole', () => {
  it.each([[['from a later version']], ['text'], [7]])('%j is never replaced', (buses) => {
    const document = workflow([], [], buses);
    expect(unreadableBuses(document)).toBe(true);
    const path: [number, number][] = [
      [0, 0],
      [0, 100]
    ];
    expect(addBus(document, { busId: 'bus', label: 'B', path })).toBe(document);
  });

  it.each([undefined, null, [], {}])('%j is empty, and takes a bus', (buses) => {
    expect(unreadableBuses(workflow([], [], buses))).toBe(false);
  });
});
