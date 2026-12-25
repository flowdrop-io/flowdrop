/**
 * A bus from the keyboard: the parts "Reshape" goes through and what an arrow
 * does to each, and how far the view must move to keep a spot on screen. Pure.
 *
 * @module utils/bus/keyboard
 */

import type { BusPoint } from '../../types/index.js';
import type { BusShape } from './gesture.js';
import { BUS_GRID, BUS_MIN_LENGTH, movePiece, nearestOnPath, pathLength, stepEnd } from './path.js';

/** Grid steps an arrow moves with Shift held. */
export const BUS_BIG_STEP = 5;

export type ReshapePart =
  /** The first (0) or last (1) end. */
  | { kind: 'end'; end: 0 | 1 }
  /** The straight piece from point `index` to the next. */
  | { kind: 'piece'; index: number }
  /** Where the wire of a port (or a node's cable) meets the bus. */
  | { kind: 'wire'; for: string };

/**
 * The parts in the order Tab goes through them. `wires` are the ports (and
 * nodes) with a wire to the bus; a port with two wires is one part, as its pin
 * is.
 */
export function reshapeParts(path: readonly BusPoint[], wires: readonly string[]): ReshapePart[] {
  return [
    { kind: 'end', end: 0 },
    ...path.slice(1).map((_, index): ReshapePart => ({ kind: 'piece', index })),
    { kind: 'end', end: 1 },
    ...[...new Set(wires)].map((port): ReshapePart => ({ kind: 'wire', for: port }))
  ];
}

function samePart(a: ReshapePart, b: ReshapePart): boolean {
  if (a.kind === 'end') return b.kind === 'end' && a.end === b.end;
  if (a.kind === 'piece') return b.kind === 'piece' && a.index === b.index;
  return b.kind === 'wire' && a.for === b.for;
}

/** The part `by` places on from `part`, round and round. */
export function cyclePart(parts: ReshapePart[], part: ReshapePart, by: 1 | -1): ReshapePart {
  const at = parts.findIndex((candidate) => samePart(candidate, part));
  return parts[(Math.max(0, at) + by + parts.length) % parts.length];
}

/** An arrow key, as grid steps. Null for any other key. */
export function arrowStep(key: string, big: boolean): [dx: number, dy: number] | null {
  const n = big ? BUS_BIG_STEP : 1;
  if (key === 'ArrowLeft') return [-n, 0];
  if (key === 'ArrowRight') return [n, 0];
  if (key === 'ArrowUp') return [0, -n];
  return key === 'ArrowDown' ? [0, n] : null;
}

/**
 * The shape after one arrow on a part, and the part to go on with (a piece's
 * index changes when pieces join). `meets` is where a wire meets the bus now.
 * A step that would leave no bus, or that the part cannot take, changes nothing.
 */
export function stepShape(
  shape: BusShape,
  part: ReshapePart,
  [dx, dy]: [number, number],
  meets?: BusPoint
): { shape: BusShape; part: ReshapePart } {
  const { path, pins } = shape;
  const same = { shape, part };
  const by = (point: BusPoint): BusPoint => [point[0] + dx * BUS_GRID, point[1] + dy * BUS_GRID];

  if (part.kind === 'end') {
    const next = stepEnd(path, part.end, dx, dy);
    return next === path ? same : { shape: { path: next, pins }, part };
  }

  if (part.kind === 'piece') {
    const next = movePiece(path, part.index, by(path[part.index]));
    if (next === path || next.length < 2 || pathLength(next) < BUS_MIN_LENGTH) return same;
    const index = Math.min(part.index, next.length - 2);
    return { shape: { path: next, pins }, part: { kind: 'piece', index } };
  }

  const pinned = pins.find((pin) => pin.for === part.for);
  const from = pinned?.at ?? meets;
  if (!from) return same;
  const at = nearestOnPath(path, by(nearestOnPath(path, from).at)).at;
  return {
    shape: {
      path,
      pins: [...pins.filter((pin) => pin !== pinned), { ...pinned, for: part.for, at }]
    },
    part
  };
}

/**
 * How far to move the view (screen px) so that `spot`, measured from the
 * canvas's top-left corner, is at least `margin` inside it.
 */
export function viewShift(
  spot: { x: number; y: number },
  canvas: { width: number; height: number },
  margin = 80
): { x: number; y: number } {
  const shift = (value: number, size: number) => {
    const inside = Math.min(margin, size / 2);
    return value < inside ? inside - value : value > size - inside ? size - inside - value : 0;
  };
  return { x: shift(spot.x, canvas.width), y: shift(spot.y, canvas.height) };
}
