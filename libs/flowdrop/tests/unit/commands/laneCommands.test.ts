/**
 * Unit Test — the lane commands, and what the other commands do with lanes. Run
 * through the executor and a real store, so that "one undo step" is what a
 * person gets.
 */

import { describe, expect, it } from 'vitest';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { executeCommand } from '$lib/commands/executor.js';
import { parseCommand } from '$lib/commands/parser.js';
import { validateCommand } from '$lib/commands/validate.js';
import { describeLanes } from '$lib/commands/laneCommands.js';
import { describeCommand } from '$lib/webmcp/descriptors.js';
import { assistantWorkflowState } from '$lib/chat/workflowState.js';
import { isDocumentChange, isMutatingCommand } from '$lib/chat/commandClassifier.js';
import { layoutGraphOf } from '$lib/commands/busPaths.js';
import { centreOf, laneAt, overlaps, swimlanesBox } from '$lib/utils/swimlanes/geometry.js';
import { readSwimlanes } from '$lib/utils/swimlanes/read.js';
import type { Command, CommandResult } from '$lib/commands/types.js';
import type { Workflow, WorkflowEdge, WorkflowNode } from '$lib/types/index.js';
import {
  at,
  lane,
  lists,
  node as bare,
  set,
  stored,
  workflow
} from '../utils/swimlanes/fixtures.js';

const SIZE = { width: 200, height: 100 };
const TYPE = { ...bare('task', 0, 0).data.metadata, node_type_id: 'task', name: 'Task' };

/** A card with a port on each side. */
function node(id: string, x: number, y: number): WorkflowNode {
  const made = bare(id, x, y);
  made.data.metadata.node_type_id = 'task';
  const port = (name: string, type: 'input' | 'output') => ({
    id: name,
    name,
    type,
    dataType: 'string'
  });
  Object.assign(made.data.metadata, {
    inputs: [port('in', 'input')],
    outputs: [port('out', 'output')]
  });
  return made;
}

const wire = (source: string, target: string): WorkflowEdge => ({
  id: `${source}>${target}`,
  source,
  target,
  sourceHandle: `${source}-output-out`,
  targetHandle: `${target}-input-in`
});

/** Set `Chat` with lane `A` (a.1) over lane `B` (b.1), and `l.1` loose beside it. */
function chat(): Workflow {
  return {
    ...workflow([node('a.1', 140, 60), node('b.1', 140, 260), node('l.1', 900, 100)], {
      s: {
        ...set([{ ...lane('a', 200, ['a.1']), mood: 1 } as never, lane('b', 200, ['b.1'])]),
        color: 'red'
      }
    }),
    edges: [wire('a.1', 'b.1')]
  };
}

function plain(): Workflow {
  return {
    ...workflow([node('a.1', 100, 100), node('b.1', 400, 100), node('l.1', 700, 100)]),
    edges: [wire('a.1', 'b.1')]
  };
}

function open(document: Workflow) {
  const fd = createFlowDropInstance({ id: `lanes-${Math.random().toString(36).slice(2)}` });
  fd.workflow.initialize(document);
  const context = createStoreCommandContext([TYPE], undefined, fd)!;
  context.measureNode = () => SIZE;
  const now = () => fd.workflow.current!;
  return {
    fd,
    now,
    start: now(),
    run: (command: Command) => executeCommand(command, context),
    say: (line: string) => {
      const parsed = parseCommand(line);
      if (!parsed.ok) throw new Error(parsed.error);
      return executeCommand(parsed.command, context);
    },
    graph: () => layoutGraphOf(now(), context),
    undo: () => fd.historyBindings.undo()
  };
}

/** What a command says, refused or not. */
const said = (result: CommandResult) => (result.ok ? result.message : result.error);

const picture = (document: Workflow) => ({
  places: document.nodes.map((n) => [n.id, n.position.x, n.position.y]),
  lanes: document.metadata?.swimlanes ?? {}
});

