import { describe, it, expect, vi } from 'vitest';
import { buildNodeBusEntries, buildPortBusEntries } from '$lib/editor/busMenu.js';
import { addBus, addBusLine, plugBus } from '$lib/utils/bus/edits.js';
import { busScenes } from '$lib/utils/bus/scene.js';
import { lineWires } from '$lib/utils/bus/offers.js';
import type { Workflow } from '$lib/types/index.js';
import { node, workflow } from '../utils/bus/fixtures.js';

const path: [number, number][] = [
  [0, 0],
  [200, 0]
];

function base(): Workflow {
  return workflow([
    node('a', { outputs: ['value', ['done', 'trigger']] }),
    node('m', { outputs: ['merged'], dynamic: true }),
    node('b', { inputs: ['in'] })
  ]);
}

const actions = () => ({ put: vi.fn(), take: vi.fn(), plug: vi.fn(), lines: vi.fn() });
const output = (portId: string) => ({ nodeId: 'a', direction: 'output' as const, portId });
const labels = (entries: Array<{ id: string }>) =>
  entries.map((entry) => ('label' in entry ? entry.label : ''));

describe('bus menu entries', () => {
  it('offers nothing without a bus', () => {
    expect(buildPortBusEntries(base(), output('value'), actions())).toEqual([]);
    expect(buildNodeBusEntries(base(), 'm', actions())).toEqual([]);
  });

  it('puts an output on the bus, and says why one cannot go', () => {
    let doc = addBus(base(), { busId: 'x', label: 'Fields', path });
    const act = actions();
    const [put] = buildPortBusEntries(doc, output('value'), act);
    expect(put).toMatchObject({ label: 'Put on bus', disabled: false });
    if ('run' in put) (put.run as () => void)();
    expect(act.put).toHaveBeenCalledWith('x', output('value'));

    expect(buildPortBusEntries(doc, output('done'), act)[0]).toMatchObject({
      disabled: true,
      hint: 'Only data can go on a bus'
    });
    doc = addBusLine(doc, { busId: 'x', nodeId: 'a', portId: 'value' });
    expect(buildPortBusEntries(doc, output('value'), act)[0]).toMatchObject({
      disabled: true,
      hint: 'Already on the bus'
    });
  });

  it('names the buses when there are several', () => {
    let doc = addBus(base(), { busId: 'x', label: 'One', path });
    doc = addBus(doc, { busId: 'y', label: 'Two', path });
    const input = { nodeId: 'b', direction: 'input' as const, portId: 'in' };
    expect(labels(buildPortBusEntries(doc, input, actions()))).toEqual([
      'Take a line from bus One',
      'Take a line from bus Two'
    ]);
    expect(labels(buildNodeBusEntries(doc, 'm', actions()))).toEqual([
      'Plug into bus One',
      'Plug into bus Two'
    ]);
  });

  it('offers to plug a node that can be, then its lines, and nothing elsewhere', () => {
    let doc = addBus(base(), { busId: 'x', label: 'One', path });
    doc = addBusLine(doc, { busId: 'x', nodeId: 'a', portId: 'value' });
    expect(labels(buildNodeBusEntries(doc, 'b', actions()))).toEqual([]);
    expect(labels(buildNodeBusEntries(doc, 'm', actions()))).toEqual(['Plug into bus']);
    doc = plugBus(doc, { busId: 'x', nodeId: 'm' });
    expect(labels(buildNodeBusEntries(doc, 'm', actions()))).toEqual(['Lines from bus']);
  });
});

describe('what a bus connects', () => {
  it('lists each line with its output and the inputs that take it', () => {
    let doc = addBus(base(), { busId: 'x', label: 'One', path });
    doc = addBusLine(doc, { busId: 'x', nodeId: 'a', portId: 'value' });
    doc = plugBus(doc, { busId: 'x', nodeId: 'm' });
    const [line] = lineWires(doc, 'x');
    expect([line.line, line.source.id, line.port]).toEqual(['value', 'a', 'value']);
    expect(line.targets.map((target) => `${target.node.id}.${target.port}`)).toEqual(['m.value']);
  });

  it('counts beside a cable only the lines it could still take', () => {
    let doc = addBus(base(), { busId: 'x', label: 'One', path });
    doc = addBusLine(doc, { busId: 'x', nodeId: 'a', portId: 'value' });
    doc = plugBus(doc, { busId: 'x', nodeId: 'm' });
    const spare = () => busScenes(doc)[0].ends.find((end) => end.kind === 'plug')?.spare;
    // The merge node's own output would loop: listed, not counted.
    doc = addBusLine(doc, { busId: 'x', nodeId: 'm', portId: 'merged' });
    expect(spare()).toBe(0);
  });
});
