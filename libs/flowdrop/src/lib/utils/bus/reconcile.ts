/**
 * Keeping the drawing in step with the graph.
 *
 * @module utils/bus/reconcile
 */

import type { Workflow } from '../../types/index.js';
import { buildHandleId } from '../handleIds.js';
import {
  busAttachments,
  busPorts,
  edgeBus,
  outputNode,
  readBus,
  storedBuses,
  type ReadBus
} from './read.js';
import { patchBus, putBus } from './write.js';

/** A line lives while its source node and port do; a node without metadata is unknown. */
function lineAlive(workflow: Workflow, handle: string): boolean {
  const node = outputNode(workflow.nodes, handle);
  if (!node) return false;
  if (!node.data?.metadata) return true;
  return busPorts(node, 'output').some(
    (port) => buildHandleId(node.id, 'output', port.id) === handle
  );
}

function reconcileBus(workflow: Workflow, id: string, bus: ReadBus): Partial<ReadBus> | null {
  const patch: Partial<ReadBus> = {};
  const all = Object.entries(bus.lines);
  const alive = all.filter(([, handle]) => lineAlive(workflow, handle));
  const next: ReadBus = { ...bus, lines: Object.fromEntries(alive) };
  if (alive.length < all.length) patch.lines = next.lines;

  const buses = new Map([[id, next]]);
  const fed = new Set(
    workflow.edges.filter((edge) => edgeBus(edge, buses)).map((edge) => edge.target)
  );
  const nodeIds = new Set(workflow.nodes.map((node) => node.id));
  next.plugs = bus.plugs.filter((nodeId) => nodeIds.has(nodeId) && fed.has(nodeId));
  if (next.plugs.length < bus.plugs.length) patch.plugs = next.plugs;

  const attached = new Set(busAttachments(workflow, id, next).map((item) => item.for));
  const pins = bus.pins.filter((pin) => attached.has(pin.for));
  if (pins.length < bus.pins.length) patch.pins = pins;

  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Drop what the drawing says about things that are gone: lines whose source
 * node or port is gone, plugs whose node is gone or takes nothing from the bus
 * any more, and pins of wires that are no longer drawn.
 *
 * Only `metadata.buses` changes; `nodes` and `edges` stay the same arrays.
 * Returns the workflow itself when there is nothing to drop. A bus that cannot
 * be read is kept as it is.
 */
export function reconcileBuses(workflow: Workflow): Workflow {
  let result = workflow;
  for (const [id, stored] of Object.entries(storedBuses(workflow))) {
    const bus = readBus(stored);
    const patch = bus && reconcileBus(workflow, id, bus);
    if (patch) result = putBus(result, id, patchBus(stored, patch));
  }
  return result;
}
