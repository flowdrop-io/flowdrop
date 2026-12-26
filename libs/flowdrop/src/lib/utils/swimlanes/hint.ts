/**
 * What a card drag shows about the lanes: the lane that would take the cards and
 * the words for it.
 *
 * @module utils/swimlanes/hint
 */

import type { Box } from '../../layout/arrange.js';
import type { Workflow } from '../../types/index.js';
import { previewDrop, type Drop } from './cards.js';
import { laneBoxes } from './geometry.js';
import { laneName } from './names.js';
import { readSwimlanes } from './read.js';

export interface DropHint {
  /** The lane to light, when the cards would go to one. */
  lane: Box | null;
  text: string;
}

/** Null when no card would change lanes. */
export function dropHint(
  workflow: Workflow,
  args: Drop,
  messages: {
    unnamed: string;
    unnamedLane: string;
    out: string;
    into: (p: { name: string }) => string;
  }
): DropHint | null {
  const land = previewDrop(workflow, args);
  if (!land) return null;
  if (!land.to) return { lane: null, text: messages.out };
  const set = readSwimlanes(workflow).get(land.to.setId)!;
  const lane = set.lanes.find((candidate) => candidate.id === land.to!.laneId)!;
  return {
    lane: laneBoxes(set).get(lane.id)!,
    text: messages.into({ name: laneName(set, lane, messages) })
  };
}
