/**
 * What a key asks of a focused title or lane name.
 *
 * @module utils/swimlanes/keyboard
 */

import { LAYOUT_GRID } from '../../layout/types.js';
import type { WorkflowSwimlanes } from '../../types/index.js';
import { arrowStep } from '../bus/keyboard.js';
import type { LaneAction, LaneGrab } from './gesture.js';

export type LaneKey =
  | { kind: 'rename' | 'menu' | 'remove' | 'leave' }
  | { kind: 'act'; action: LaneAction };

interface Keys {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** Null for a key that is not for lanes. `grab` is a title or a name. */
export function laneKey(event: Keys, set: WorkflowSwimlanes, grab: LaneGrab): LaneKey | null {
  const { key, shiftKey, altKey } = event;
  if (event.ctrlKey || event.metaKey) return null;
  if (key === 'F2') return { kind: 'rename' };
  if (key === 'Enter' || key === ' ' || key === 'ContextMenu' || (key === 'F10' && shiftKey)) {
    return { kind: 'menu' };
  }
  if (key === 'Delete' || key === 'Backspace') return { kind: 'remove' };
  if (key === 'Escape') return { kind: 'leave' };
  const { setId } = grab;
  if (grab.kind === 'title') {
    const step = altKey ? null : arrowStep(key, shiftKey);
    if (!step) return null;
    const by = { x: step[0] * LAYOUT_GRID, y: step[1] * LAYOUT_GRID };
    return { kind: 'act', action: { kind: 'move', setId, by } };
  }
  const step = arrowStep(key, false);
  if (!step || grab.kind !== 'name') return null;
  const [dx, dy] = step;
  const { laneId } = grab;
  const i = set.lanes.findIndex((lane) => lane.id === laneId);
  if (altKey && !shiftKey && dy) {
    return { kind: 'act', action: { kind: 'order', setId, laneId, index: i + dy } };
  }
  if (!shiftKey || altKey) return null;
  return {
    kind: 'act',
    action: dy
      ? { kind: 'size', setId, laneId, size: set.lanes[i].size + dy * LAYOUT_GRID }
      : { kind: 'length', setId, length: set.length + dx * LAYOUT_GRID }
  };
}
