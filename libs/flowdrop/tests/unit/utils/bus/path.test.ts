import { describe, expect, it } from 'vitest';
import {
  EMPTY_DRAWING,
  drawBus,
  drawingFromEnd,
  endPath,
  finishDrawing,
  type BusDrawing,
  type BusDrawingAction
} from '$lib/utils/bus/drawing.js';
import { movePiece, nearestOnPath, pathLength, stepEnd, tidyPath } from '$lib/utils/bus/path.js';
import { routeBus, type BusEndpoint } from '$lib/utils/bus/route.js';
import type { BusPoint } from '$lib/types/index.js';

const run = (actions: BusDrawingAction[], state: BusDrawing = EMPTY_DRAWING) =>
  actions.reduce(drawBus, state);
const dragThrough = (...points: BusPoint[]): BusDrawingAction[] =>
  points.map((at) => ({ type: 'drag', at }));

/** Points every `step` pixels along straight legs, as a pointer would report them. */
function stroke(...corners: BusPoint[]): BusPoint[] {
  const result: BusPoint[] = [];
  for (let i = 1; i < corners.length; i++) {
    const [a, b] = [corners[i - 1], corners[i]];
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6);
    for (let k = 1; k <= steps; k++) {
      result.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
    }
  }
  return result;
}

const L: BusPoint[] = [
  [0, 0],
  [0, 200],
  [300, 200]
];

describe('path', () => {
  it('tidies repeated and straight-through points', () => {
    expect(
      tidyPath([
        [0, 0],
        [0, 0],
        [0, 50],
        [0, 100],
        [40, 100],
        [20, 100]
      ])
    ).toEqual([
      [0, 0],
      [0, 100],
      [20, 100]
    ]);
    expect(pathLength(L)).toBe(500);
  });

  it('finds the nearest spot, on the grid and on the path', () => {
    expect(nearestOnPath(L, [14, 63])).toEqual({
      at: [0, 60],
      distance: 14,
      vertical: true,
      index: 0
    });
    expect(nearestOnPath(L, [999, 190])).toMatchObject({
      at: [300, 200],
      vertical: false,
      index: 1
    });
  });

  it('moves a piece sideways', () => {
    expect(movePiece(L, 0, [52, 80])).toEqual([
      [50, 0],
      [50, 200],
      [300, 200]
    ]);
    expect(movePiece(L, 1, [10, 260])).toEqual([
      [0, 0],
      [0, 260],
      [300, 260]
    ]);
    expect(movePiece(L, 0, [1, 80])).toBe(L);
    expect(movePiece(L, 5, [1, 80])).toBe(L);
  });

  it('moves either end with arrow steps', () => {
    expect(stepEnd(L, 1, 2, 0).at(-1)).toEqual([320, 200]);
    expect(stepEnd(L, 1, 0, -1)).toEqual([...L, [300, 190]]);
    expect(stepEnd(L, 0, 0, -1)[0]).toEqual([0, -10]);
    expect(stepEnd(L, 0, -1, 0)[0]).toEqual([-10, 0]);
    const short: BusPoint[] = [
      [0, 0],
      [40, 0]
    ];
    expect(stepEnd(short, 1, -1, 0)).toBe(short);
  });
});

