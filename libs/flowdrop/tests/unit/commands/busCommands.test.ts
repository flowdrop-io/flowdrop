/**
 * The bus commands: what goes on a bus is said, where it runs is found. The
 * connections stay as they are, and each command is one undo step.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { describeBuses } from '$lib/commands/busCommands.js';
import { executeCommand } from '$lib/commands/executor.js';
import { parseCommand } from '$lib/commands/parser.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { validateCommand } from '$lib/commands/validate.js';
import { fromWorkflow } from '$lib/layout/index.js';
import {
  createFlowDropInstance,
  type FlowDropInstance
} from '$lib/stores/instanceContainer.svelte.js';
import { readBuses } from '$lib/utils/bus/read.js';
import type { Workflow, WorkflowNode } from '$lib/types/index.js';
import { edge, node, workflow } from '../utils/bus/fixtures.js';

let fd: FlowDropInstance;
afterEach(() => fd.destroy());

const at = (n: WorkflowNode, x: number, y: number) => ({ ...n, position: { x, y } });

/** Outputs a.one (to c and d), b.two (to d) and b.go (a trigger, to d); m takes dynamic inputs. */
function open(): void {
  fd = createFlowDropInstance({ id: 'bus-commands' });
  fd.workflow.initialize(
    workflow(
      [
        at(node('a.1', { outputs: ['one', 'spare'] }), 0, 0),
        at(node('b.1', { outputs: ['two', ['go', 'trigger']] }), 0, 400),
        at(node('c.1', { inputs: ['in'] }), 1000, 0),
        at(node('d.1', { inputs: ['in', 'more', 'start'] }), 1000, 400),
        at(node('m.1', { dynamic: true }), 1000, 900)
      ],
      [
        edge('a.1', 'one', 'c.1', 'in'),
        edge('a.1', 'one', 'd.1', 'in'),
        edge('b.1', 'two', 'd.1', 'more'),
        edge('b.1', 'go', 'd.1', 'start')
      ]
    )
  );
}

function run(line: string) {
  const parsed = parseCommand(line);
  if (!parsed.ok) throw new Error(parsed.error);
  expect(validateCommand(parsed.command)).toBeNull();
  return executeCommand(parsed.command, createStoreCommandContext([], undefined, fd)!);
}

const now = () => JSON.parse(JSON.stringify(fd.workflow.current)) as Workflow;
const buses = () => describeBuses(now());
const wires = () =>
  now()
    .edges.map((e) => `${e.sourceHandle}>${e.targetHandle}`)
    .sort();

