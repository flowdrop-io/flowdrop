/**
 * The lane entries of a card's menu and of a selection's: the keyboard's way of
 * moving steps between lanes. Pure.
 *
 * @module editor/laneMenu
 */

import type { CanvasMenuEntry } from '../components/CanvasContextMenu.svelte';
import { defaultMessages } from '../messages/defaults.js';
import type { Workflow } from '../types/index.js';
import type { LaneRef } from '../utils/swimlanes/geometry.js';
import { laneName } from '../utils/swimlanes/names.js';
import { ownNodes, readSwimlanes } from '../utils/swimlanes/read.js';

type LaneMessages = typeof defaultMessages.swimlanes;

export interface LaneMenuActions {
  put(to: LaneRef, nodeIds: string[]): void;
  takeOut(nodeIds: string[]): void;
}

/** "Move to lane" with every lane, then "Take out of the lanes". None without lanes. */
export function buildLaneEntries(
  workflow: Workflow,
  nodeIds: string[],
  actions: LaneMenuActions,
  messages: LaneMessages = defaultMessages.swimlanes
): CanvasMenuEntry[] {
  const sets = ownNodes(readSwimlanes(workflow));
  if (sets.size === 0) return [];
  const listed = new Set([...sets.values()].flatMap((set) => set.lanes.flatMap((l) => l.nodes)));
  // As they lie on the canvas, top to bottom.
  const ordered = [...sets].sort(([, a], [, b]) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
  const lanes = ordered.flatMap(([setId, set]) =>
    set.lanes.map((lane): CanvasMenuEntry => {
      const name = laneName(set, lane, messages);
      return {
        id: `lane-${setId}-${lane.id}`,
        label:
          sets.size > 1 && lane.label
            ? messages.inSet({ set: set.label || messages.unnamed, lane: name })
            : name,
        checked: nodeIds.length > 0 && nodeIds.every((id) => lane.nodes.includes(id)),
        run: () => actions.put({ setId, laneId: lane.id }, nodeIds)
      };
    })
  );
  return [
    { id: 'separator-lanes', separator: true, heading: messages.moveTo },
    ...lanes,
    {
      id: 'lanes-out',
      icon: 'mdi:tray-arrow-up',
      label: messages.takeOut,
      disabled: !nodeIds.some((id) => listed.has(id)),
      run: () => actions.takeOut(nodeIds)
    }
  ];
}
