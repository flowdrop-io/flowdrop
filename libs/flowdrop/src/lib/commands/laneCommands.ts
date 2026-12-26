/**
 * Lane commands: say which nodes belong together, and let the editor place
 * them. Lanes are a drawing: no command here adds or removes a connection.
 * Each is one undo step, and one that changes nothing writes nothing.
 *
 * @module commands/laneCommands
 */

import { defaultMessages } from '../messages/defaults.js';
import type { Workflow, WorkflowNode, WorkflowSwimlanes } from '../types/index.js';
import type { Box } from '../layout/arrange.js';
import type { LayoutProposal } from '../layout/primitives.js';
import { tidyWithLanes } from '../layout/swimlanes.js';
import { applyProposalToNodes } from '../layout/toWorkflow.js';
import type { LayoutOptions } from '../layout/types.js';
import { unique } from '../utils/bus/names.js';
import { dropCards, putInLane, takeOutOfLanes } from '../utils/swimlanes/cards.js';
import {
  assign,
  cardBox,
  commit,
  copyDraft,
  draftOf,
  type Draft,
  type SizeOf
} from '../utils/swimlanes/draft.js';
import {
  removeLane,
  removeSwimlanes,
  renameLane,
  renameSwimlanes
} from '../utils/swimlanes/edits.js';
import {
  clearDy,
  gridDown,
  gridUp,
  LANE_PADDING,
  LANE_STRIP,
  LANE_TITLE,
  MIN_LANE_SIZE,
  MIN_SET_LENGTH,
  overlaps,
  SET_GAP,
  swimlanesBox
} from '../utils/swimlanes/geometry.js';
import { laneId, swimlanesId, laneName } from '../utils/swimlanes/names.js';
import {
  ownNodes,
  readSwimlanes,
  storedSwimlanes,
  unreadableSwimlanes
} from '../utils/swimlanes/read.js';
import { settle } from '../utils/swimlanes/settle.js';
import { layoutGraphOf } from './busPaths.js';
import { hasLanes } from './laneLayout.js';
import {
  fail,
  listCapped,
  nodeNotFoundMessage,
  noWorkflow,
  resolveNode,
  toShortId
} from './helpers.js';
import type {
  Command,
  CommandContext,
  CommandResult,
  CommandResultError,
  LanesDescription
} from './types.js';

type Checked<T> = { ok: true; value: T } | { ok: false; result: CommandResultError };

const no = (message: string) => ({
  ok: false as const,
  result: fail('INVALID_ARGUMENT', message)
});

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ============================================================================
// Reading: sets and lanes by name
// ============================================================================

const setsOf = (workflow: Workflow) => {
  const ids = new Set(workflow.nodes.map((node) => node.id));
  return [...ownNodes(readSwimlanes(workflow), (id) => ids.has(id))].sort(
    ([, a], [, b]) => a.at[1] - b.at[1] || a.at[0] - b.at[0]
  );
};

const setName = (setId: string, set: WorkflowSwimlanes) => set.label || setId;

/** A lane without a name is the set when it is alone in it, else it goes by its id. */
const nameOfLane = (setId: string, set: WorkflowSwimlanes, lane: { id: string; label: string }) =>
  lane.label || (set.lanes.length === 1 ? setName(setId, set) : lane.id);

interface Lane {
  setId: string;
  laneId: string;
  set: string;
  name: string;
  /** What the canvas calls the lane and its set when they have no label. */
  shown: { set: string; name: string };
  nodes: string[];
}

const shownSet = (set: WorkflowSwimlanes) => set.label || defaultMessages.swimlanes.unnamed;

const lanesOf = (workflow: Workflow): Lane[] =>
  setsOf(workflow).flatMap(([setId, set]) =>
    set.lanes.map((lane) => ({
      setId,
      laneId: lane.id,
      set: setName(setId, set),
      name: nameOfLane(setId, set, lane),
      shown: {
        set: shownSet(set),
        name: laneName(set, lane, defaultMessages.swimlanes)
      },
      nodes: lane.nodes
    }))
  );

/** A lane's name, with its set's when two sets have a lane of that name. */
function titleOf(all: readonly Lane[], lane: Lane): string {
  const another = (other: Lane) => other.setId !== lane.setId || other.laneId !== lane.laneId;
  return all.some((other) => another(other) && same(other.name, lane.name))
    ? `${lane.set} / ${lane.name}`
    : lane.name;
}