describe('bus create', () => {
  it('leaves stored buses it cannot read as they are, and says so', () => {
    open();
    const stored = 'from a later version';
    fd.workflow.initialize({
      ...now(),
      metadata: { ...now().metadata, buses: stored }
    } as unknown as Workflow);
    expect(run('bus create with a.1:one')).toMatchObject({
      ok: false,
      error: expect.stringContaining('metadata.buses cannot be read')
    });
    expect(run('bus put a.1:one on Data')).toMatchObject({
      ok: false,
      error: expect.stringContaining('metadata.buses cannot be read')
    });
    expect(now().metadata?.buses).toBe(stored);
  });

  it('draws a bus between the cards with the wires on it, in one undo step', () => {
    open();
    const before = now();
    const connections = wires();
    const result = run('bus create "Shared data" with a.1:one, b.1:two');
    expect(result).toMatchObject({
      ok: true,
      message: "Created bus 'Shared data' (bus) with 2 outputs and 3 wires.",
      data: { bus: { busId: 'bus', name: 'Shared data' } }
    });
    expect(buses()).toEqual([
      {
        busId: 'bus',
        name: 'Shared data',
        lines: [
          { line: 'one', from: 'a.1:one', to: ['c.1:in', 'd.1:in'] },
          { line: 'two', from: 'b.1:two', to: ['d.1:more'] }
        ],
        plugged: []
      }
    ]);
    expect(wires()).toEqual(connections);
    expect(now().nodes.map((n) => n.position)).toEqual(before.nodes.map((n) => n.position));
    const [[left, y], [right, end], ...more] = readBuses(now()).get('bus')!.path;
    // One level piece from the sources to the takers, between the two rows of cards.
    expect([end, more]).toEqual([y, []]);
    expect(right - left).toBeGreaterThan(600);
    for (const card of fromWorkflow(now().nodes, now().edges).cards) {
      expect(y < card.y || y > card.y + card.height).toBe(true);
    }

    run('undo');
    expect(now().edges).toEqual(before.edges);
    expect(now().metadata.buses).toBeUndefined();
    expect(fd.history.canUndo()).toBe(false);
  });

  it('takes one wire of an output, and names a second bus itself', () => {
    open();
    run('bus create with a.1:one to c.1:in');
    run('bus create with b.1:two>d.1:more');
    expect(buses().map(({ busId, name, lines }) => [busId, name, lines[0].to])).toEqual([
      ['bus', 'Bus', ['c.1:in']],
      ['bus_2', 'Bus 2', ['d.1:more']]
    ]);
    const paths = [...readBuses(now()).values()].map(({ path }) => JSON.stringify(path));
    expect(paths[0]).not.toBe(paths[1]);
  });

  it.each([
    ['bus create with b.1:go', 'INVALID_ARGUMENT', /only data goes on a bus/],
    ['bus create with a.1:nope', 'PORT_NOT_FOUND', /one, spare/],
    ['bus create with x.1:one', 'NODE_NOT_FOUND', /x\.1/],
    ['bus create with b.1:two>c.1:in', 'INVALID_CONNECTION', /Connect the two ports first/],
    ['bus create with nonsense', 'INVALID_ARGUMENT', /not a wire/]
  ])('refuses %s and changes nothing', (line, code, error) => {
    open();
    const result = run(line);
    expect(result).toMatchObject({ ok: false, code, error: expect.stringMatching(error) });
    expect(fd.history.canUndo()).toBe(false);
  });

  it('takes wires over from another bus', () => {
    open();
    run('bus create with b.1:two');
    expect(run('bus create with b.1:two')).toMatchObject({
      ok: true,
      message: expect.stringMatching(/with 1 output and 1 wire\. 1 wire came off bus 'Bus'\./)
    });
    expect(buses().map(({ lines }) => lines[0].to)).toEqual([[], ['d.1:more']]);
  });
});

describe('bus put and take', () => {
  it('puts wires on a bus by its name or id, and says when there is nothing to put', () => {
    open();
    run('bus create "Shared data" with b.1:two');
    expect(run('bus put a.1:one>c.1:in on shared data')).toMatchObject({
      message: "Put 1 wire on bus 'Shared data'."
    });
    expect(run('bus put a.1:one on bus')).toMatchObject({
      message: "Put 1 wire on bus 'Shared data'."
    });
    expect(run('bus put a.1:one on bus')).toMatchObject({
      ok: true,
      message: "Nothing to put on bus 'Shared data'."
    });
    expect(run('bus put a.1:one on other')).toMatchObject({
      ok: false,
      error: "Bus 'other' not found. The buses: bus (Shared data)."
    });
  });

  it('starts a line for an output that nothing takes yet', () => {
    open();
    run('bus create with b.1:two');
    run('bus put a.1:spare on bus');
    expect(buses()[0].lines).toContainEqual({ line: 'spare', from: 'a.1:spare', to: [] });
  });

  it('moves a wire from one bus to another, in one undo step', () => {
    open();
    run('bus create with b.1:two');
    run('bus create with a.1:one>c.1:in');
    const before = now();
    expect(run('bus put a.1:one>c.1:in on bus')).toMatchObject({
      message: "Put 1 wire on bus 'Bus'. 1 wire came off bus 'Bus 2'."
    });
    expect(now().edges).toEqual(before.edges);
    expect(buses().map(({ lines }) => lines.find(({ line }) => line === 'one')?.to)).toEqual([
      ['c.1:in'],
      []
    ]);
    fd.historyBindings.undo();
    expect(now().metadata.buses).toEqual(before.metadata.buses);
  });

  it('takes one wire off, or an output with its line', () => {
    open();
    const connections = wires();
    run('bus create with a.1:one, b.1:two');
    run('bus take a.1:one>c.1:in off');
    expect(buses()[0].lines[0].to).toEqual(['d.1:in']);
    run('bus take a.1:one off');
    expect(buses()[0].lines.map(({ line }) => line)).toEqual(['two']);
    expect(wires()).toEqual(connections);
    expect(run('bus take a.1:one off')).toMatchObject({ message: 'None of them is on a bus.' });
  });
});

