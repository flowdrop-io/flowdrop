/**
 * `layout auto` with a drawn bus: it moves the cards and draws the bus anew
 * around them, in one undo step.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { executeCommand } from '$lib/commands/executor.js';
import { parseCommand } from '$lib/commands/parser.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { fromWorkflow } from '$lib/layout/index.js';
import {
  createFlowDropInstance,
  type FlowDropInstance
} from '$lib/stores/instanceContainer.svelte.js';
import { addBus, addBusLine, reshapeBus, takeBusLine } from '$lib/utils/bus/edits.js';
import { readBuses } from '$lib/utils/bus/read.js';
import type { BusPoint, Workflow, WorkflowNode } from '$lib/types/index.js';
import { edge, node, workflow } from '../utils/bus/fixtures.js';

let fd: FlowDropInstance;
afterEach(() => fd.destroy());

function arrange(start: Workflow, line = 'layout auto'): Workflow {
  fd = createFlowDropInstance({ id: 'auto-bus' });
  fd.workflow.initialize(structuredClone(start));
  return again(line);
}

function again(line = 'layout auto'): Workflow {
  const parsed = parseCommand(line);
  if (!parsed.ok) throw new Error(parsed.error);
  const result = executeCommand(parsed.command, createStoreCommandContext([], undefined, fd)!);
  expect(result.ok).toBe(true);
  return JSON.parse(JSON.stringify(fd.workflow.current)) as Workflow;
}

const paths = (w: Workflow) => [...readBuses(w).values()].map(({ path }) => path);
const at = (w: Workflow, id: string) => w.nodes.find((n) => n.id === id)!.position;

/** The cards a bus runs through or along. */
function onBus(w: Workflow): string[] {
  return fromWorkflow(w.nodes, w.edges)
    .cards.filter((c) =>
      paths(w).some((path) =>
        path.slice(1).some((to, i) => {
          const from = path[i];
          return (
            Math.min(from[0], to[0]) <= c.x + c.width &&
            Math.max(from[0], to[0]) >= c.x &&
            Math.min(from[1], to[1]) <= c.y + c.height &&
            Math.max(from[1], to[1]) >= c.y
          );
        })
      )
    )
    .map((c) => c.id);
}

const PATH: BusPoint[] = [
  [5000, 5000],
  [5000, 5400]
];

/** Sources a and b, takers c and d, everything through one bus. */
function sample(): Workflow {
  let w = workflow([
    node('a', { outputs: ['one'] }),
    node('b', { outputs: ['two'] }),
    node('c', { inputs: ['in'], outputs: ['out'] }),
    node('d', { inputs: ['in', 'more'] })
  ]);
  w = addBus(w, { busId: 'bus', label: 'Bus', path: PATH });
  w = addBusLine(w, { busId: 'bus', nodeId: 'a', portId: 'one' });
  w = addBusLine(w, { busId: 'bus', nodeId: 'b', portId: 'two' });
  w = takeBusLine(w, { busId: 'bus', line: 'one', nodeId: 'c', portId: 'in' });
  w = takeBusLine(w, { busId: 'bus', line: 'two', nodeId: 'd', portId: 'in' });
  return { ...w, edges: [...w.edges, edge('c', 'out', 'd', 'more')] };
}

