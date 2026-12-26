/**
 * The menus of drawn lanes: the lane entries of a card's menu and of a
 * selection's, and the menus of a lane and of a set. Pure.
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

export interface LaneRowActions {
  rename(): void;
  /** Tidy up the cards of the lane, or of all lanes of the set; absent without cards. */
  tidy?: () => void;
  /** A new lane at this place among the others. */
  add(index: number): void;
  moveTo(index: number): void;
  remove(): void;
  removeAll(): void;
  /** One step of size, as the arrow keys take it; absent when it would do nothing. */
  grow?: () => void;
  shrink?: () => void;
}

/** The two entries that size a lane or a set, for a pointer that cannot drag. */
function sizeEntries(
  axis: 'vertical' | 'horizontal',
  actions: Pick<LaneRowActions, 'grow' | 'shrink'>,
  messages: LaneMessages
): CanvasMenuEntry[] {
  const [growIcon, shrinkIcon] =
    axis === 'vertical'
      ? ['mdi:arrow-expand-vertical', 'mdi:arrow-collapse-vertical']
      : ['mdi:arrow-expand-horizontal', 'mdi:arrow-collapse-horizontal'];
  return [
    {
      id: 'grow',
      icon: growIcon,
      label: axis === 'vertical' ? messages.taller : messages.longer,
      disabled: !actions.grow,
      run: () => actions.grow?.()
    },
    {
      id: 'shrink',
      icon: shrinkIcon,
      label: messages.shorter,
      disabled: !actions.shrink,
      run: () => actions.shrink?.()
    }
  ];
}

function tidyEntry(label: string, tidy: (() => void) | undefined): CanvasMenuEntry {
  return {
    id: 'tidy',
    icon: 'mdi:broom',
    label,
    disabled: !tidy,
    run: () => tidy?.()
  };
}

/** The menu of a lane, `index` of `count` in its set. */
export function buildRowEntries(
  index: number,
  count: number,
  actions: LaneRowActions,
  messages: LaneMessages = defaultMessages.swimlanes
): CanvasMenuEntry[] {
  return [
    {
      id: 'rename',
      icon: 'mdi:pencil-outline',
      label: messages.rename,
      run: () => actions.rename()
    },
    tidyEntry(messages.tidyLane, actions.tidy),
    {
      id: 'add-above',
      icon: 'mdi:table-row-plus-before',
      label: messages.addAbove,
      run: () => actions.add(index)
    },
    {
      id: 'add-below',
      icon: 'mdi:table-row-plus-after',
      label: messages.addBelow,
      run: () => actions.add(index + 1)
    },
    {
      id: 'up',
      icon: 'mdi:arrow-up',
      label: messages.moveUp,
      disabled: index === 0,
      run: () => actions.moveTo(index - 1)
    },
    {
      id: 'down',
      icon: 'mdi:arrow-down',
      label: messages.moveDown,
      disabled: index === count - 1,
      run: () => actions.moveTo(index + 1)
    },
    ...sizeEntries('vertical', actions, messages),
    { id: 'separator-remove', separator: true },
    {
      id: 'remove',
      icon: 'mdi:trash-can-outline',
      label: messages.removeLane,
      hint: messages.stepsStay,
      danger: true,
      run: () => actions.remove()
    },
    {
      id: 'remove-all',
      icon: 'mdi:trash-can-outline',
      label: messages.removeAll,
      hint: messages.stepsStay,
      danger: true,
      run: () => actions.removeAll()
    }
  ];
}

/** The menu of a set's title. */
export function buildSetEntries(
  count: number,
  actions: Pick<LaneRowActions, 'rename' | 'tidy' | 'add' | 'removeAll' | 'grow' | 'shrink'>,
  messages: LaneMessages = defaultMessages.swimlanes
): CanvasMenuEntry[] {
  return [
    {
      id: 'rename',
      icon: 'mdi:pencil-outline',
      label: messages.rename,
      run: () => actions.rename()
    },
    tidyEntry(messages.tidyLanes, actions.tidy),
    {
      id: 'add',
      icon: 'mdi:table-row-plus-after',
      label: messages.addLane,
      run: () => actions.add(count)
    },
    ...sizeEntries('horizontal', actions, messages),
    { id: 'separator-remove', separator: true },
    {
      id: 'remove-all',
      icon: 'mdi:trash-can-outline',
      label: messages.removeSet,
      hint: messages.stepsStay,
      danger: true,
      run: () => actions.removeAll()
    }
  ];
}