/** Every listed card lies on its lane, sets are apart, and no loose card is on one. */
function expectSound(view: ReturnType<typeof open>): void {
  const document = view.now();
  const sets = readSwimlanes(document);
  const boxes = new Map(
    view.graph().cards.map((card) => {
      const { x, y } = document.nodes.find((n) => n.id === card.id)!.position;
      return [card.id, { left: x, top: y, right: x + card.width, bottom: y + card.height }];
    })
  );
  const listed = new Set<string>();
  for (const [setId, one] of sets) {
    for (const entry of one.lanes) {
      for (const id of entry.nodes) {
        expect(listed.has(id), `${id} is in one lane`).toBe(false);
        listed.add(id);
        expect(laneAt(sets, centreOf(boxes.get(id)!)), `${id} is in its lane`).toEqual({
          setId,
          laneId: entry.id
        });
      }
    }
    for (const [otherId, other] of sets) {
      if (otherId !== setId) {
        expect(overlaps(swimlanesBox(one), swimlanesBox(other)), 'sets overlap').toBe(false);
      }
    }
  }
  for (const [id, box] of boxes) {
    if (listed.has(id)) continue;
    for (const one of sets.values()) {
      expect(overlaps(box, swimlanesBox(one)), `${id} is on a set`).toBe(false);
    }
  }
}

describe('what the assistant is told', () => {
  it('names sets, lanes and their nodes, and no sizes or places', () => {
    expect(assistantWorkflowState(chat()).lanes).toEqual({
      sets: [
        {
          id: 's',
          name: 'Chat',
          lanes: [
            { id: 'a', name: 'A', nodes: ['a.1'] },
            { id: 'b', name: 'B', nodes: ['b.1'] }
          ]
        }
      ],
      inNoLane: ['l.1']
    });
  });

  it('has no lanes key without lanes', () => {
    expect(assistantWorkflowState(plain())).not.toHaveProperty('lanes');
    expect(describeLanes(plain())).toBeUndefined();
  });

  it('is what inspect "lanes" answers, in words and data', () => {
    const view = open(chat());
    const result = view.run({ type: 'lanes_list' });
    expect(said(result)).toBe('s "Chat"\n  "A": a.1\n  "B": b.1\nIn no lane: l.1');
    expect(result).toMatchObject({ data: { lanes: describeLanes(chat()) } });
    expect(said(open(plain()).run({ type: 'lanes_list' }))).toBe('This workflow has no lanes.');
    expect(isMutatingCommand('lanes_list')).toBe(false);
    expect(isDocumentChange({ type: 'set_lanes' })).toBe(true);
  });
});

