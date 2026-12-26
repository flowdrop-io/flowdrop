/**
 * Unit Test — the layout commands on a workflow with drawn lanes. Run through the
 * executor and a real store, so that "one undo step" is what a person gets.
 */

import { describe, it, expect } from 'vitest';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { executeCommand } from '$lib/commands/executor.js';
import { brokenLanes } from '$lib/layout/laneTidy.js';
import { setBox } from '$lib/layout/swimlanes.js';
import { laneSetsOf } from '$lib/commands/laneLayout.js';
import { layoutGraphOf } from '$lib/commands/busPaths.js';
import { MAX_SWEEP_CARDS } from '$lib/layout/index.js';
import type { Command } from '$lib/commands/types.js';
import type { Workflow, WorkflowEdge, WorkflowNode } from '$lib/types/index.js';
import {
  at,
  lane,
  lists,
  node as bare,
  set,
  sizes,
  stored,
  workflow
} from '../utils/swimlanes/fixtures.js';
import { overlaps } from '$lib/utils/swimlanes/geometry.js';

const SIZE = { width: 200, height: 100 };

/** A card with a port on each side. */
function node(id: string, x: number, y: number): WorkflowNode {
  const made = bare(id, x, y);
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

function wired(nodes: WorkflowNode[], edges: WorkflowEdge[], swimlanes?: unknown): Workflow {
  return { ...workflow(nodes, swimlanes), edges };
}

function open(document: Workflow) {
  const fd = createFlowDropInstance({ id: `lanes-${Math.random().toString(36).slice(2)}` });
  fd.workflow.initialize(document);
  const context = createStoreCommandContext([], undefined, fd)!;
  context.measureNode = () => SIZE;
  const now = () => fd.workflow.current!;
  return {
    fd,
    context,
    now,
    start: now(),
    run: (command: Command) => executeCommand(command, context),
    graph: () => layoutGraphOf(now(), context),
    broken: () => brokenLanes(layoutGraphOf(now(), context), laneSetsOf(now())),
    undoOnce: () => {
      fd.historyBindings.undo();
      return now();
    }
  };
}

const places = (document: Workflow) =>
  Object.fromEntries(document.nodes.map((n) => [n.id, [n.position.x, n.position.y]]));

const tidy: Command = { type: 'beautify_layout' };

/** `a1` has fallen out of lane `a`, onto the card of lane `b`. */
function fallen(): Workflow {
  return wired(
    [node('a1', 140, 260), node('b1', 140, 260), node('l1', 900, 100)],
    [wire('a1', 'b1')],
    { s: { ...set([lane('a', 200, ['a1']), lane('b', 200, ['b1'])]), color: 'red' } }
  );
}

/** Nothing to improve, much room to spare. */
function roomy(): Workflow {
  return wired([node('a1', 140, 60), node('b1', 140, 460)], [], {
    s: set([lane('a', 400, ['a1']), lane('b', 400, ['b1'])], [0, 0], 900)
  });
}

describe('tidy up with lanes', () => {
  it('brings a card back into its lane, as one undo step', () => {
    const view = open(fallen());
    const result = view.run(tidy);
    expect(result).toMatchObject({ ok: true, data: { changed: true } });
    expect(view.broken()).toBe(false);
    expect(lists(view.now())).toEqual([['a1'], ['b1']]);
    expect(view.now().edges).toBe(view.start.edges);
    expect(stored(view.now())).toMatchObject({ color: 'red' });
    const after = places(view.now());
    const undone = view.undoOnce();
    expect(places(undone)).toEqual(places(view.start));
    expect(stored(undone)).toEqual(stored(view.start));
    view.fd.historyBindings.redo();
    expect(places(view.now())).toEqual(after);
  });

  it('gives a node that feeds a lane from outside no column in the lane', () => {
    const view = open(
      wired(
        [node('l1', -400, 60), node('a1', 160, 260), node('c1', 160, 260), node('b1', 640, 260)],
        // `c1` starts a chain of its own inside the lanes.
        [wire('l1', 'a1'), wire('c1', 'b1')],
        { s: set([lane('a', 200, ['a1']), lane('b', 200, ['c1', 'b1'])], [0, 0], 900) }
      )
    );
    view.run(tidy);
    // Still the first column of the lanes, not one column further right.
    expect(at(view.now(), 'a1')![0]).toBeLessThanOrEqual(160);
    expect(at(view.now(), 'l1')![0]).toBe(-400);
  });

  it('only shrinks the lanes when it finds nothing better, the cards as they are', () => {
    const view = open(roomy());
    const result = view.run(tidy);
    expect(result).toMatchObject({ ok: true, data: { changed: true, lanesResized: true } });
    expect(result.ok && result.message).toContain('lanes changed size');
    expect(sizes(view.now())).toEqual([140, 140]);
    expect(stored(view.now())!.length).toBe(360);
    // The lane below moves up with its card.
    expect(at(view.now(), 'a1')).toEqual([140, 60]);
    expect(at(view.now(), 'b1')).toEqual([140, 200]);
  });

  it('moves what lay below a shortened set up by as much', () => {
    // Loose below, wholly beside, and a second set further down.
    const view = open(
      wired(
        [node('a1', 140, 60), node('l1', 140, 700), node('l2', 1400, 700), node('b1', 140, 960)],
        [],
        {
          s: set([lane('a', 500, ['a1'])], [0, 0], 900),
          t: set([lane('b', 160, ['b1'])], [0, 900], 360)
        }
      )
    );
    view.run(tidy);
    // The first set lost 360 of its height.
    expect(sizes(view.now())).toEqual([140]);
    expect(at(view.now(), 'l1')).toEqual([140, 340]);
    expect(at(view.now(), 'l2')).toEqual([1400, 700]);
    expect(stored(view.now(), 't')!.at).toEqual([0, 540]);
    expect(at(view.now(), 'b1')).toEqual([140, 600]);
    expect(view.broken()).toBe(false);
    const once = view.now();
    view.run(tidy);
    expect(view.now()).toBe(once);
  });

  it('moves a card up only as far as it keeps its air', () => {
    // The card beside the set keeps the one below it from coming all the way up.
    const view = open(
      wired([node('a1', 140, 60), node('n', 800, 400), node('l1', 640, 700)], [], {
        s: set([lane('a', 600, ['a1'])], [0, 0], 700)
      })
    );
    view.run(tidy);
    expect(sizes(view.now())).toEqual([140]);
    expect(at(view.now(), 'l1')![1]).toBeGreaterThanOrEqual(220);
    expect(view.broken()).toBe(false);
    const n = at(view.now(), 'n')!;
    const l1 = at(view.now(), 'l1')!;
    expect(Math.abs(n[1] - l1[1]) >= 100 || Math.abs(n[0] - l1[0]) >= 200).toBe(true);
  });

  it('changes nothing the second time', () => {
    for (const document of [fallen(), roomy()]) {
      const view = open(document);
      view.run(tidy);
      const once = view.now();
      expect(view.run(tidy)).toMatchObject({ ok: true, data: { changed: false } });
      expect(view.now()).toBe(once);
    }
  });

  it('changes nothing in a dry run, and says what the real run says', () => {
    const view = open(roomy());
    const dry = view.run({ type: 'beautify_layout', dryRun: true });
    expect(view.now()).toBe(view.start);
    const real = view.run(tidy);
    expect(dry.ok && real.ok && dry.data).toEqual(real.ok && real.data);
    expect(dry.ok && dry.message).toContain('would move');
    expect(dry.ok && dry.message).toContain('lanes would change size');
  });

  it('takes a bus down with its lane', () => {
    const document = roomy();
    document.metadata!.buses = {
      bus: {
        label: 'b',
        path: [
          [180, 600],
          [320, 600]
        ],
        lines: [],
        plugs: [],
        pins: []
      }
    } as never;
    const view = open(document);
    view.run(tidy);
    const path = (view.now().metadata!.buses as Record<string, { path: number[][] }>).bus.path;
    expect(path).toEqual([
      [180, 340],
      [320, 340]
    ]);
  });

  it('refuses too many cards', () => {
    const nodes = Array.from({ length: MAX_SWEEP_CARDS + 1 }, (_, i) =>
      node(`a${i}`, 140 + i * 240, 60)
    );
    const view = open(
      wired(nodes, [], {
        s: set(
          [
            lane(
              'a',
              200,
              nodes.map((n) => n.id)
            )
          ],
          [0, 0],
          200000
        )
      })
    );
    expect(view.run(tidy)).toMatchObject({ ok: false, code: 'TOO_LARGE' });
  });
});

/** Two cards to a lane, each pair crooked; `a` has two wired, `b` two wired. */
function crooked(): Workflow {
  return wired(
    [
      node('a1', 140, 60),
      node('a2', 640, 140),
      node('b1', 143, 363),
      node('b2', 643, 443),
      node('l1', 1200, 100)
    ],
    [wire('a1', 'a2'), wire('b1', 'b2')],
    { s: set([lane('a', 300, ['a1', 'a2']), lane('b', 300, ['b1', 'b2'])], [0, 0], 1000) }
  );
}

describe('tidy some of the cards or lanes', () => {
  it('a selection: those cards, within their lanes, which keep their size', () => {
    const view = open(crooked());
    expect(view.run({ type: 'beautify_layout', nodeIds: ['a1', 'a2'] })).toMatchObject({
      ok: true,
      data: { changed: true }
    });
    expect(places(view.now()).b1).toEqual(places(view.start).b1);
    expect(places(view.now()).b2).toEqual(places(view.start).b2);
    expect(places(view.now()).l1).toEqual(places(view.start).l1);
    expect(sizes(view.now())).toEqual([300, 300]);
    expect(lists(view.now())).toEqual(lists(view.start));
    expect(view.broken()).toBe(false);
  });

  it('one lane: its cards to the top, the lane to their height, those below up', () => {
    const view = open(crooked());
    view.run({ type: 'beautify_layout', lanes: { setId: 's', laneId: 'a' } });
    const [a, b] = sizes(view.now())!;
    expect(a).toBeLessThan(300);
    expect(b).toBe(300);
    expect(stored(view.now())!.length).toBe(1000);
    // The other lane keeps its arrangement and only moves up.
    const by = 300 - a;
    expect(at(view.now(), 'b1')).toEqual([143, 363 - by]);
    expect(at(view.now(), 'b2')).toEqual([643, 443 - by]);
    expect(at(view.now(), 'a1')![1]).toBe(60);
    expect(view.broken()).toBe(false);
  });

  it('all lanes of a set: both fitted, and the length', () => {
    const view = open(crooked());
    view.run({ type: 'beautify_layout', lanes: { setId: 's' } });
    for (const size of sizes(view.now())!) expect(size).toBeLessThan(300);
    expect(stored(view.now())!.length).toBeLessThan(1000);
    expect(lists(view.now())).toEqual(lists(view.start));
    expect(places(view.now()).l1).toEqual(places(view.start).l1);
    expect(view.broken()).toBe(false);
  });

  it('one card stays in its lane', () => {
    // Wired to a card far below: level with it would be outside the lane.
    const view = open(
      wired([node('a1', 140, 60), node('b1', 600, 500)], [wire('a1', 'b1')], {
        s: set([lane('a', 200, ['a1']), lane('b', 400, ['b1'])], [0, 0], 900)
      })
    );
    const result = view.run({ type: 'beautify_node', nodeId: 'b1' });
    expect(result.ok).toBe(true);
    expect(view.broken()).toBe(false);
    expect(result.ok && result.message).toContain('out of its lane');
  });
});

describe('auto layout with lanes', () => {
  it('places everything anew, lanes too, as one undo step', () => {
    const view = open(fallen());
    const result = view.run({ type: 'auto_layout' });
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.message).toContain('lanes changed size');
    expect(view.broken()).toBe(false);
    expect(lists(view.now())).toEqual([['a1'], ['b1']]);
    expect(view.now().edges).toBe(view.start.edges);
    const undone = view.undoOnce();
    expect(places(undone)).toEqual(places(view.start));
    expect(stored(undone)).toEqual(stored(view.start));
  });

  it('cannot go top to bottom', () => {
    const view = open(fallen());
    const result = view.run({ type: 'auto_layout', direction: 'vertical' });
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARGUMENT' });
    expect(result.ok === false && result.error).toContain('lanes are rows');
    expect(view.now()).toBe(view.start);
  });
});