/** The sets and lanes with their nodes, or undefined when there are none. */
export function describeLanes(workflow: Workflow): LanesDescription | undefined {
  const sets = setsOf(workflow);
  if (sets.length === 0) return undefined;
  const listed = new Set(sets.flatMap(([, set]) => set.lanes.flatMap((lane) => lane.nodes)));
  return {
    sets: sets.map(([id, set]) => ({
      id,
      name: setName(id, set),
      lanes: set.lanes.map((lane) => ({
        id: lane.id,
        name: nameOfLane(id, set, lane),
        nodes: lane.nodes.map(toShortId)
      }))
    })),
    inNoLane: workflow.nodes.filter(({ id }) => !listed.has(id)).map(({ id }) => toShortId(id))
  };
}

const known = (workflow: Workflow) => {
  const all = lanesOf(workflow);
  return all.length
    ? `The lanes: ${listCapped(all.map((lane) => titleOf(all, lane)))}.`
    : 'This workflow has no lanes.';
};

/** The lane meant by a name, an id or `Set / Lane`. */
function findLane(workflow: Workflow, wanted: string): Checked<Lane> {
  const all = lanesOf(workflow);
  const isSet = (lane: Lane, set: string) =>
    same(lane.set, set) || lane.setId === set.trim() || same(lane.shown.set, set);
  const isLane = (lane: Lane, name: string) =>
    same(lane.name, name) || lane.laneId === name.trim() || same(lane.shown.name, name);
  let found = all.filter((lane) => same(lane.name, wanted));
  if (found.length === 0) found = all.filter((lane) => lane.laneId === wanted.trim());
  for (let at = wanted.indexOf('/'); found.length === 0 && at >= 0; ) {
    const [set, name] = [wanted.slice(0, at), wanted.slice(at + 1)];
    found = all.filter((lane) => isSet(lane, set) && isLane(lane, name));
    at = wanted.indexOf('/', at + 1);
  }
  // Last, the name on the canvas of a lane that has none.
  if (found.length === 0) found = all.filter((lane) => same(lane.shown.name, wanted));
  if (found.length === 1) return { ok: true, value: found[0] };
  if (found.length === 0) return no(`There is no lane "${wanted}". ${known(workflow)}`);
  // By name, unless two read the same: then by id.
  const choices = found.map((lane) =>
    found.some((other) => other !== lane && same(other.set, lane.set))
      ? `${lane.setId} / ${lane.laneId}`
      : `${lane.set} / ${lane.name}`
  );
  return no(`More than one lane is "${wanted}". Say which: ${listCapped(choices)}.`);
}

/** The sets of this name, else the one with this id, else those shown under it. */
function findSets(workflow: Workflow, wanted: string): [string, WorkflowSwimlanes][] {
  const all = setsOf(workflow);
  const named = all.filter(([id, set]) => same(setName(id, set), wanted));
  if (named.length) return named;
  const byId = all.filter(([id]) => id === wanted.trim());
  return byId.length ? byId : all.filter(([, set]) => same(shownSet(set), wanted));
}

/** A set, or a lane: what `lanes rename`, `remove` and `tidy` name. */
function findTarget(
  workflow: Workflow,
  wanted: string
): Checked<{ setId: string; lane?: Lane; name: string }> {
  const sets = findSets(workflow, wanted);
  // An unnamed lane alone in its set goes by the set's name: that is the set.
  const lanes = lanesOf(workflow).filter(
    (lane) =>
      same(lane.name, wanted) &&
      !sets.some(([id, set]) => id === lane.setId && set.lanes.length === 1)
  );
  if (sets.length === 1 && lanes.length === 0) {
    const [[setId, set]] = sets;
    return { ok: true, value: { setId, name: setName(setId, set) } };
  }
  if (sets.length > 0) {
    const choices = [
      ...sets.map(([id]) => id),
      ...lanes.map((lane) => `${lane.set} / ${lane.name}`)
    ];
    return no(`"${wanted}" names more than one thing. Say which: ${listCapped(choices)}.`);
  }
  const lane = findLane(workflow, wanted);
  if (!lane.ok) return lane;
  const { setId, name } = lane.value;
  return { ok: true, value: { setId, lane: lane.value, name } };
}