describe('set_lanes', () => {
  const two = [
    { name: 'Sales', nodes: ['a.1', 'l.1'] },
    { name: 'Warehouse', nodes: ['b.1'] }
  ];

  it('makes a set where its nodes were, arranged, as one undo step', () => {
    const view = open(plain());
    const result = view.run({ type: 'set_lanes', name: 'Order', lanes: two });
    expect(said(result)).toBe(
      'Set "Order": Sales, Warehouse, with 3 nodes. a.1, l.1 are now in "Sales". b.1 is now in "Warehouse".'
    );
    expectSound(view);
    expect(view.now().edges).toBe(view.start.edges);
    expect(describeLanes(view.now())!.inNoLane).toEqual([]);
    view.undo();
    expect(picture(view.now())).toEqual(picture(view.start));
  });

  it('keeps the id and the unknown members of a lane that keeps its name', () => {
    const view = open(chat());
    view.run({
      type: 'set_lanes',
      name: 'chat',
      lanes: [
        { name: 'new', nodes: ['b.1'] },
        { name: 'a', nodes: ['a.1'] }
      ]
    });
    const now = stored(view.now())!;
    expect(now).toMatchObject({ color: 'red', label: 'Chat', at: [0, 0] });
    expect(now.lanes[1]).toMatchObject({ id: 'a', label: 'a', mood: 1 });
    expect(now.lanes[0].id).not.toBe('a');
    expectSound(view);
  });

  it('moves a node in from another set, and takes unlisted ones off the set', () => {
    const view = open(chat());
    view.run({ type: 'set_lanes', name: 'Other', lanes: [{ name: 'x', nodes: ['l.1'] }] });
    const result = view.run({
      type: 'set_lanes',
      name: 'Chat',
      lanes: [{ name: 'A', nodes: ['a.1', 'l.1'] }]
    });
    expect(said(result)).toContain('No longer in a lane: b.1.');
    expect(said(result)).toContain('l.1 is now in "A".');
    expect(said(result)).toContain('The set "Other" has no nodes in it now.');
    expectSound(view);
  });

  it('writes the port order the cards stand for, in the same undo step', () => {
    const two = node('a.1', 100, 100);
    const [out] = two.data.metadata.outputs;
    two.data.metadata.outputs = [out, { ...out, id: 'other', name: 'other' }];
    const document = {
      ...workflow([two, node('b.1', 500, 100), node('c.1', 500, 400)]),
      // The upper output feeds the lower lane.
      edges: [wire('a.1', 'c.1'), { ...wire('a.1', 'b.1'), sourceHandle: 'a.1-output-other' }]
    };
    const view = open(document);
    view.run({
      type: 'set_lanes',
      name: 'Order',
      lanes: [
        { name: 'From', nodes: ['a.1'] },
        { name: 'A', nodes: ['b.1'] },
        { name: 'B', nodes: ['c.1'] }
      ]
    });
    const card = view.graph().cards.find(({ id }) => id === 'a.1')!;
    expect(card.outputs.map(({ portId }) => portId)).toEqual(['other', 'out']);
    const once = view.now();
    expect(view.run({ type: 'beautify_layout' })).toMatchObject({ data: { changed: false } });
    expect(view.now()).toBe(once);

    view.undo();
    expect(view.now().nodes).toEqual(view.start.nodes);
    expect(view.now().metadata?.swimlanes).toBeUndefined();
  });

  it('removes the set with no lanes, and the cards stay', () => {
    const view = open(chat());
    const result = view.run({ type: 'set_lanes', name: 'Chat', lanes: [] });
    expect(said(result)).toBe(
      'Removed the lanes of "Chat". The nodes stay where they were. No longer in a lane: a.1, b.1.'
    );
    expect(view.now().metadata?.swimlanes).toBeUndefined();
    expect(view.now().nodes).toBe(view.start.nodes);
  });

  it('writes nothing when it changes nothing', () => {
    const view = open(plain());
    view.run({ type: 'set_lanes', name: 'Order', lanes: two });
    const after = view.now();
    const result = view.run({ type: 'set_lanes', name: 'Order', lanes: two });
    expect(said(result)).toBe('The lanes of "Order" are like that already.');
    expect(view.now()).toBe(after);
  });

  it('refuses double names, a node listed twice and unknown names', () => {
    const view = open(chat());
    const refused = (lanes: { name: string; nodes: string[] }[]) =>
      said(view.run({ type: 'set_lanes', name: 'Chat', lanes }));
    expect(
      refused([
        { name: 'A', nodes: [] },
        { name: 'a', nodes: [] }
      ])
    ).toBe('Two lanes are called "a".');
    expect(
      refused([
        { name: 'A', nodes: ['a.1'] },
        { name: 'B', nodes: ['a.1'] }
      ])
    ).toBe('a.1 is listed twice. A node is in one lane.');
    expect(refused([{ name: 'A', nodes: ['z.1'] }])).toContain('z.1');
    expect(said(view.run({ type: 'set_lanes', name: 'No', lanes: [] }))).toBe(
      'There is no set "No". The sets: Chat.'
    );
    expect(view.now()).toBe(view.start);
  });

  it('says that there are no lanes to remove', () => {
    expect(said(open(plain()).run({ type: 'set_lanes', name: 'No', lanes: [] }))).toBe(
      'There is no set "No". This workflow has no lanes.'
    );
  });

  it('refuses a locked editor', () => {
    const view = open(chat());
    view.fd.workflow.setLocked(true);
    expect(view.run({ type: 'set_lanes', name: 'Chat', lanes: [] })).toMatchObject({
      ok: false,
      code: 'LOCKED'
    });
    expect(view.run({ type: 'move_to_lane', nodeIds: ['a.1'], lane: null }).ok).toBe(false);
    expect(view.run({ type: 'lanes_list' }).ok).toBe(true);
  });
});