describe('layout auto with a bus', () => {
  it('draws the bus between the cards it joins and drops its pins, in one undo step', () => {
    const start = reshapeBus(sample(), {
      busId: 'bus',
      pins: [{ for: 'a-output-one', at: [5000, 5100] }]
    });
    const done = arrange(start);
    const [path] = paths(done);
    expect(onBus(done)).toEqual([]);
    expect(Math.min(...path.map(([x]) => x))).toBeGreaterThan(at(done, 'a').x);
    expect(Math.max(...path.map(([x]) => x))).toBeLessThan(at(done, 'd').x);
    expect([...readBuses(done).values()][0].pins).toEqual([]);
    expect(done.edges).toHaveLength(3);

    createStoreCommandContext([], undefined, fd)!.dispatch.undo();
    expect(paths(fd.workflow.current!)).toEqual([PATH]);
    expect(fd.workflow.current!.nodes.map((n) => n.position)).toEqual(
      start.nodes.map((n) => n.position)
    );
    expect(fd.history.canUndo()).toBe(false);
  });

  it('puts everything that only feeds others on the left', () => {
    const done = arrange(sample());
    expect(at(done, 'a').x).toBe(at(done, 'b').x);
    expect(at(done, 'b').x).toBeLessThan(at(done, 'c').x);
    expect(at(done, 'c').x).toBeLessThan(at(done, 'd').x);
  });

  it('puts a bus with nothing on it under the cards', () => {
    const empty = addBus(workflow(sample().nodes), { busId: 'bus', label: 'Bus', path: PATH });
    const done = arrange(empty);
    expect(onBus(done)).toEqual([]);
    expect(paths(done)[0][0][1]).toBeLessThan(1500);
  });

  it('works for a vertical layout too', () => {
    expect(onBus(arrange(sample(), 'layout auto --direction vertical'))).toEqual([]);
  });

  // Ten at a time: all forty in one test come close to the time limit on a busy machine.
  it.each([1, 11, 21, 31])(
    'keeps the buses off the cards and off each other in seeded workflows from %i',
    (first) => {
      // mulberry32, so every run arranges the same graphs.
      const random = (seed: number) => () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const bad: string[] = [];
      for (let seed = first; seed < first + 10; seed++) {
        const next = random(seed);
        const int = (n: number) => Math.floor(next() * n);
        const nodes: WorkflowNode[] = Array.from({ length: 5 + int(8) }, (_, i) => ({
          ...node(`n${i}`, { inputs: ['a', 'b', 'c'], outputs: ['x', 'y'] }),
          position: { x: int(60) * 20, y: int(40) * 20 }
        }));
        let w = workflow(nodes);
        const buses = 1 + int(3);
        for (let k = 0; k < buses; k++)
          w = addBus(w, { busId: `b${k}`, label: `B${k}`, path: PATH });
        for (let i = 1; i < nodes.length; i++) {
          const [from, out] = [`n${int(i)}`, next() < 0.5 ? 'x' : 'y'];
          const input = ['a', 'b', 'c'][int(3)];
          const busId = `b${int(buses)}`;
          const wired = addBusLine(w, { busId, nodeId: from, portId: out });
          const line = Object.entries(readBuses(wired).get(busId)!.lines).find(
            ([, { from: handle }]) => handle === `${from}-output-${out}`
          )?.[0];
          w =
            line && next() < 0.7
              ? takeBusLine(wired, { busId, line, nodeId: `n${i}`, portId: input })
              : { ...w, edges: [...w.edges, edge(from, out, `n${i}`, input)] };
        }
        const done = arrange(w);
        if (onBus(done).length) bad.push(`${seed}: on ${onBus(done)}`);
        // Two buses never share a stretch.
        const all = paths(done);
        const pieces = all.map((path) => path.slice(1).map((to, i) => [path[i], to] as const));
        pieces.forEach((mine, a) =>
          pieces.slice(a + 1).forEach((theirs) => {
            for (const [p, q] of mine)
              for (const [r, s] of theirs)
                for (const axis of [0, 1]) {
                  const along = 1 - axis;
                  if (p[axis] !== q[axis] || r[axis] !== s[axis] || p[axis] !== r[axis]) continue;
                  const low = Math.max(Math.min(p[along], q[along]), Math.min(r[along], s[along]));
                  const high = Math.min(Math.max(p[along], q[along]), Math.max(r[along], s[along]));
                  if (high > low) bad.push(`${seed}: shared`);
                }
          })
        );
        // The same cards get the same bus.
        const twice = again();
        const stayed = done.nodes.every(
          (n) => at(twice, n.id).x === n.position.x && at(twice, n.id).y === n.position.y
        );
        if (stayed && JSON.stringify(paths(twice)) !== JSON.stringify(all))
          bad.push(`${seed}: redrawn`);
        fd.destroy();
      }
      expect(bad).toEqual([]);
    }
  );
});
