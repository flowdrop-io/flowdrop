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
  edgeKey,
  isCableEdge,
  isPin,
  outputNode,
  readBus,
  readPlug,
  storedBuses,
  storedLines,
  storedList,
  wireKey
} from './read.js';
import { addWire, mapWires, patchBus, putBus } from './write.js';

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

/** A stored entry with only what is gone taken out; the entry itself when nothing is. */
function reconcileBus(
  workflow: Workflow,
  id: string,
  stored: unknown,
  wires: ReadonlySet<string | null>
): unknown {
  const bus = readBus(stored);
  if (!bus) return stored;
  let result = stored;

  const dead = new Set(
    Object.entries(bus.lines)
      .filter(([, { from }]) => !lineAlive(workflow, from))
      .map(([line]) => line)
  );
  if (dead.size > 0) {
    const lines = Object.entries(storedLines(stored)).filter(([line]) => !dead.has(line));
    result = patchBus(stored, { lines: Object.fromEntries(lines) });
  }
  result = mapWires(result, (from, to) => (wires.has(wireKey(from, to)) ? to : null));

  // A plug lives while its cable feeds a dynamic input; wires left of it are the bus's own.
  const settled = readBus(result)!;
  const fed = new Set(
    workflow.edges
      .filter((edge) => isCableEdge(edge, settled, workflow.nodes))
      .map((edge) => edge.target)
  );
  const loose = settled.plugs.filter((plug) => !fed.has(plug.node));
  if (loose.length > 0) {
    const plugs = storedList(result, 'plugs').filter((entry) => {
      const plug = readPlug(entry);
      return !plug || fed.has(plug.node);
    });
    result = patchBus(result, { plugs });
    for (const [line, handle] of loose.flatMap((plug) => Object.entries(plug.inputs))) {
      result = addWire(result, line, handle);
    }
  }

  const next = readBus(result)!;
  if (next.pins.length > 0) {
    const attached = new Set(busAttachments(workflow, id, next).map((item) => item.for));
    const gone = (pin: unknown) => isPin(pin) && !attached.has(pin.for);
    if (next.pins.some(gone)) {
      result = patchBus(result, { pins: storedList(result, 'pins').filter((pin) => !gone(pin)) });
    }
  }
  return result;
}

/**
 * Drop what the drawing says about things that are gone: lines whose source
 * node or port is gone, wires no edge answers to, the cable of a node that
 * takes nothing through a dynamic input any more, and pins of wires that are no
 * longer drawn.
 *
 * Only `metadata.buses` changes; `nodes` and `edges` stay the same arrays.
 * Returns the workflow itself when there is nothing to drop. A bus that cannot
 * be read is kept as it is.
 */
export function reconcileBuses(workflow: Workflow): Workflow {
  const entries = Object.entries(storedBuses(workflow));
  if (entries.length === 0) return workflow;
  const wires = new Set(workflow.edges.map(edgeKey));
  let result = workflow;
  for (const [id, stored] of entries) {
    const next = reconcileBus(result, id, stored, wires);
    if (next !== stored) result = putBus(result, id, next as Record<string, unknown>);
  }
  return result;
}