/** A drawing as a person makes it: cards in their lanes, none on another. */
function drawing(seed: number): Workflow {
  let state = seed;
  const int = (below: number) => (state = (state * 48271) % 2147483647) % below;
  const nodes: WorkflowNode[] = [];
  const lanes = Array.from({ length: 1 + int(3) }, (_, i) => lane(`l${i}`, 0));
  let top = 40;
  for (const entry of lanes) {
    const columns = 1 + int(4);
    let rows = 1;
    for (let column = 0; column < columns; column++) {
      const stack = 1 + int(2);
      rows = Math.max(rows, stack);
      for (let row = 0; row < stack; row++) {
        const id = `n${nodes.length}`;
        nodes.push(node(id, 140 + column * 260 + int(3) * 20, top + 20 + row * 160 + int(3) * 20));
        entry.nodes.push(id);
      }
    }
    entry.size = rows * 160 + 80 + int(5) * 20;
    top += entry.size;
  }
  for (let i = 0, loose = int(3); i < loose; i++) {
    nodes.push(node(`n${nodes.length}`, 140 + i * 260, top + 60));
  }
  const edges = nodes.flatMap((to, i) => (i && int(3) ? [wire(nodes[int(i)].id, to.id)] : []));
  return wired(nodes, edges, { s: set(lanes, [0, 0], 1300) });
}

