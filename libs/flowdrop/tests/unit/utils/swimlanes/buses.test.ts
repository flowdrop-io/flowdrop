import { describe, expect, it } from 'vitest';
import { dropCards } from '$lib/utils/swimlanes/cards.js';
import {
  moveSwimlanes,
  removeLane,
  reorderLane,
  resizeLane,
  resizeSwimlanes
} from '$lib/utils/swimlanes/edits.js';
import { previewAction } from '$lib/utils/swimlanes/gesture.js';
import type { BusPoint, Workflow } from '$lib/types/index.js';
import { lane, node, run, set, sizeOf, workflow } from './fixtures.js';

const bus = (path: BusPoint[], extra: object = {}) => ({ label: 'Bus', path, ...extra });

/** Lanes `a` (rows 40 to 240) and `b` (240 to 440), and a set `t` below from 500. */
function drawn(buses: Record<string, unknown>): Workflow {
  const document = workflow([node('a1', 140, 60), node('c1', 140, 560)], {
    s: set([lane('a', 200, ['a1']), lane('b', 200)]),
    t: set([lane('c', 200, ['c1'])], [0, 500])
  });
  return { ...document, metadata: { ...document.metadata!, buses: buses as never } };
}

const inA = () =>
  bus([
    [380, 100],
    [500, 100]
  ]);
const inB = () =>
  bus([
    [380, 300],
    [500, 300]
  ]);
const across = () =>
  bus([
    [400, 100],
    [400, 300]
  ]);
const outside = () =>
  bus([
    [400, 100],
    [900, 100]
  ]);
const all = () => drawn({ inA: inA(), inB: inB(), across: across(), outside: outside() });

const path = (document: Workflow, id: string) => document.metadata!.buses![id].path;
/** Where the first point of each bus went. */
const moved = (before: Workflow, after: Workflow) =>
  Object.fromEntries(
    Object.keys(before.metadata!.buses!).map((id) => {
      const [was, now] = [path(before, id)[0], path(after, id)[0]];
      return [id, [now[0] - was[0], now[1] - was[1]]];
    })
  );
const ids = { setId: 's', sizeOf };

describe('a bus moves with its lanes', () => {
  it('goes with the set it lies in', () => {
    const before = all();
    const after = run(moveSwimlanes, before, { ...ids, by: { x: 700, y: 20 } });
    expect(moved(before, after)).toEqual({
      inA: [700, 20],
      inB: [700, 20],
      across: [700, 20],
      outside: [0, 0]
    });
    expect(path(after, 'across')).toEqual([
      [1100, 120],
      [1100, 320]
    ]);
  });

  it('is shown moving while the set is dragged, also onto another set', () => {
    const before = all();
    for (const by of [
      { x: 700, y: 0 },
      { x: 0, y: 200 }
    ]) {
      const { workflow: shown } = previewAction(before, { kind: 'move', setId: 's', by }, sizeOf);
      expect(moved(before, shown).across).toEqual([by.x, by.y]);
    }
  });

  it('goes down with a set that a growing one pushes', () => {
    const before = drawn({
      below: bus([
        [380, 600],
        [500, 600]
      ])
    });
    const after = run(resizeLane, before, { ...ids, laneId: 'b', size: 300 });
    expect(moved(before, after)).toEqual({ below: [0, 80] });
  });

  it('goes with its lane when the lanes change places; one across them stays', () => {
    const before = all();
    const after = run(reorderLane, before, { ...ids, laneId: 'b', index: 0 });
    expect(moved(before, after)).toEqual({
      inA: [0, 200],
      inB: [0, -200],
      across: [0, 0],
      outside: [0, 0]
    });
  });

  it('goes down with its lane when a lane above grows', () => {
    const before = all();
    const after = run(resizeLane, before, { ...ids, laneId: 'a', size: 300 });
    expect(moved(before, after)).toEqual({
      inA: [0, 0],
      inB: [0, 100],
      across: [0, 0],
      outside: [0, 0]
    });
  });

  it('follows a lane that a dropped card grew', () => {
    const before = all();
    const after = run(dropCards, before, {
      moves: [{ id: 'a1', at: { x: 140, y: 180 } }],
      leadId: 'a1',
      sizeOf
    });
    expect(moved(before, after).inB).toEqual([0, 60]);
  });

  it('stays when a lane is removed or the set only gets longer', () => {
    const before = all();
    const removed = removeLane(before, { setId: 's', laneId: 'a' });
    expect(removed.metadata!.buses).toBe(before.metadata!.buses);
    const longer = run(resizeSwimlanes, before, { ...ids, length: 800 });
    expect(longer.metadata!.buses).toBe(before.metadata!.buses);
  });

  it('takes its pins and changes nothing else of it', () => {
    const lines = { x: { from: 'a1-output-x', to: ['c1-input-x'] } };
    const plugs = [{ node: 'c1', inputs: { x: 'c1-input-y' } }];
    const stored = bus(
      [
        [380, 100],
        [500, 100]
      ],
      {
        lines,
        plugs,
        pins: [{ for: 'a1', at: [420, 100], note: 'kept' }, 'unreadable'],
        later: { deep: true }
      }
    );
    const before = drawn({ one: stored, broken: { path: 'no' } });
    const after = run(moveSwimlanes, before, { ...ids, by: { x: 700, y: 40 } });
    expect(after.metadata!.buses!.one).toEqual({
      ...stored,
      path: [
        [1080, 140],
        [1200, 140]
      ],
      pins: [{ for: 'a1', at: [1120, 140], note: 'kept' }, 'unreadable']
    });
    expect(after.metadata!.buses!.one.lines).toBe(lines);
    expect(after.metadata!.buses!.one.plugs).toBe(plugs);
    expect(after.metadata!.buses!.broken).toBe(before.metadata!.buses!.broken);
  });
});