describe('drawing', () => {
  it('makes corners by itself while dragging', () => {
    const state = run([
      { type: 'press', at: [2, 1] },
      ...dragThrough(...stroke([0, 0], [0, 200], [300, 205])),
      { type: 'release' }
    ]);
    expect(finishDrawing(state.points)).toEqual(L);
  });

  it('takes a corner away when the drag goes back to it', () => {
    const state = run([
      { type: 'press', at: [0, 0] },
      ...dragThrough(...stroke([0, 0], [0, 200], [60, 200], [0, 200], [0, 300])),
      { type: 'release' }
    ]);
    expect(finishDrawing(state.points)).toEqual([
      [0, 0],
      [0, 300]
    ]);
  });

  it('places corners by clicking, straight along the longer axis', () => {
    const state = run([
      { type: 'click', at: [0, 0] },
      { type: 'hover', at: [12, 150] },
      { type: 'click', at: [12, 200] },
      { type: 'click', at: [300, 214] }
    ]);
    expect(state.points).toEqual(L);
    expect(state.cursor).toBeNull();
  });

  it('draws with arrow steps', () => {
    const state = run([
      { type: 'step', dx: 1, dy: 0 },
      { type: 'click', at: [0, 0] },
      { type: 'step', dx: 0, dy: 20 },
      { type: 'step', dx: 30, dy: 0 },
      { type: 'step', dx: 2, dy: 0 },
      { type: 'step', dx: -2, dy: 0 }
    ]);
    expect(finishDrawing(state.points)).toEqual(L);
  });

  it('keeps nothing that is too short', () => {
    expect(finishDrawing([[0, 0]])).toBeNull();
    expect(
      finishDrawing([
        [0, 0],
        [30, 0]
      ])
    ).toBeNull();
  });

  it('goes on from either end', () => {
    for (const end of [0, 1] as const) {
      const from = end === 1 ? L[2] : L[0];
      const to: BusPoint = end === 1 ? [400, 200] : [0, -100];
      const state = run(dragThrough(...stroke(from, to)), drawingFromEnd(L, end));
      const path = endPath(state, end)!;
      expect(path).toEqual(end === 1 ? [L[0], L[1], to] : [to, L[1], L[2]]);
    }
  });
});

describe('routing', () => {
  const bus: BusPoint[] = [
    [200, 0],
    [200, 400]
  ];
  const source: BusEndpoint = { key: 'a', nodeId: 'a', port: [100, 50], direction: 'output' };

  it('goes straight to the bus', () => {
    expect(routeBus(bus, [source]).get('a')).toEqual({
      at: [200, 50],
      points: [
        [100, 50],
        [200, 50]
      ]
    });
  });

  it('goes around a card in the way', () => {
    const card = { nodeId: 'x', x: 130, y: 30, width: 40, height: 40 };
    const route = routeBus(bus, [source], [card]).get('a')!;
    expect(route.at[1]).not.toBe(50);
    expect(route.points.length).toBeGreaterThan(2);
  });

  it('keeps a pinned wire at its pin, on the path', () => {
    const route = routeBus(bus, [{ ...source, pin: [260, 300] }]).get('a')!;
    expect(route.at).toEqual([200, 300]);
    expect(route.points[0]).toEqual([100, 50]);
  });

  it('keeps the wires of a card off its cable', () => {
    // A level bus below the card: the cable and the wires all go left and down.
    const level: BusPoint[] = [
      [0, 400],
      [600, 400]
    ];
    const at = (key: string, y: number, cable?: true): BusEndpoint => ({
      key,
      nodeId: 'm',
      port: [300, y],
      direction: 'input',
      ...(cable && { cable })
    });
    const ends = [at('a', 60), at('b', 100), at('c', 140), at('plug', 20, true)];
    const card = { nodeId: 'm', x: 300, y: 0, width: 200, height: 180 };
    const routes = routeBus(level, ends, [card]);
    const down = routes.get('plug')!.at[0];
    for (const key of ['a', 'b', 'c']) {
      const xs = routes.get(key)!.points.map(([x]) => x);
      expect(Math.min(...xs)).toBeGreaterThan(down + 9);
    }
  });

  it('gives every endpoint a route', () => {
    const ends: BusEndpoint[] = [
      source,
      { key: 'b', nodeId: 'b', port: [400, 100], direction: 'input' },
      { key: 'c', nodeId: 'c', port: [100, 500], direction: 'input', cable: true }
    ];
    expect([...routeBus(bus, ends).keys()].sort()).toEqual(['a', 'b', 'c']);
  });
});
