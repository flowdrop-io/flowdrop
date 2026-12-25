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
  isPlugEdge,
  isPin,
  outputNode,
  readBus,
  storedBuses,
  storedLines,
  storedList,
  type ReadBus
} from './read.js';
import { patchBus, putBus } from './write.js';

/**
 * A line lives while its source node and port do. A node whose metadata states
 * no outputs is of an unknown type (a backend that cannot resolve it sends only
 * the type id), so its lines stay.
 */
function lineAlive(workflow: Workflow, handle: string): boolean {
  const node = outputNode(workflow.nodes, handle);
  if (!node) return false;
  if (!Array.isArray(node.data?.metadata?.outputs)) return true;
  return busPorts(node, 'output').some(
    (port) => buildHandleId(node.id, 'output', port.id) === handle
  );
}

/** The members of a stored entry to rewrite, with only what is gone taken out. */
function reconcileBus(
  workflow: Workflow,
  id: string,
  stored: unknown,
  bus: ReadBus
): Partial<Record<keyof ReadBus, unknown>> | null {
  const patch: Partial<Record<keyof ReadBus, unknown>> = {};
  const dead = new Set(
    Object.entries(bus.lines)
      .filter(([, handle]) => !lineAlive(workflow, handle))
      .map(([line]) => line)
  );
  const next: ReadBus = {
    ...bus,
    lines: Object.fromEntries(Object.entries(bus.lines).filter(([line]) => !dead.has(line)))
  };
  if (dead.size > 0) {
    patch.lines = Object.fromEntries(
      Object.entries(storedLines(stored)).filter(([line]) => !dead.has(line))
    );
  }

  const buses = new Map([[id, next]]);
  // The nodes that take the bus through a dynamic input; any other wire does not count.
  const fed = new Set(
    workflow.edges
      .filter((edge) => edgeBus(edge, buses) && isPlugEdge(edge, next, workflow.nodes))
      .map((edge) => edge.target)
  );
  const nodeIds = new Set(workflow.nodes.map((node) => node.id));
  next.plugs = bus.plugs.filter((nodeId) => nodeIds.has(nodeId) && fed.has(nodeId));
  if (next.plugs.length < bus.plugs.length) {
    patch.plugs = storedList(stored, 'plugs').filter(
      (entry) => typeof entry !== 'string' || next.plugs.includes(entry)
    );
  }

  const attached = new Set(busAttachments(workflow, id, next).map((item) => item.for));
  const gone = (pin: unknown) => isPin(pin) && !attached.has(pin.for);
  if (bus.pins.some(gone)) {
    patch.pins = storedList(stored, 'pins').filter((pin) => !gone(pin));
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Drop what the drawing says about things that are gone: lines whose source
 * node or port is gone, plugs whose node is gone or takes nothing from the bus
 * through a dynamic input any more, and pins of wires that are no longer drawn.
 *
 * Only `metadata.buses` changes; `nodes` and `edges` stay the same arrays.
 * Returns the workflow itself when there is nothing to drop. A bus that cannot
 * be read is kept as it is.
 */
export function reconcileBuses(workflow: Workflow): Workflow {
  let result = workflow;
  for (const [id, stored] of Object.entries(storedBuses(workflow))) {
    const bus = readBus(stored);
    const patch = bus && reconcileBus(workflow, id, stored, bus);
    if (patch) result = putBus(result, id, patchBus(stored, patch));
  }
  return result;
}