describe('random drawings', () => {
  it('every layout keeps each card in its lane and off the others, and settles at once', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const commands: Command[] = [
        tidy,
        { type: 'auto_layout' },
        { type: 'beautify_layout', lanes: { setId: 's', laneId: 'l0' } },
        { type: 'beautify_layout', lanes: { setId: 's' } },
        { type: 'beautify_layout', nodeIds: ['n0', 'n1', 'n2', 'n3'] }
      ];
      for (const command of commands) {
        const label = `seed ${seed}, ${JSON.stringify(command)}`;
        const view = open(drawing(seed));
        expect(view.broken(), `${label}: the start`).toBe(false);
        view.run(command);
        expect(view.broken(), label).toBe(false);
        expect(lists(view.now()), label).toEqual(lists(view.start));
        expect(view.now().edges, label).toBe(view.start.edges);
        const boxes = laneSetsOf(view.now()).map(setBox);
        expect(boxes.some((a, i) => boxes.slice(i + 1).some((b) => overlaps(a, b)))).toBe(false);
        const once = view.now();
        if (command.type === 'auto_layout') continue;
        view.run(command);
        expect(places(view.now()), `${label}: again`).toEqual(places(once));
        expect(stored(view.now()), `${label}: again`).toEqual(stored(once));
      }
    }
  }, 30_000);

  it('one tidy up of many cards, some loose beside the lanes, leaves nothing for a second', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const view = open(besideLanes(seed, 36));
      view.run(tidy);
      const once = view.now();
      view.run(tidy);
      expect(places(view.now()), `seed ${seed}`).toEqual(places(once));
      expect(stored(view.now()), `seed ${seed}`).toEqual(stored(once));
    }
  }, 30_000);

  it('auto layout ends with a tidy up, so a tidy right after it changes nothing', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const view = open(drawing(seed));
      view.run({ type: 'auto_layout' });
      const auto = view.now();
      view.run(tidy);
      expect(places(view.now()), `seed ${seed}`).toEqual(places(auto));
      expect(stored(view.now()), `seed ${seed}`).toEqual(stored(auto));
    }
  }, 30_000);

  it('auto layout with its tidy up is one undo step, with lanes and without', () => {
    const plain = (seed: number) => {
      const { metadata, ...rest } = drawing(seed);
      const { swimlanes: _lanes, ...others } = metadata!;
      return { ...rest, metadata: others } as Workflow;
    };
    for (const document of [drawing(3), plain(3)]) {
      const view = open(document);
      view.run({ type: 'auto_layout' });
      expect(places(view.now())).not.toEqual(places(view.start));
      expect(places(view.undoOnce())).toEqual(places(view.start));
    }
  });
});