describe('move_to_lane', () => {
  it('moves by name, id or Set / Lane and says so, as one undo step', () => {
    for (const ref of ['b', 'B', 'Chat / B', 's / b']) {
      const view = open(chat());
      const result = view.run({ type: 'move_to_lane', nodeIds: ['a.1'], lane: ref });
      expect(said(result), ref).toBe('a.1 is now in "B".');
      expectSound(view);
      view.undo();
      expect(picture(view.now())).toEqual(picture(view.start));
    }
  });

  it('takes nodes out with null', () => {
    const view = open(chat());
    const result = view.run({ type: 'move_to_lane', nodeIds: ['a.1', 'b.1'], lane: null });
    expect(said(result)).toBe(
      'No longer in a lane: a.1, b.1. The set "Chat" has no nodes in it now.'
    );
    expectSound(view);
  });

  it('says when there is nothing to do, and names the lanes when refusing', () => {
    const view = open(chat());
    expect(said(view.run({ type: 'move_to_lane', nodeIds: ['a.1'], lane: 'A' }))).toBe(
      'a.1 is in "A" already.'
    );
    expect(said(view.run({ type: 'move_to_lane', nodeIds: ['l.1'], lane: null }))).toBe(
      'None of them is in a lane.'
    );
    expect(said(view.run({ type: 'move_to_lane', nodeIds: ['a.1'], lane: 'C' }))).toBe(
      'There is no lane "C". The lanes: A, B.'
    );
    expect(view.now()).toBe(view.start);
  });

  it('asks which when two sets have a lane of that name', () => {
    const view = open(chat());
    view.run({ type: 'set_lanes', name: 'Other', lanes: [{ name: 'A', nodes: ['l.1'] }] });
    expect(said(view.run({ type: 'move_to_lane', nodeIds: ['b.1'], lane: 'A' }))).toBe(
      'More than one lane is "A". Say which: Chat / A, Other / A.'
    );
    const result = view.run({ type: 'move_to_lane', nodeIds: ['b.1'], lane: 'Other / A' });
    expect(said(result)).toContain('b.1 is now in "Other / A".');
    expectSound(view);
  });
});

describe('the commands that move or add nodes', () => {
  it('add_node with a lane puts the node there, as one undo step', () => {
    const view = open(chat());
    const result = view.run({ type: 'add_node', nodeTypeId: 'task', lane: 'B' });
    expect(said(result)).toBe('Added Task as task.1. task.1 is now in "B".');
    expectSound(view);
    view.undo();
    expect(picture(view.now())).toEqual(picture(view.start));
  });

  it('add_node without one stays clear of the lanes and says so', () => {
    const view = open({ ...chat(), nodes: [node('a.1', 140, 60), node('b.1', 140, 260)] });
    const result = view.run({ type: 'add_node', nodeTypeId: 'task' });
    expect(said(result)).toBe('Added Task as task.1. It is in no lane.');
    expectSound(view);
  });

  it('add_node at a position on a lane joins it', () => {
    const view = open(chat());
    const result = view.run({ type: 'add_node', nodeTypeId: 'task', position: { x: 380, y: 280 } });
    expect(said(result)).toBe('Added Task as task.1. task.1 is now in "B".');
    expectSound(view);
  });

  it('add_node with an unknown lane adds nothing', () => {
    const view = open(chat());
    expect(view.run({ type: 'add_node', nodeTypeId: 'task', lane: 'C' }).ok).toBe(false);
    expect(view.now()).toBe(view.start);
    expect(open(plain()).run({ type: 'add_node', nodeTypeId: 'task', lane: 'C' }).ok).toBe(false);
  });

  it('move_node settles like a drag, as one undo step', () => {
    const view = open(chat());
    const result = view.run({ type: 'move_node', nodeId: 'a.1', position: { x: 900, y: 600 } });
    expect(said(result)).toContain('No longer in a lane: a.1.');
    expect(lists(view.now())).toEqual([[], ['b.1']]);
    expectSound(view);
    view.undo();
    expect(picture(view.now())).toEqual(picture(view.start));
  });

  it('duplicate settles the copy and says which lane it is in', () => {
    const view = open(chat());
    const result = view.run({ type: 'duplicate_node', nodeId: 'a.1' });
    expect(said(result)).toContain('task.1 is now in "A".');
    expectSound(view);
    view.undo();
    expect(picture(view.now())).toEqual(picture(view.start));
  });

  it('say what changed and leave out the list of all lanes', () => {
    const commands: Command[] = [
      { type: 'add_node', nodeTypeId: 'task', lane: 'B' },
      { type: 'move_node', nodeId: 'a.1', position: { x: 900, y: 600 } },
      { type: 'duplicate_node', nodeId: 'a.1' },
      { type: 'swap_node', nodeId: 'a.1', newTypeId: 'task' }
    ];
    for (const command of commands) {
      const result = open(chat()).run(command);
      expect(result.ok, `${command.type}: ${said(result)}`).toBe(true);
      expect(JSON.stringify(result), command.type).not.toContain('inNoLane');
    }
  });

  it('answers as before without lanes', () => {
    const view = open(plain());
    expect(said(view.run({ type: 'add_node', nodeTypeId: 'task' }))).toBe('Added Task as task.1');
    expect(at(view.now(), 'task.1')).toEqual([950, 100]);
    const moved = view.run({ type: 'move_node', nodeId: 'a.1', position: { x: 5, y: 5 } });
    expect(moved).toEqual({ ok: true, message: 'Moved a.1 to (5, 5)' });
  });
});

