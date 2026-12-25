/**
 * Dragging a part of a drawn bus: an end, a straight piece or the point where a
 * wire meets it. Works out the shape to show; nothing is saved here.
 *
 * @module utils/bus/gesture
 */

import type { BusPoint, WorkflowBusPin } from '../../types/index.js';
import { drawBus, drawingFromEnd, endPath } from './drawing.js';
import { BUS_MIN_LENGTH, movePiece, nearestOnPath, pathLength } from './path.js';

export type BusGrab =
  /** The first (0) or last (1) end. */
  | { kind: 'end'; end: 0 | 1 }
  /** The straight piece from point `index` to the next. */
  | { kind: 'piece'; index: number }
  /** Where the wire of a port (or a node's cable) meets the bus. */
  | { kind: 'pin'; for: string };

export interface BusShape {
  path: BusPoint[];
  pins: WorkflowBusPin[];
}

/**
 * A drag of `shape` that began at `from` (flow coordinates). The returned
 * function takes where the pointer is now and gives the shape for it; a path
 * too short to keep gives the shape the drag began with.
 */
export function busDrag(
  shape: BusShape,
  grab: BusGrab,
  from: BusPoint
): (to: BusPoint) => BusShape {
  const { path, pins } = shape;
  const moved = (point: BusPoint, to: BusPoint): BusPoint => [
    point[0] + to[0] - from[0],
    point[1] + to[1] - from[1]
  ];

  if (grab.kind === 'pin') {
    const pinned = pins.find((pin) => pin.for === grab.for);
    const others = pins.filter((pin) => pin !== pinned);
    return (to) => ({
      path,
      pins: [...others, { ...pinned, for: grab.for, at: nearestOnPath(path, to).at }]
    });
  }

  if (grab.kind === 'piece') {
    return (to) => {
      const next = movePiece(path, grab.index, moved(path[grab.index], to));
      return next.length >= 2 && pathLength(next) >= BUS_MIN_LENGTH ? { path: next, pins } : shape;
    };
  }

  // An end goes on being drawn from where it is, so it turns corners by itself.
  const tip = path[grab.end === 0 ? 0 : path.length - 1];
  let drawing = drawingFromEnd(path, grab.end);
  return (to) => {
    drawing = drawBus(drawing, { type: 'drag', at: moved(tip, to) });
    const next = endPath(drawing, grab.end);
    return next ? { path: next, pins } : shape;
  };
}