// ============================================================================
// Saying what happened
// ============================================================================

/**
 * What changed for the cards and sets, in words: who is in another lane now,
 * who is in none, and which set was left empty. Empty when nothing did.
 */
export function laneChanges(before: Workflow, after: Workflow): string {
  const [then, now] = [lanesOf(before), lanesOf(after)];
  const where = (lanes: Lane[], id: string) => lanes.find((lane) => lane.nodes.includes(id));
  const key = (lane: Lane | undefined) => lane && `${lane.setId}/${lane.laneId}`;
  const joined = new Map<string, string[]>();
  const left: string[] = [];
  for (const { id } of after.nodes) {
    const [was, is] = [where(then, id), where(now, id)];
    if (key(was) === key(is)) continue;
    if (!is) left.push(toShortId(id));
    else {
      const title = titleOf(now, is);
      joined.set(title, [...(joined.get(title) ?? []), toShortId(id)]);
    }
  }
  const empty = setsOf(after).filter(([setId]) => {
    const holds = (lanes: Lane[]) =>
      lanes.some((lane) => lane.setId === setId && lane.nodes.length > 0);
    return holds(then) && !holds(now);
  });
  return [
    ...[...joined].map(
      ([title, ids]) => `${listCapped(ids)} ${ids.length === 1 ? 'is' : 'are'} now in "${title}".`
    ),
    ...(left.length ? [`No longer in a lane: ${listCapped(left)}.`] : []),
    ...empty.map(([id, set]) => `The set "${setName(id, set)}" has no nodes in it now.`)
  ].join(' ');
}

/** A sentence after a message that may not end in a full stop. */
export function andThen(message: string, more: string): string {
  if (!more) return message;
  return `${message}${/[.!?]$/.test(message) ? '' : '.'} ${more}`;
}

// ============================================================================
// Writing
// ============================================================================

/** The size of each card of a workflow, measured or computed. */
export function laneSizes(workflow: Workflow, context: CommandContext): SizeOf {
  const cards = new Map(layoutGraphOf(workflow, context).cards.map((card) => [card.id, card]));
  return (id) => cards.get(id) ?? { width: 0, height: 0 };
}

/** Cards, lanes and buses that changed, as one undo step. */
export function writeLaneChange(context: CommandContext, before: Workflow, after: Workflow): void {
  if (after === before) return;
  const { swimlanes, buses } = after.metadata ?? {};
  const metadata = {
    ...(swimlanes !== before.metadata?.swimlanes && { swimlanes }),
    ...(buses !== before.metadata?.buses && { buses })
  };
  context.dispatch.batchUpdate({
    ...(after.nodes !== before.nodes && { nodes: after.nodes }),
    ...(Object.keys(metadata).length > 0 && { metadata })
  });
}

/** Cards a command put somewhere settle like dropped ones: into the lane they lie on. */
export function settleCards(
  workflow: Workflow,
  ids: readonly string[],
  context: CommandContext
): Workflow {
  if (!hasLanes(workflow)) return workflow;
  const moves = workflow.nodes
    .filter((node) => ids.includes(node.id))
    .map((node) => ({ id: node.id, at: node.position }));
  return dropCards(workflow, { moves, leadId: ids[0], sizeOf: laneSizes(workflow, context) });
}

/** Where a new card goes so that it lies on no set: straight down, off the other cards. */
export function clearOfLanes(workflow: Workflow, node: WorkflowNode, context: CommandContext) {
  const added = { ...workflow, nodes: [...workflow.nodes, node] };
  const draft = draftOf(added, laneSizes(added, context));
  const sets = [...draft.sets.values()].map(swimlanesBox);
  const card = cardBox(draft, node.id);
  if (!sets.some((set) => overlaps(set, card))) return node.position;
  const others = workflow.nodes.map((other) => cardBox(draft, other.id));
  const y = node.position.y + clearDy([card], [...sets, ...others], node.position.y);
  return { x: node.position.x, y };
}

/** The lane a new card goes into, or why it cannot be found. */
export function laneForNewCard(workflow: Workflow, wanted: string) {
  return findLane(workflow, wanted);
}