describe('the Console', () => {
  it('previews a tidy of a lane with --dry-run', () => {
    expect(parseCommand('lanes tidy "Order handling" / "Sales" --dry-run')).toMatchObject({
      ok: true,
      command: { type: 'lanes_tidy', target: 'Order handling / Sales', dryRun: true }
    });
    // Inside quotes it is part of the name.
    expect(parseCommand('lanes tidy "A --dry-run"')).toMatchObject({
      command: { type: 'lanes_tidy', target: 'A --dry-run' }
    });
    const view = open(chat());
    const dry = view.say('lanes tidy "A" --dry-run');
    expect(said(dry)).toContain('would change size');
    expect(view.now()).toBe(view.start);
    const real = view.say('lanes tidy "A"');
    expect(dry.ok && dry.data).toEqual(real.ok && real.data);
    expect(view.now()).not.toBe(view.start);

    const command = { type: 'lanes_tidy', target: 'A', dryRun: true } as const;
    expect(validateCommand(command)).toBeNull();
    expect(isDocumentChange(command)).toBe(false);
    expect(describeCommand(command)).toBe('Preview tidy of "A"');
  });

  it('reads every lanes line', () => {
    const cases: [string, Command][] = [
      ['lanes', { type: 'lanes_list' }],
      ['lanes list', { type: 'lanes_list' }],
      [
        'lanes set "Order handling" with "Sales": a.1, b.1; "Finance and accounting":; Shop: l.1',
        {
          type: 'set_lanes',
          name: 'Order handling',
          lanes: [
            { name: 'Sales', nodes: ['a.1', 'b.1'] },
            { name: 'Finance and accounting', nodes: [] },
            { name: 'Shop', nodes: ['l.1'] }
          ]
        }
      ],
      [
        'lanes put a.1, b.1 in Chat / "B"',
        { type: 'move_to_lane', nodeIds: ['a.1', 'b.1'], lane: 'Chat / B' }
      ],
      ['lanes take a.1 out', { type: 'move_to_lane', nodeIds: ['a.1'], lane: null }],
      [
        'lanes rename "Order handling" to Orders',
        { type: 'lanes_rename', target: 'Order handling', name: 'Orders' }
      ],
      ['lanes remove B', { type: 'lanes_remove', target: 'B' }],
      ['lanes tidy Chat', { type: 'lanes_tidy', target: 'Chat' }]
    ];
    for (const [line, command] of cases) {
      expect(parseCommand(line), line).toMatchObject({ ok: true, command });
      expect(validateCommand(command), line).toBeNull();
    }
    expect(parseCommand('lanes set "x" with a.1').ok).toBe(false);
  });

  it('renames a lane and a set, and refuses a name that is taken', () => {
    const view = open(chat());
    expect(said(view.say('lanes rename A to Sales'))).toBe('Renamed lane "A" to "Sales".');
    expect(said(view.say('lanes rename Chat to Talk'))).toBe('Renamed set "Chat" to "Talk".');
    expect(said(view.say('lanes rename Sales to b'))).toBe('There is already a lane "b".');
    expect(describeLanes(view.now())!.sets[0]).toMatchObject({ name: 'Talk' });
  });

  it('removes a lane, whose nodes go to the neighbour, and then the set', () => {
    const view = open(chat());
    expect(said(view.say('lanes remove A'))).toBe('Removed lane "A". a.1 is now in "B".');
    expect(said(view.say('lanes remove Chat'))).toBe(
      'Removed the lanes of "Chat". The nodes stay where they were. No longer in a lane: a.1, b.1.'
    );
    expect(view.now().edges).toBe(view.start.edges);
  });

  it('tidies one lane or set', () => {
    const view = open(chat());
    expect(view.say('lanes tidy Chat').ok).toBe(true);
    expectSound(view);
    expect(said(view.say('lanes tidy C'))).toContain('There is no lane "C".');
  });
});

