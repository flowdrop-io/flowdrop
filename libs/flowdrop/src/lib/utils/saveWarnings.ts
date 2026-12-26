/**
 * Warnings a backend returns with a successful save (`data.warnings`).
 *
 * @module utils/saveWarnings
 */

import type { Workflow } from '../types/index.js';
import type { SaveWarning } from '../types/events.js';

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * The usable warnings in `value`. A backend that sends none omits the field;
 * an entry without a message has nothing to show and is left out.
 */
export function parseSaveWarnings(value: unknown): SaveWarning[] {
  if (!Array.isArray(value)) return [];
  const warnings: SaveWarning[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { code, message, locator, url } = entry as Record<string, unknown>;
    if (!text(message)) continue;
    warnings.push({
      code: text(code),
      message: text(message),
      ...(text(locator) ? { locator: text(locator) } : {}),
      ...(text(url) ? { url: text(url) } : {})
    });
  }
  return warnings;
}

/**
 * Split a save response's data into the workflow and its warnings, so the
 * warnings do not travel on into the store, a draft or the next save.
 */
export function splitSaveWarnings(data: Workflow): {
  workflow: Workflow;
  warnings: SaveWarning[];
} {
  if (!('warnings' in data)) return { workflow: data, warnings: [] };
  const { warnings, ...workflow } = data as Workflow & { warnings?: unknown };
  return { workflow, warnings: parseSaveWarnings(warnings) };
}
