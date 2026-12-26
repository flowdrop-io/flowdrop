/**
 * Carrying the drawn buses and lanes over to new node ids.
 *
 * @module utils/drawingIds
 */

import { isRecord } from './bus/read.js';

type Ids = ReadonlyMap<string, string>;

/** The node a handle id belongs to, or `''` when no node has it. */
function handleNode(handle: string, ids: Ids): string {
  // Node ids and port names may contain the separators: the longest id wins.
  let node = '';
  for (const id of ids.keys()) {
    const own = handle.startsWith(`${id}-input-`) || handle.startsWith(`${id}-output-`);
    if (own && id.length > node.length) node = id;
  }
  return node;
}

/** A handle id with its node part replaced; unchanged when no node has it. */
export function renameHandle(handle: string, ids: Ids): string {
  const node = handleNode(handle, ids);
  return node ? ids.get(node)! + handle.slice(node.length) : handle;
}

/** Change the members of a stored object that are there; the rest stays as it is. */
function change(value: unknown, changes: Record<string, (member: unknown) => unknown>): unknown {
  if (!isRecord(value)) return value;
  const next = { ...value };
  for (const [key, to] of Object.entries(changes)) {
    if (Object.hasOwn(next, key)) next[key] = to(next[key]);
  }
  return next;
}

const each = (value: unknown, to: (entry: unknown) => unknown): unknown =>
  Array.isArray(value) ? value.map(to) : value;

const entries = (value: unknown, to: (entry: unknown) => unknown): unknown =>
  isRecord(value)
    ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, to(entry)]))
    : value;

/** Stored `metadata.buses` for renamed nodes, without the lines of no node. What cannot be read stays. */
export function renameBusIds(buses: unknown, ids: Ids): unknown {
  const node = (value: unknown) => (typeof value === 'string' ? (ids.get(value) ?? value) : value);
  const handle = (value: unknown) => (typeof value === 'string' ? renameHandle(value, ids) : value);
  // A pin is for a wire, by its handle, or for a cable, by its node.
  const either = (value: unknown) =>
    typeof value === 'string' ? (ids.get(value) ?? renameHandle(value, ids)) : value;
  // Kept, a line from no node could name one of the new nodes.
  const ofNodes = (lines: unknown) =>
    isRecord(lines)
      ? Object.fromEntries(
          Object.entries(lines).filter(
            ([, line]) =>
              !isRecord(line) || typeof line.from !== 'string' || handleNode(line.from, ids) !== ''
          )
        )
      : lines;
  return entries(buses, (bus) =>
    change(bus, {
      lines: (lines) =>
        entries(ofNodes(lines), (line) =>
          change(line, { from: handle, to: (to) => each(to, handle) })
        ),
      plugs: (plugs) =>
        each(plugs, (plug) => change(plug, { node, inputs: (inputs) => entries(inputs, handle) })),
      pins: (pins) => each(pins, (pin) => change(pin, { for: either }))
    })
  );
}

/** Stored `metadata.swimlanes` for renamed nodes; ids of no node are left out. */
export function renameSwimlaneIds(sets: unknown, ids: Ids): unknown {
  // Kept, an id of no node could name one of the new nodes.
  const members = (nodes: unknown) =>
    Array.isArray(nodes) ? nodes.flatMap((id) => ids.get(id as string) ?? []) : nodes;
  return entries(sets, (set) =>
    change(set, { lanes: (lanes) => each(lanes, (lane) => change(lane, { nodes: members })) })
  );
}
