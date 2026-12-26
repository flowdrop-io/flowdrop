/**
 * The layout commands on a workflow with drawn lanes: between the workflow and
 * the lane sets of the layout model, unknown members kept.
 *
 * @module commands/laneLayout
 */

import type { Workflow, WorkflowNode, WorkflowSwimlanes } from '../types/index.js';
import { TIDY_BUDGET } from '../layout/types.js';
import { arrangeWithLanes, laneBoxes, setBox, type LayoutLaneSet } from '../layout/swimlanes.js';
import { tidyLanes, tidyOrFit, tidySelected } from '../layout/laneTidy.js';
import {
  applyProposalToNodes,
  formatChange,
  measure,
  type LayoutGraph,
  type LayoutMetrics,
  type LayoutOptions,
  type LayoutProposal
} from '../layout/index.js';
import { LANE_PADDING, LANE_STRIP } from '../utils/swimlanes/geometry.js';
import { followSets } from '../utils/swimlanes/buses.js';
import { placeCards } from '../utils/swimlanes/cards.js';
import { ownNodes, readSwimlanes } from '../utils/swimlanes/read.js';
import { putSwimlanes } from '../utils/swimlanes/write.js';
import { layoutGraphOf } from './busPaths.js';
import type { CommandContext } from './types.js';

/** Rounds until a tidy finds nothing more, so that a second one changes nothing. */
const MAX_ROUNDS = 4;
/**
 * A Tidy of a lane, a set or a selection of more cards than this has one round,
 * which settles them; another costs as much again and hardly moves a card. A
 * Tidy of everything may stop halfway after one round, so it runs them all, up
 * to the limit of cards it takes at all.
 */
const FEW_CARDS = 30;

/** How many cards a Tidy is for. */
function cardsInScope(workflow: Workflow, { only, lanes }: TidyScope): number {
  if (only) return only.size;
  if (!lanes) return workflow.nodes.length;
  return laneSetsOf(workflow)
    .filter((set) => set.id === lanes.setId)
    .flatMap((set) => set.lanes)
    .filter((lane) => !lanes.laneId || lane.id === lanes.laneId)
    .reduce((sum, lane) => sum + lane.cards.length, 0);
}