function done(
  context: CommandContext,
  before: Workflow,
  after: Workflow,
  message: string
): CommandResult {
  writeLaneChange(context, before, after);
  const lanes = describeLanes(after) ?? {
    sets: [],
    inNoLane: after.nodes.map((n) => toShortId(n.id))
  };
  return { ok: true, message, data: { lanes } };
}

// ============================================================================
// Commands
// ============================================================================

export function executeLanesList(context: CommandContext): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const lanes = describeLanes(workflow);
  const rows = (lanes?.sets ?? []).flatMap((set) => [
    `${set.id} "${set.name}"`,
    ...set.lanes.map((lane) => `  "${lane.name}": ${lane.nodes.join(', ') || 'no nodes'}`)
  ]);
  if (lanes?.inNoLane.length) rows.push(`In no lane: ${lanes.inNoLane.join(', ')}`);
  return {
    ok: true,
    message: rows.join('\n') || 'This workflow has no lanes.',
    data: { lanes: lanes ?? { sets: [], inNoLane: workflow.nodes.map((n) => toShortId(n.id)) } }
  };
}

export function executeMoveToLane(
  command: Extract<Command, { type: 'move_to_lane' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const nodeIds: string[] = [];
  for (const wanted of command.nodeIds) {
    const node = resolveNode(wanted, workflow.nodes);
    if (!node) return fail('NODE_NOT_FOUND', nodeNotFoundMessage(wanted, workflow.nodes));
    nodeIds.push(node.id);
  }
  if (nodeIds.length === 0) return fail('INVALID_ARGUMENT', 'Name at least one node.');
  const sizeOf = laneSizes(workflow, context);
  let next: Workflow;
  let nothing = 'None of them is in a lane.';
  if (command.lane === null) {
    next = takeOutOfLanes(workflow, { nodeIds, sizeOf });
  } else {
    const lane = findLane(workflow, command.lane);
    if (!lane.ok) return lane.result;
    const { setId, laneId: id } = lane.value;
    next = putInLane(workflow, { nodeIds, setId, laneId: id, sizeOf });
    const ids = nodeIds.map(toShortId);
    nothing = `${ids.join(', ')} ${ids.length === 1 ? 'is' : 'are'} in "${titleOf(lanesOf(workflow), lane.value)}" already.`;
  }
  return done(context, workflow, next, laneChanges(workflow, next) || nothing);
}

/** What is wrong with the lanes of `set_lanes`, or their nodes by lane. */
function readWanted(
  workflow: Workflow,
  lanes: { name: string; nodes: string[] }[]
): Checked<{ name: string; nodes: string[] }[]> {
  const listed = new Set<string>();
  const result: { name: string; nodes: string[] }[] = [];
  for (const lane of lanes) {
    const name = lane.name.trim();
    if (!name) return no('Every lane needs a name.');
    if (result.some((other) => same(other.name, name))) {
      return no(`Two lanes are called "${name}".`);
    }
    const nodes: string[] = [];
    for (const wanted of lane.nodes) {
      const node = resolveNode(wanted, workflow.nodes);
      if (!node) {
        return {
          ok: false,
          result: fail('NODE_NOT_FOUND', nodeNotFoundMessage(wanted, workflow.nodes))
        };
      }
      if (listed.has(node.id)) {
        return no(`${toShortId(node.id)} is listed twice. A node is in one lane.`);
      }
      listed.add(node.id);
      nodes.push(node.id);
    }
    result.push({ name, nodes });
  }
  return { ok: true, value: result };
}

/** A corner for a new set: around where its cards are, else below everything. */
function corner(draft: Draft, ids: readonly string[]): [number, number] {
  const boxes = ids.map((id) => cardBox(draft, id));
  if (boxes.length > 0) {
    return [
      gridDown(Math.min(...boxes.map((box) => box.left)) - LANE_STRIP - LANE_PADDING),
      gridDown(Math.min(...boxes.map((box) => box.top)) - LANE_TITLE - LANE_PADDING)
    ];
  }
  const all: Box[] = [
    ...[...draft.sets.values()].map(swimlanesBox),
    ...[...draft.positions.keys()].map((id) => cardBox(draft, id))
  ];
  if (all.length === 0) return [0, 0];
  return [
    gridDown(Math.min(...all.map((box) => box.left))),
    gridUp(Math.max(...all.map((box) => box.bottom)) + SET_GAP)
  ];
}

/**
 * Arrange the cards of one set as Tidy up does, and give its lanes their sizes. Returns the steps:
 * the places suit the port orders in them, which a draft does not hold.
 */
function arrange(
  draft: Draft,
  setId: string,
  workflow: Workflow,
  context: CommandContext,
  options: LayoutOptions
): readonly LayoutProposal[] {
  const set = draft.sets.get(setId)!;
  const own = new Set(set.lanes.flatMap((lane) => lane.nodes));
  const graph = layoutGraphOf(workflow, context);
  const found = tidyWithLanes(
    {
      cards: graph.cards.filter((card) => own.has(card.id)),
      wires: graph.wires.filter((wire) => own.has(wire.source) && own.has(wire.target))
    },
    [
      {
        id: setId,
        x: set.at[0],
        y: set.at[1],
        length: set.length,
        lanes: set.lanes.map((lane) => ({ id: lane.id, size: lane.size, cards: lane.nodes }))
      }
    ],
    options
  );
  const [laid] = found.sets;
  set.at = [laid.x, laid.y];
  set.length = laid.length;
  set.lanes.forEach((lane, i) => (lane.size = laid.lanes[i].size));
  for (const { id, x, y } of found.graph.cards) draft.positions.set(id, { x, y });
  return found.steps;
}

/** The workflow with the port orders of a layout. */
function withPortOrders(workflow: Workflow, steps: readonly LayoutProposal[]): Workflow {
  const configs = new Map(
    applyProposalToNodes(workflow.nodes, steps).flatMap(({ nodeId, config }) =>
      config ? [[nodeId, config] as const] : []
    )
  );
  if (configs.size === 0) return workflow;
  const nodes = workflow.nodes.map((node) => {
    const config = configs.get(node.id);
    return config ? { ...node, data: { ...node.data, config } } : node;
  });
  return { ...workflow, nodes };
}

/** Move a new set, cards and all, below any set it lies on. */
function clearOtherSets(draft: Draft, setId: string): void {
  const set = draft.sets.get(setId)!;
  const others = [...draft.sets].filter(([id]) => id !== setId).map(([, other]) => other);
  for (;;) {
    const hit = others.find((other) => overlaps(swimlanesBox(other), swimlanesBox(set)));
    if (!hit) return;
    const dy = gridUp(swimlanesBox(hit).bottom + SET_GAP - set.at[1]);
    set.at = [set.at[0], set.at[1] + dy];
    for (const id of set.lanes.flatMap((lane) => lane.nodes)) {
      const at = draft.positions.get(id)!;
      draft.positions.set(id, { x: at.x, y: at.y + dy });
    }
  }
}

export function executeSetLanes(
  command: Extract<Command, { type: 'set_lanes' }>,
  context: CommandContext,
  options: LayoutOptions
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const name = command.name.trim();
  if (!name) return fail('INVALID_ARGUMENT', 'A set of lanes needs a name.');
  if (unreadableSwimlanes(workflow)) {
    return fail(
      'INVALID_ARGUMENT',
      'What is stored in metadata.swimlanes cannot be read, so it is left as it is.'
    );
  }
  const sets = findSets(workflow, name);
  if (sets.length > 1) {
    const ids = sets.map(([id]) => id).join(', ');
    return fail('INVALID_ARGUMENT', `More than one set is called "${name}". Use the id: ${ids}.`);
  }
  const [setId, old] = sets[0] ?? [swimlanesId(Object.keys(storedSwimlanes(workflow))), undefined];

  if (command.lanes.length === 0) {
    if (!old) {
      const names = setsOf(workflow).map(([id, set]) => setName(id, set));
      const there = names.length
        ? `The sets: ${listCapped(names)}.`
        : 'This workflow has no lanes.';
      return fail('INVALID_ARGUMENT', `There is no set "${name}". ${there}`);
    }
    const next = removeSwimlanes(workflow, { setId });
    const said = `Removed the lanes of "${setName(setId, old)}". The nodes stay where they were.`;
    return done(context, workflow, next, andThen(said, laneChanges(workflow, next)));
  }

  const wanted = readWanted(workflow, command.lanes);
  if (!wanted.ok) return wanted.result;

  const draft = draftOf(workflow, laneSizes(workflow, context));
  const before = copyDraft(draft);
  const listed = wanted.value.flatMap((lane) => lane.nodes);
  const leaving = (old?.lanes ?? [])
    .flatMap((lane) => lane.nodes)
    .filter((id) => !listed.includes(id));
  assign(draft, listed, null);

  // A lane with the name of an old one is that lane: its id, and what nobody knows.
  const taken = new Set(old?.lanes.map((lane) => lane.id));
  const lanes = wanted.value.map((lane) => {
    const was = old?.lanes.find((entry) => same(nameOfLane(setId, old, entry), lane.name));
    const id = was?.id ?? unique(laneId(taken), taken);
    taken.add(id);
    const unnamed = was && !was.label && wanted.value.length === 1;
    return {
      id,
      label: unnamed ? '' : lane.name,
      size: was?.size ?? MIN_LANE_SIZE,
      nodes: lane.nodes
    };
  });
  draft.sets.set(setId, {
    label: old?.label ?? name,
    at: old?.at ?? corner(draft, listed),
    length: old?.length ?? MIN_SET_LENGTH,
    lanes
  });
  const steps = arrange(draft, setId, workflow, context, options);
  if (!old) clearOtherSets(draft, setId);
  settle(draft, before, [setId], new Set(leaving));
  const next = withPortOrders(commit(workflow, draft), steps);

  const title = setName(setId, draft.sets.get(setId)!);
  const count = `${listed.length} node${listed.length === 1 ? '' : 's'}`;
  const said =
    next === workflow
      ? `The lanes of "${title}" are like that already.`
      : `Set "${title}": ${lanes.map((lane) => lane.label || title).join(', ')}, with ${count}.`;
  // The one unnamed lane of a group box has no name to be missed by.
  const gone = (old?.lanes ?? [])
    .filter((was) => !lanes.some((lane) => lane.id === was.id))
    .filter((was) => was.label || old!.lanes.length > 1)
    .map((was) => `"${nameOfLane(setId, old!, was)}"`);
  const removed = gone.length
    ? `Removed lane${gone.length === 1 ? '' : 's'} ${gone.join(', ')}.`
    : '';
  return done(
    context,
    workflow,
    next,
    andThen(andThen(said, removed), laneChanges(workflow, next))
  );
}

export function executeLanesRename(
  command: Extract<Command, { type: 'lanes_rename' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const target = findTarget(workflow, command.target);
  if (!target.ok) return target.result;
  const { setId, lane, name: old } = target.value;
  const name = command.name.trim();
  if (!name) return fail('INVALID_ARGUMENT', 'A new name is needed.');
  const taken = lane
    ? lanesOf(workflow).some(
        (other) => other.setId === setId && other.laneId !== lane.laneId && same(other.name, name)
      )
    : setsOf(workflow).some(([id, set]) => id !== setId && same(setName(id, set), name));
  if (taken) {
    return fail('INVALID_ARGUMENT', `There is already a ${lane ? 'lane' : 'set'} "${name}".`);
  }
  const next = lane
    ? renameLane(workflow, { setId, laneId: lane.laneId, label: name })
    : renameSwimlanes(workflow, { setId, label: name });
  const what = lane ? 'lane' : 'set';
  return done(context, workflow, next, `Renamed ${what} "${old}" to "${name}".`);
}

export function executeLanesRemove(
  command: Extract<Command, { type: 'lanes_remove' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const target = findTarget(workflow, command.target);
  if (!target.ok) return target.result;
  const { setId, lane, name } = target.value;
  const next = lane
    ? removeLane(workflow, { setId, laneId: lane.laneId })
    : removeSwimlanes(workflow, { setId });
  const said = describeLanes(next)?.sets.some((set) => set.id === setId)
    ? `Removed lane "${name}".`
    : `Removed the lanes of "${name}". The nodes stay where they were.`;
  return done(context, workflow, next, andThen(said, laneChanges(workflow, next)));
}

/** The set, and lane, that `lanes tidy` names. */
export function tidyTarget(
  command: Extract<Command, { type: 'lanes_tidy' }>,
  workflow: Workflow
): Checked<{ setId: string; laneId?: string }> {
  const target = findTarget(workflow, command.target);
  if (!target.ok) return target;
  const { setId, lane } = target.value;
  return { ok: true, value: { setId, ...(lane && { laneId: lane.laneId }) } };
}