/** `count` cards in five lanes, wired at random, every card anywhere. */
function scattered(count: number): Workflow {
  let state = 7;
  const int = (below: number) => (state = (state * 48271) % 2147483647) % below;
  const nodes = Array.from({ length: count }, (_, i) => node(`n${i}`, int(count * 40), int(1000)));
  const lanes = Array.from({ length: 5 }, (_, l) =>
    lane(
      `l${l}`,
      200,
      nodes.filter((_, i) => i % 5 === l).map((n) => n.id)
    )
  );
  const edges = nodes.slice(1).map((to, i) => wire(nodes[int(i + 1)].id, to.id));
  return wired(nodes, edges, { s: set(lanes, [0, 0], count * 40 + 400) });
}

/** `count` cards, every third loose left of the three lanes, the others in them, wired at random. */
function besideLanes(seed: number, count: number): Workflow {
  let state = seed;
  const int = (below: number) => (state = (state * 48271) % 2147483647) % below;
  const lanes = Array.from({ length: 3 }, (_, l) => lane(`l${l}`, 400, []));
  let inside = 0;
  const nodes = Array.from({ length: count }, (_, i) => {
    if (i % 3 === 0) return node(`n${i}`, -600 + int(3) * 240, int(12) * 110);
    const l = inside % 3;
    const column = Math.floor(inside++ / 3);
    lanes[l].nodes.push(`n${i}`);
    const y = l * 400 + 40 + Math.floor(column / 6) * 130;
    return node(`n${i}`, 140 + (column % 6) * 260 + int(40), y + int(40));
  });
  const edges = nodes.slice(1).map((to, i) => wire(nodes[int(i + 1)].id, to.id));
  return wired(nodes, edges, { s: set(lanes, [0, 0], 1800) });
}

