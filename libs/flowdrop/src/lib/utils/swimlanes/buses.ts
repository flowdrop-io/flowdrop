/**
 * A bus drawn inside a set, or inside one of its lanes, moves along with it.
 * Only its path and pins change. A bus that reaches outside stays.
 *
 * @module utils/swimlanes/buses
 */

import type { Box } from '../../layout/arrange.js';
import type { BusPoint, Workflow, WorkflowSwimlanes } from '../../types/index.js';
import { isPin, readBuses, storedBuses, storedList } from '../bus/read.js';
import { patchBus, putBus } from '../bus/write.js';
import { laneBoxes, swimlanesBox, type Point } from './geometry.js';

type Sets = ReadonlyMap<string, WorkflowSwimlanes>;

/** How far a path goes: with the one lane it lies in, else with its set. */
function travel(path: readonly BusPoint[], before: Sets, after: Sets): Point | null {
  for (const [setId, was] of before) {
    const all = swimlanesBox(was);
    const inSet = ([x, y]: BusPoint) =>
      x >= all.left && x <= all.right && y >= all.top && y <= all.bottom;
    const now = after.get(setId);
    if (!now || !path.every(inSet)) continue;
    // The line between two lanes belongs to the lower one, as for cards.
    const inRow = (row: Box) => path.every(([, y]) => y >= row.top && y < row.bottom);
    const rows = laneBoxes(was);
    // A removed lane moves nothing: the one that takes its room grows over it.
    const lane =
      now.lanes.length < was.lanes.length
        ? undefined
        : was.lanes.find(({ id }) => inRow(rows.get(id)!));
    const moved = lane && laneBoxes(now).get(lane.id);
    return {
      x: now.at[0] - was.at[0],
      y: moved ? moved.top - rows.get(lane.id)!.top : now.at[1] - was.at[1]
    };
  }
  return null;
}

/** The workflow with the buses moved as their sets and lanes did from `before` to `after`. */
export function followSets(workflow: Workflow, before: Sets, after: Sets): Workflow {
  let result = workflow;
  for (const [id, bus] of readBuses(workflow)) {
    const by = travel(bus.path, before, after);
    if (!by || (!by.x && !by.y)) continue;
    const shift = ([x, y]: BusPoint): BusPoint => [x + by.x, y + by.y];
    const stored = storedBuses(workflow)[id];
    const pins = storedList(stored, 'pins').map((pin) =>
      isPin(pin) ? { ...pin, at: shift(pin.at) } : pin
    );
    const patch = { path: bus.path.map(shift), ...(pins.length > 0 && { pins }) };
    result = putBus(result, id, patchBus(stored, patch));
  }
  return result;
}