describe('random commands', () => {
  it('keep lists and places agreeing, leave the edges, and undo to the start', () => {
    for (const seed of [1, 2, 3, 4]) {
      let state = seed;
      const int = (below: number) => (state = (state * 48271) % 2147483647) % below;
      const names = Array.from({ length: 8 }, (_, i) => `n.${i + 1}`);
      const view = open({
        ...workflow(names.map((id, i) => node(id, (i % 4) * 300, Math.floor(i / 4) * 220))),
        edges: [wire('n.1', 'n.2'), wire('n.2', 'n.5')]
      });
      const pick = () => {
        const ids = view.now().nodes.map((n) => n.id);
        return ids[int(ids.length)];
      };
      const laneRef = () => ['L0', 'L1', 'S0 / L2', 'S1 / L0'][int(4)];
      const some = () => [...new Set(Array.from({ length: 1 + int(4) }, pick))];
      const step = (): Command => {
        const [name, target] = [`S${int(3)}`, int(2) ? laneRef() : `S${int(3)}`];
        const steps: (() => Command)[] = [
          () => {
            const ids = some();
            const lanes = Array.from({ length: int(4) }, (_, i) => ({
              name: `L${i}`,
              nodes: ids.filter((_, n) => n % 3 === i)
            }));
            return { type: 'set_lanes', name, lanes };
          },
          () => ({ type: 'move_to_lane', nodeIds: some(), lane: int(3) ? laneRef() : null }),
          () => ({ type: 'add_node', nodeTypeId: 'task', ...(int(2) && { lane: laneRef() }) }),
          () => ({
            type: 'move_node',
            nodeId: pick(),
            position: { x: int(80) * 20, y: int(80) * 20 }
          }),
          () => ({ type: 'duplicate_node', nodeId: pick() }),
          () => ({ type: 'lanes_rename', target, name: `L${int(3)}x` }),
          () => ({ type: 'lanes_remove', target }),
          () => ({ type: 'lanes_tidy', target })
        ];
        // Half of them say whole sets, so that there is something to work on.
        return steps[int(2) ? 0 : int(steps.length)]();
      };
      let written = 0;
      for (let i = 0; i < 40; i++) {
        const before = view.now();
        const command = step();
        const result = view.run(command);
        if (view.now() !== before) written++;
        else if (!result.ok) continue;
        expect(view.now().edges, command.type).toBe(view.start.edges);
        expectSound(view);
      }
      expect(written).toBeGreaterThan(10);
      for (let i = 0; i < written; i++) view.undo();
      expect(picture(view.now())).toEqual(picture(view.start));
      expect(view.now().nodes).toHaveLength(8);
    }
  });
});

describe('long and quoted lines', () => {
  const parse = (line: string) => parseCommand(line);
  const quickly = (line: string) => {
    const from = performance.now();
    const result = parse(line);
    // Linear work: far under this even on a busy machine.
    expect(performance.now() - from).toBeLessThan(500);
    return result;
  };
  const many = Array.from({ length: 100 }, (_, i) => `lane ${i}: a.${i}`).join('; ');

  it('reads 100 lanes, and refuses a mistyped end at once', () => {
    const good = quickly(`lanes set "x" with ${many};`);
    expect(good).toMatchObject({ ok: true, command: { type: 'set_lanes' } });
    expect(good.ok && good.command.type === 'set_lanes' && good.command.lanes).toHaveLength(100);
    expect(quickly(`lanes set "x" with ${many}; x`).ok).toBe(false);
    expect(quickly(`lanes set "x" with ${many};;`).ok).toBe(false);
    expect(parse('lanes set "x" with ').ok).toBe(false);
  });

  it('takes long runs of spaces at once', () => {
    const gap = ' '.repeat(50_000);
    expect(quickly(`lanes set x with${gap}x`).ok).toBe(false);
    for (const verb of ['put a', 'take a', 'rename a']) {
      expect(quickly(`lanes ${verb}${gap}x`).ok).toBe(false);
    }
    expect(quickly(`lanes put a${gap}in${gap}b`).ok).toBe(true);
  });

  it('keeps a slash inside quotes in the name', () => {
    const ref = (line: string) => {
      const result = parse(line);
      return result.ok && 'lane' in result.command ? result.command.lane : null;
    };
    expect(ref('lanes put a.1 in "Pick / Pack"')).toBe('Pick / Pack');
    expect(ref('lanes put a.1 in Order / "Pick / Pack"')).toBe('Order / Pick / Pack');
    expect(ref('lanes put a.1 in "A / B" / "C"')).toBe('A / B / C');
  });

  it('moves to a lane whose quoted name has a slash', () => {
    const view = open(chat());
    view.run({ type: 'lanes_rename', target: 'B', name: 'Pick / Pack' });
    const result = parse('lanes put a.1 in "Pick / Pack"');
    expect(result.ok).toBe(true);
    if (result.ok) expect(view.run(result.command).ok).toBe(true);
  });
});