describe('bus plug, rename, delete and list', () => {
  it('gives a node with dynamic inputs one input per line', () => {
    open();
    run('bus create with a.1:one, b.1:two');
    expect(run('bus plug bus into m.1')).toMatchObject({
      ok: true,
      message: "Plugged bus 'Bus' into m.1: 2 lines (inputs one, two)."
    });
    expect(buses()[0].plugged).toEqual(['m.1']);
    run('undo');
    expect(buses()[0].plugged).toEqual([]);
    expect(run('bus plug bus into c.1')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/takes no dynamic inputs/)
    });
  });

  it('renames and deletes a bus; its wires stay', () => {
    open();
    const connections = wires();
    run('bus create with a.1:one');
    run('bus rename bus to "Shared data"');
    expect(run('bus list')).toMatchObject({
      message: 'bus "Shared data"\n  a.1:one -> c.1:in, d.1:in'
    });
    run('bus delete Shared data');
    expect(run('bus')).toMatchObject({ message: 'No buses', data: { buses: [] } });
    expect(wires()).toEqual(connections);
    expect(now().metadata).not.toHaveProperty('buses');
  });

  it('refuses the name of another bus, however it is typed', () => {
    open();
    run('bus create Data with a.1:one');
    run('bus create Other with b.1:two');
    const before = now();
    expect(run('bus rename Other to " dATA "')).toMatchObject({
      ok: false,
      code: 'INVALID_ARGUMENT',
      error: 'There is already a bus "dATA".'
    });
    expect(now()).toEqual(before);
    // Its own name in other letters is no clash.
    expect(run('bus rename Other to OTHER').ok).toBe(true);
    expect(buses().map(({ name }) => name)).toEqual(['Data', 'OTHER']);
  });

  it('changes nothing on a locked workflow', () => {
    open();
    fd.workflow.setLocked(true);
    expect(run('bus create with a.1:one').ok).toBe(false);
  });
});

describe('other commands and buses', () => {
  it('list edges says which bus a wire is on', () => {
    open();
    run('bus create with a.1:one>c.1:in');
    const result = run('list edges');
    const rows = (result.ok && result.data && 'edges' in result.data && result.data.edges) || [];
    expect(rows.filter((row) => row.bus)).toMatchObject([
      { targetNodeId: 'c.1', bus: 'bus', line: 'one' }
    ]);
  });

  it('connect leaves the new wire off the bus and says how to put it there', () => {
    open();
    run('bus create with b.1:two');
    const result = run('connect b.1:two to c.1:in');
    expect(result).toMatchObject({
      message: expect.stringContaining('bus put b.1:two>c.1:in on bus')
    });
    expect(buses()[0].lines[0].to).toEqual(['d.1:more']);
    expect(run('bus put b.1:two>c.1:in on bus').ok).toBe(true);
    expect(buses()[0].lines[0].to).toHaveLength(2);
  });
});

describe('lists of wires', () => {
  it.each(['a.1:one,b.1:two', 'a.1:one, b.1:two', 'a.1:one b.1:two'])('takes "%s"', (list) => {
    open();
    expect(run(`bus create with ${list}`).ok).toBe(true);
    expect(buses()[0].lines.map(({ from }) => from)).toEqual(['a.1:one', 'b.1:two']);
  });

  it.each([
    'a.1:one > c.1:in b.1:two>d.1:more',
    'a.1:one -> c.1:in b.1:two → d.1:more',
    'a.1:one to c.1:in b.1:two to d.1:more',
    'a.1:one >  c.1:in  b.1:two  to  d.1:more'
  ])('keeps a wire written with spaces whole in "%s"', (list) => {
    const parsed = parseCommand(`bus take ${list} off`);
    expect(parsed.ok && parsed.command).toMatchObject({ type: 'bus_take_off' });
    expect(parsed.ok && (parsed.command as { wires: string[] }).wires).toHaveLength(2);
  });
});
