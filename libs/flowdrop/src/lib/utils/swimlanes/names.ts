/**
 * Ids of lane sets and lanes. A new label is made with `busLabel`.
 *
 * @module utils/swimlanes/names
 */

import { unique } from '../bus/names.js';

/** A free set id. */
export function swimlanesId(taken: Iterable<string> = []): string {
  return unique('lanes', new Set(taken));
}

/** A free lane id within a set. */
export function laneId(taken: Iterable<string> = []): string {
  return unique('lane', new Set(taken));
}