describe('what set_lanes takes away', () => {
  it('is said before and after', () => {
    const view = open(chat());
    const command = {
      type: 'set_lanes' as const,
      name: 'Chat',
      lanes: [{ name: 'A', nodes: ['a.1', 'b.1'] }]
    };
    expect(describeCommand(command)).toBe(
      'Set the lanes of "Chat" (a lane not listed is removed). A: a.1, b.1'
    );
    expect(said(view.run(command))).toContain('Removed lane "B".');
  });

  it('is not said when every lane stays', () => {
    const view = open(chat());
    const result = view.run({
      type: 'set_lanes',
      name: 'Chat',
      lanes: [
        { name: 'B', nodes: ['b.1'] },
        { name: 'A', nodes: [] }
      ]
    });
    expect(said(result)).not.toContain('Removed lane');
  });
});

describe('lanes without a label', () => {
  const unnamed = () => {
    const document = chat();
    const set = (
      document.metadata!.swimlanes as Record<string, { label: string; lanes: { label: string }[] }>
    ).s;
    set.label = '';
    return { document, set };
  };

  it('go by the name the canvas shows, when one has it', () => {
    const { document } = unnamed();
    const view = open(document);
    const result = view.run({ type: 'lanes_rename', target: 'Lanes', name: 'Order' });
    expect(said(result)).toContain('Order');
    expect(view.run({ type: 'move_to_lane', nodeIds: ['b.1'], lane: 'A' }).ok).toBe(true);
  });

  it('find a lone unnamed lane by "Lane", and name the ids when two read so', () => {
    const { document, set } = unnamed();
    set.lanes[1].label = '';
    const view = open(document);
    expect(view.run({ type: 'move_to_lane', nodeIds: ['a.1'], lane: 'Lane' }).ok).toBe(true);
    set.lanes[0].label = '';
    const both = open(document);
    expect(said(both.run({ type: 'move_to_lane', nodeIds: ['a.1'], lane: 'Lane' }))).toContain(
      'More than one lane is "Lane". Say which: s / a, s / b.'
    );
  });
});

describe('set_lanes and buses', () => {
  it('takes the bus of each lane that stays along with it', () => {
    const document = chat();
    // A bus inside lane `b`, the lower one.
    document.metadata!.buses = {
      bus: {
        label: 'Bus',
        path: [
          [380, 280],
          [500, 280]
        ]
      }
    } as never;
    (document.metadata!.swimlanes as Record<string, { lanes: unknown[] }>).s.lanes.push({
      id: 'c',
      label: 'C',
      size: 200,
      nodes: []
    });
    const view = open(document);
    view.run({
      type: 'set_lanes',
      name: 'Chat',
      lanes: [
        { name: 'B', nodes: ['b.1'] },
        { name: 'C', nodes: [] }
      ]
    });
    const [lane] = view.now().metadata!.swimlanes!.s.lanes;
    expect(lane.id).toBe('b');
    const node = view.now().nodes.find((one) => one.id === 'b.1')!;
    const was = document.nodes.find((one) => one.id === 'b.1')!;
    const [[, y]] = view.now().metadata!.buses!.bus.path;
    // As far below the node as before.
    expect(y - node.position.y).toBe(280 - was.position.y);
  });
});

