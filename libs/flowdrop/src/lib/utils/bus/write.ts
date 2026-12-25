/**
 * Writing `metadata.buses`: the one place that keeps empty members out of the
 * saved data and unknown members in it.
 *
 * @module utils/bus/write
 */

import type { Workflow, WorkflowBus } from '../../types/index.js';
import { isRecord, storedBuses } from './read.js';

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
 * undefined. `metadata.buses` goes with the last bus.
 */
export function putBus(
  workflow: Workflow,
  id: string,
  entry: Record<string, unknown> | undefined
): Workflow {
  const buses = { ...storedBuses(workflow) };
  if (entry) buses[id] = entry;
  else delete buses[id];
  const metadata = { ...workflow.metadata };
  if (isEmpty(buses)) delete metadata.buses;
  else metadata.buses = buses as Record<string, WorkflowBus>;
  return { ...workflow, metadata };
}
