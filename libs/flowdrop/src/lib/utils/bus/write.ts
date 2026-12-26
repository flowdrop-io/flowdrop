/**
 * Writing `metadata.buses`: the one place that keeps empty members out of the
 * saved data and unknown members in it.
 *
 * @module utils/bus/write
 */

import type { Workflow, WorkflowBus } from '../../types/index.js';
import {
  isRecord,
  readLine,
  readPlug,
  storedBuses,
  storedLines,
  storedList,
  unreadableBuses
} from './read.js';

function isEmpty(value: unknown): boolean {
  if (Array.isArray(value)) return value.length === 0;
  return isRecord(value) && Object.keys(value).length === 0;
}

/** A stored bus entry with some members replaced; an empty member is removed. */
export function patchBus(
  stored: unknown,
  patch: Partial<Record<keyof WorkflowBus, unknown>>
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(isRecord(stored) ? stored : {}), ...patch };
  for (const key of Object.keys(patch)) {
    if (isEmpty(next[key])) delete next[key];
  }
  return next;
}

/**
 * The workflow with one stored bus entry set, or removed when `entry` is
 * undefined. `metadata.buses` goes with the last bus. When it holds something
 * that is no map of buses, nothing is written: it is not ours to replace.
 */
export function putBus(
  workflow: Workflow,
  id: string,
  entry: Record<string, unknown> | undefined
): Workflow {
  if (unreadableBuses(workflow)) return workflow;
  const buses = { ...storedBuses(workflow) };
  if (entry) buses[id] = entry;
  else delete buses[id];
  const metadata = { ...workflow.metadata };
  if (isEmpty(buses)) delete metadata.buses;
  else metadata.buses = buses as Record<string, WorkflowBus>;
  return { ...workflow, metadata };
}

/** A stored bus entry whose line also has its own wire to an input. */
export function addWire(stored: unknown, line: string, handle: string): Record<string, unknown> {
  const lines = storedLines(stored);
  const entry = lines[line];
  const to = readLine(entry)?.to ?? [];
  if (!isRecord(entry) || to.includes(handle)) return patchBus(stored, {});
  return patchBus(stored, { lines: { ...lines, [line]: { ...entry, to: [...to, handle] } } });
}

/** A stored bus entry with inputs, by line, added to a node's cable. */
export function addPlugInputs(
  stored: unknown,
  nodeId: string,
  inputs: Record<string, string>
): Record<string, unknown> {
  const plugs = storedList(stored, 'plugs');
  const at = plugs.findIndex((entry) => readPlug(entry)?.node === nodeId);
  if (at < 0) return patchBus(stored, { plugs: [...plugs, { node: nodeId, inputs }] });
  const entry = plugs[at] as Record<string, unknown>;
  const next = { ...entry, inputs: { ...(entry.inputs as object), ...inputs } };
  return patchBus(stored, { plugs: plugs.map((plug, i) => (i === at ? next : plug)) });
}

/**
 * A stored bus entry with the end of each wire it lists replaced, or the wire
 * left out where `end` returns null. Inputs of a line that is gone are left
 * out, and a plug goes with its last input. What cannot be read stays. Returns
 * the entry itself when nothing changes.
 */
export function mapWires(
  stored: unknown,
  end: (from: string, to: string) => string | null
): unknown {
  const lines = storedLines(stored);
  let changed = false;

  const nextLines = Object.entries(lines).map(([name, entry]): [string, unknown] => {
    const line = readLine(entry);
    if (!line) return [name, entry];
    const to = line.to.flatMap((handle) => end(line.from, handle) ?? []);
    if (to.length === line.to.length && to.every((handle, i) => handle === line.to[i])) {
      return [name, entry];
    }
    changed = true;
    const { to: _to, ...rest } = entry as Record<string, unknown>;
    return [name, to.length > 0 ? { ...rest, to: [...new Set(to)] } : rest];
  });

  const nextPlugs = storedList(stored, 'plugs').flatMap((entry) => {
    const plug = readPlug(entry);
    if (!plug) return [entry];
    const before = Object.entries(plug.inputs);
    const after = before.flatMap(([name, handle]): [string, string][] => {
      if (!Object.hasOwn(lines, name)) return [];
      const line = readLine(lines[name]);
      const to = line ? end(line.from, handle) : handle;
      return to === null ? [] : [[name, to]];
    });
    const same = after.length === before.length && after.every(([, to], i) => to === before[i][1]);
    if (same && after.length > 0) return [entry];
    changed = true;
    return after.length > 0 ? [{ ...(entry as object), inputs: Object.fromEntries(after) }] : [];
  });

  if (!changed) return stored;
  return patchBus(stored, { lines: Object.fromEntries(nextLines), plugs: nextPlugs });
}