function timed(name: string, run: () => unknown): void {
  const began = performance.now();
  run();
  console.info(`${name}: ${Math.round(performance.now() - began)} ms`);
}

describe('large drawings', () => {
  it('auto layout places 500 cards in lanes', () => {
    const view = open(scattered(500));
    timed('auto layout, 500 cards', () => view.run({ type: 'auto_layout' }));
    expect(view.broken()).toBe(false);
  }, 30_000);

  it('tidy up at its limit, every card out of place', () => {
    const view = open(scattered(MAX_SWEEP_CARDS));
    timed('tidy up, 120 cards', () => expect(view.run(tidy)).toMatchObject({ ok: true }));
    expect(view.broken()).toBe(false);
  }, 30_000);

  it('one lane of 500 cards is tidied by itself', () => {
    const view = open(scattered(500));
    view.run({ type: 'auto_layout' });
    const lanes = { setId: 's', laneId: 'l0' };
    timed('tidy this lane, 100 of 500 cards', () =>
      expect(view.run({ type: 'beautify_layout', lanes })).toMatchObject({ ok: true })
    );
    expect(view.broken()).toBe(false);
  }, 30_000);
});

describe('a lane with any id', () => {
  it('is laid out anew even when its id is that of the lane under the others', () => {
    const view = open(
      wired(
        [node('a1', 140, 60), node('m1', 900, 100), node('b1', 140, 260)],
        // `m1` is fed by the lanes and feeds them: it goes under them.
        [wire('a1', 'm1'), wire('m1', 'b1')],
        { s: set([lane('/under', 200, ['a1']), lane('b', 200, ['b1'])]) }
      )
    );
    expect(view.run({ type: 'auto_layout' }).ok).toBe(true);
    expect(lists(view.now())).toEqual([['a1'], ['b1']]);
    expect(view.broken()).toBe(false);
  });
});