describe('clear --all with lanes and buses', () => {
  const drawn = () => {
    const document = chat();
    document.metadata!.buses = {
      bus: {
        label: 'Bus',
        path: [
          [380, 280],
          [500, 280]
        ]
      }
    } as never;
    return document;
  };

  it('leaves neither, and one undo brings everything back', () => {
    const view = open(drawn());
    const result = view.say('clear --all');
    expect(said(result)).toContain('removed the lanes and the buses');
    expect(view.now().nodes).toEqual([]);
    expect(view.now().metadata?.swimlanes).toBeUndefined();
    expect(view.now().metadata?.buses).toBeUndefined();
    view.undo();
    expect(picture(view.now())).toEqual(picture(view.start));
    expect(view.now().metadata?.buses).toEqual(view.start.metadata?.buses);
    expect(view.now().edges).toEqual(view.start.edges);
    expect(view.fd.history.canUndo()).toBe(false);
  });

  it('removes lanes of a workflow without nodes', () => {
    const view = open(workflow([], { s: set([lane('a', 200)]) }));
    expect(said(view.say('clear --all'))).toContain('removed the lanes');
    expect(view.now().metadata?.swimlanes).toBeUndefined();
  });

  it('plain clear keeps the lanes, emptied', () => {
    const view = open(drawn());
    view.say('clear');
    expect(lists(view.now())).toEqual([[], []]);
    expect(view.now().metadata?.buses).toBeDefined();
  });
});

describe('beautify_layout with a lanes target', () => {
  const tidy = (lanes: unknown, more: object = {}) =>
    ({ type: 'beautify_layout', lanes, ...more }) as Command;

  it.each([
    ['text', 'a'],
    ['an empty list', []],
    ['a list', ['a']],
    ['null', null],
    ['no set id', {}],
    ['a lane id that is no text', { setId: 's', laneId: 1 }]
  ])('refuses %s', (_, lanes) => {
    const view = open(chat());
    expect(validateCommand(tidy(lanes))).toContain('"lanes" must be');
    expect(view.run(tidy(lanes))).toMatchObject({ ok: false, code: 'INVALID_ARGUMENT' });
    expect(view.now()).toBe(view.start);
  });

  it.each([
    [{ setId: 'nope' }, 'There is no set of lanes "nope".'],
    [{ setId: 's', laneId: 'nope' }, 'The set "s" has no lane "nope".']
  ])('refuses the unknown %o', (lanes, message) => {
    const view = open(chat());
    expect(said(view.run(tidy(lanes)))).toBe(message);
    expect(view.now()).toBe(view.start);
  });

  it('refuses nodeIds beside lanes, as one of them would be ignored', () => {
    const view = open(chat());
    const result = view.run(tidy({ setId: 's' }, { nodeIds: ['l.1'] }));
    expect(said(result)).toBe('Give nodeIds or lanes, not both.');
  });

  it('takes a set and a lane that are there', () => {
    const view = open(chat());
    expect(validateCommand(tidy({ setId: 's', laneId: 'a' }))).toBeNull();
    expect(view.run(tidy({ setId: 's', laneId: 'a' })).ok).toBe(true);
    expect(view.run(tidy({ setId: 's' })).ok).toBe(true);
  });
});

describe('add_node with a lane and a position', () => {
  const add = (position: { x: number; y: number }) =>
    ({ type: 'add_node', nodeTypeId: 'task', lane: 'B', position }) as const;

  it('keeps a position inside the lane', () => {
    const view = open(chat());
    const result = view.run(add({ x: 400, y: 300 }));
    expect(result).toMatchObject({ ok: true, data: { position: { x: 400, y: 300 } } });
    expect(said(result)).not.toContain('position');
    expect(lists(view.now())![1]).toContain('task.1');
    expectSound(view);
    view.undo();
    expect(picture(view.now())).toEqual(picture(view.start));
  });

  it('puts the node in the lane and says so when the position is outside it', () => {
    const view = open(chat());
    const result = view.run(add({ x: 400, y: 2000 }));
    const { x, y } = view.now().nodes.at(-1)!.position;
    expect(y).toBeLessThan(440);
    expect(said(result)).toContain(
      `The position (400, 2000) is outside that lane, so it was placed in it at (${x}, ${y}).`
    );
    expect(result).toMatchObject({ data: { position: { x, y } } });
    expectSound(view);
  });

  it('says so when a position inside the lane had to be shifted', () => {
    const view = open(chat());
    // On top of b.1.
    const result = view.run(add({ x: 140, y: 260 }));
    const { x, y } = view.now().nodes.at(-1)!.position;
    expect([x, y]).not.toEqual([140, 260]);
    expect(said(result)).toContain(
      `There was no room at (140, 260), so it was placed at (${x}, ${y}).`
    );
    expectSound(view);
  });
});