/** The readable sets, top to bottom. */
function storedSets(workflow: Workflow): Map<string, WorkflowSwimlanes> {
  const sets = [...ownNodes(readSwimlanes(workflow))];
  sets.sort(([, a], [, b]) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
  return new Map(sets);
}

export function hasLanes(workflow: Workflow): boolean {
  return readSwimlanes(workflow).size > 0;
}

/** The sets as the layout model takes them; a listed node that is gone is left out. */
export function laneSetsOf(workflow: Workflow): LayoutLaneSet[] {
  const ids = new Set(workflow.nodes.map((node) => node.id));
  return [...storedSets(workflow)].map(([id, set]) => ({
    id,
    x: set.at[0],
    y: set.at[1],
    length: set.length,
    lanes: set.lanes.map((lane) => ({
      id: lane.id,
      size: lane.size,
      cards: lane.nodes.filter((node) => ids.has(node))
    }))
  }));
}

/** Nodes where a layout put them, with the port orders it chose. */
function placedNodes(
  nodes: WorkflowNode[],
  graph: LayoutGraph,
  steps: readonly LayoutProposal[]
): WorkflowNode[] {
  const configs = new Map(
    applyProposalToNodes(nodes, steps).map((update) => [update.nodeId, update.config])
  );
  const at = new Map(graph.cards.map(({ id, x, y }) => [id, { x, y }]));
  return nodes.map((node) => {
    const position = at.get(node.id);
    const config = configs.get(node.id);
    const moved = position && (position.x !== node.position.x || position.y !== node.position.y);
    if (!moved && !config) return node;
    return {
      ...node,
      ...(moved && { position }),
      ...(config && { data: { ...node.data, config } })
    };
  });
}

/** The workflow with the sizes and places of a layout. */
function writeSets(workflow: Workflow, sets: readonly LayoutLaneSet[]): Workflow {
  const stored = storedSets(workflow);
  let result = workflow;
  for (const { id, x, y, length, lanes } of sets) {
    const set = stored.get(id)!;
    const next: WorkflowSwimlanes = {
      ...set,
      at: [x, y],
      length,
      lanes: set.lanes.map((lane, i) => ({ ...lane, size: lanes[i].size }))
    };
    if (JSON.stringify(next) !== JSON.stringify(set)) result = putSwimlanes(result, id, next);
  }
  return result;
}

const sizeOfGraph = (graph: LayoutGraph) => {
  const cards = new Map(graph.cards.map((card) => [card.id, card]));
  return (id: string) => cards.get(id) ?? { width: 0, height: 0 };
};

/** Which cards a Tidy is for: all of them, some of them, or those of a set or lane. */
export interface TidyScope {
  only?: ReadonlySet<string>;
  lanes?: { setId: string; laneId?: string };
}

/** One round of a Tidy; the workflow itself when it finds nothing. */
function tidyRound(
  workflow: Workflow,
  context: CommandContext,
  options: LayoutOptions,
  { only, lanes }: TidyScope
): { next: Workflow; steps: LayoutProposal[] } {
  const graph = layoutGraphOf(workflow, context);
  const sets = laneSetsOf(workflow);
  const sizeOf = sizeOfGraph(graph);

  if (!only && !lanes) {
    const found = tidyOrFit(graph, sets, options);
    const nodes = placedNodes(workflow.nodes, found.graph, found.steps);
    const moved = nodes.some((node, i) => node !== workflow.nodes[i]);
    const written = writeSets(moved ? { ...workflow, nodes } : workflow, found.sets);
    // A bus goes up or down with its lane; across, the layout keeps off it where it is.
    const before = storedSets(workflow);
    const after = new Map(
      [...storedSets(written)].map(([id, set]) => [
        id,
        { ...set, at: [before.get(id)!.at[0], set.at[1]] as [number, number] }
      ])
    );
    return { next: followSets(written, before, after), steps: found.steps };
  }

  const found = lanes
    ? tidyLanes(graph, sets, options, lanes)
    : tidySelected(graph, sets, options, only!);
  const nodes = placedNodes(workflow.nodes, found.graph, found.steps);
  const unchanged =
    nodes.every((node, i) => node === workflow.nodes[i]) &&
    JSON.stringify(found.sets) === JSON.stringify(sets);
  if (unchanged) return { next: workflow, steps: [] };
  const configured = nodes.map((node, i) =>
    node.data === workflow.nodes[i].data
      ? workflow.nodes[i]
      : { ...workflow.nodes[i], data: node.data }
  );
  const next = placeCards(
    { ...workflow, nodes: configured },
    {
      moves: nodes.map((node) => ({ id: node.id, at: node.position })),
      sets: found.sets,
      sizeOf
    }
  );
  return { next, steps: found.steps };
}

/** A layout of a workflow with lanes: what to write, and what to say about it. */
export interface LaneResult {
  next: Workflow;
  changed: boolean;
  /** Whether a lane or a set changed its size. */
  resized: boolean;
  steps: LayoutProposal[];
  before: LayoutMetrics;
  after: LayoutMetrics;
}

const sizes = (workflow: Workflow) =>
  JSON.stringify(
    [...storedSets(workflow)].map(([id, set]) => [id, set.length, set.lanes.map((l) => l.size)])
  );

export function tidyLaneWorkflow(
  workflow: Workflow,
  context: CommandContext,
  given: LayoutOptions,
  scope: TidyScope = {}
): LaneResult {
  // One budget for all rounds.
  const options = { ...given, budget: given.budget ?? { left: TIDY_BUDGET } };
  let next = workflow;
  const steps: LayoutProposal[] = [];
  const part = !!(scope.only || scope.lanes);
  const rounds = part && cardsInScope(workflow, scope) > FEW_CARDS ? 1 : MAX_ROUNDS;
  const seen = new Set([JSON.stringify(workflow)]);
  for (let round = 0; round < rounds; round++) {
    const found = tidyRound(next, context, options, scope);
    // Nothing new, or back where it was before: the rounds go in a circle.
    const state = JSON.stringify(found.next);
    if (seen.has(state)) break;
    seen.add(state);
    next = found.next;
    steps.push(...found.steps);
  }
  return {
    next,
    changed: next !== workflow,
    resized: sizes(next) !== sizes(workflow),
    steps,
    before: measure(layoutGraphOf(workflow, context), options),
    after: measure(layoutGraphOf(next, context), options)
  };
}

/** Whether a lane or a set has another size. */
export const laneSizesChanged = (before: Workflow, after: Workflow): boolean =>
  sizes(before) !== sizes(after);

/** Auto layout: every card and set anew. Buses are for the caller to draw again. */
export function arrangeLaneWorkflow(
  workflow: Workflow,
  context: CommandContext,
  options: LayoutOptions
): { next: Workflow; resized: boolean } {
  const { bus: _bus, ...graph } = layoutGraphOf(workflow, context);
  const found = arrangeWithLanes(graph, laneSetsOf(workflow), options, { x: 100, y: 100 });
  const nodes = placedNodes(workflow.nodes, found.graph, found.steps);
  const next = writeSets({ ...workflow, nodes }, found.sets);
  return { next, resized: sizes(next) !== sizes(workflow) };
}

/** The console lines of a Tidy, in the form of the sweep's. */
export function formatLaneTidy(before: Workflow, result: LaneResult, dryRun = false): string[] {
  if (!result.changed) {
    return [
      'sweep: no change; the layout is as good as the primitives can make it',
      `  ${formatChange(result.before, result.after)}`
    ];
  }
  const say = (done: string, would: string) => (dryRun ? would : done);
  const moved = result.next.nodes.flatMap((node, i) => {
    const was = before.nodes[i].position;
    const { x, y } = node.position;
    if (was.x === x && was.y === y) return [];
    return [`${node.id}: ${say('moved', 'would move')} (${was.x}, ${was.y}) → (${x}, ${y})`];
  });
  const ports = result.steps
    .filter((step) => step.accepted && step.changes.ports)
    .map((step) => `${step.nodeId}: ${say('', 'would change: ')}${step.message}`);
  return [
    ...moved,
    ...ports,
    ...(result.resized ? [`lanes ${say('changed', 'would change')} size`] : []),
    `  ${formatChange(result.before, result.after)}`
  ];
}

/**
 * Why a step of `layout node beautify` may not be taken: it would take a card
 * out of its lane, or put a loose one on a set. Null when it may.
 */
export function leavesRoom(
  workflow: Workflow,
  graph: LayoutGraph,
  nodeId: string
): (next: LayoutGraph) => string | null {
  const sets = laneSetsOf(workflow);
  const home = sets
    .flatMap((set) => set.lanes.map((lane) => ({ set, lane })))
    .find(({ lane }) => lane.cards.includes(nodeId));
  const start = graph.cards.find((card) => card.id === nodeId)!;
  return (next) => {
    const card = next.cards.find((entry) => entry.id === nodeId)!;
    if (card.x === start.x && card.y === start.y) return null;
    const right = card.x + card.width;
    const bottom = card.y + card.height;
    if (home) {
      const room = laneBoxes(home.set).get(home.lane.id)!;
      const inside =
        card.x >= home.set.x + LANE_STRIP + LANE_PADDING &&
        card.y >= room.top + LANE_PADDING &&
        right <= room.right - LANE_PADDING &&
        bottom <= room.bottom - LANE_PADDING;
      return inside ? null : 'it would take the node out of its lane';
    }
    const onSet = sets.map(setBox).some((box) => {
      return card.x < box.right && box.left < right && card.y < box.bottom && box.top < bottom;
    });
    return onSet ? 'it would put the node on the lanes' : null;
  };
}
