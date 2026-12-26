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
  // Some backends answer with less than the workflow, such as its id.
  if (typeof data !== 'object' || data === null || !('warnings' in data)) {
    return { workflow: data, warnings: [] };
  }
  const { warnings, ...workflow } = data as Workflow & { warnings?: unknown };
  return { workflow, warnings: parseSaveWarnings(warnings) };
}

const CARRY_PREFIX = 'flowdrop:save-warnings:';
/** How long warnings wait for the editor of the saved workflow to open. */
const CARRY_TTL_MS = 5 * 60 * 1000;

/**
 * Keep the warnings of `workflowId` across a page load, in this tab. Does
 * nothing where `sessionStorage` is missing or refuses the write.
 */
export function carrySaveWarnings(workflowId: string, warnings: SaveWarning[]): void {
  try {
    sessionStorage.setItem(
      CARRY_PREFIX + workflowId,
      JSON.stringify({ expires: Date.now() + CARRY_TTL_MS, warnings })
    );
  } catch {
    // The notice is lost with the page, the save is not affected.
  }
}

/**
 * The warnings carried for `workflowId`, handed out once. Expired and
 * unreadable entries are removed, whichever workflow they belong to.
 */
export function takeCarriedSaveWarnings(workflowId: string): SaveWarning[] {
  let found: SaveWarning[] = [];
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(CARRY_PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      let entry: { expires?: unknown; warnings?: unknown } | null = null;
      try {
        entry = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      } catch {
        // Not ours to read: removed below.
      }
      const live = typeof entry?.expires === 'number' && entry.expires > Date.now();
      const wanted = key === CARRY_PREFIX + workflowId;
      if (live && !wanted) continue;
      sessionStorage.removeItem(key);
      if (live) found = parseSaveWarnings(entry?.warnings);
    }
  } catch {
    // No storage: nothing was carried.
  }
  return found;
}
