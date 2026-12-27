/**
 * Finding paths for drawn buses from the command layer: the layout model of
 * the workflow, and buses drawn around the cards in it.
 *
 * @module commands/busPaths
 */

import type { BusPoint, Workflow } from '../types/index.js';
import { fromWorkflow, type LayoutGraph } from '../layout/index.js';
import { autoBusPath, BUS_BUDGET, parkedPath } from '../utils/bus/autoPath.js';
import { reshapeBus } from '../utils/bus/edits.js';
import { edgeBus, readBuses } from '../utils/bus/read.js';
import { busGeometry, busScenes, type BusCard } from '../utils/bus/scene.js';
import { buildHandleId } from '../utils/handleIds.js';
import { interfaceTagReserve } from '../utils/interfaceTags.js';
import type { CommandContext } from './types.js';

/** The workflow's layout model, from the canvas measurement when the context has one. */
export function layoutGraphOf(workflow: Workflow, context: CommandContext): LayoutGraph {
  const buses = readBuses(workflow);
  const graph = fromWorkflow(workflow.nodes, workflow.edges, {
    measured: context.measureNode,
    visualType: context.visualType,
    showDescriptions: context.showDescriptions,
    // Interface tags sit beside their ports: cards keep clear of them like of the card itself.
    tagReserve: context.workflowInterface === false ? undefined : interfaceTagReserve(workflow),
    onBus: (edge) => !!edgeBus(edge, buses)
  });
  const bus = [...buses.values()].flatMap(({ path }) =>
    path.slice(1).map((to, i) => ({
      x: Math.min(path[i][0], to[0]),
      y: Math.min(path[i][1], to[1]),
      width: Math.abs(to[0] - path[i][0]),
      height: Math.abs(to[1] - path[i][1])
    }))
  );
  return bus.length ? { ...graph, bus } : graph;
}

/**
 * The workflow with drawn buses on a new path that suits the cards, their pins gone: every bus, or
 * only the one named, which then keeps off the others.
 */
export function redrawBuses(workflow: Workflow, context: CommandContext, only?: string): Workflow {
  const scenes = busScenes(workflow);
  if (scenes.length === 0) return workflow;
  const cards = new Map(
    layoutGraphOf(workflow, context).cards.map((card): [string, BusCard] => {
      const { id, x, y, width, height } = card;
      const ports = (side: 'input' | 'output', handles: typeof card.inputs) =>
        handles.map(({ portId, dx, dy }) => ({
          id: buildHandleId(id, side, portId),
          at: [x + dx, y + dy] as BusPoint
        }));
      return [
        id,
        {
          ...{ x, y, width, height },
          inputs: ports('input', card.inputs),
          outputs: ports('output', card.outputs)
        }
      ];
    })
  );
  const card = (id: string) => cards.get(id);
  const drawn = scenes.filter((scene) => only === undefined || scene.id === only);
  const taken = scenes.filter((scene) => !drawn.includes(scene)).map((scene) => scene.path);
  let result = workflow;
  /** Work and wires still to come: each bus may use its share, and what the ones before it left. */
  let left = BUS_BUDGET;
  let wires = drawn.reduce((sum, { ends }) => sum + ends.length, 0);
  // The busiest first: the others find their way around it.
  for (const scene of drawn.sort((a, b) => b.ends.length - a.ends.length)) {
    const { ends, obstacles } = busGeometry(scene, workflow.nodes, card, card);
    const share = Math.floor((left * scene.ends.length) / Math.max(1, wires));
    const budget = { left: share };
    // A bus with nothing on it has no place of its own: it goes under the cards.
    const path =
      autoBusPath(ends, obstacles, taken, budget) ?? parkedPath(scene.path, obstacles, taken);
    left -= share - Math.max(0, budget.left);
    wires -= scene.ends.length;
    taken.push(path);
    result = reshapeBus(result, { busId: scene.id, path, pins: [] });
  }
  return result;
}
