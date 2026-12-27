import type { IconData } from './types.js';

/**
 * Stands in for an icon that is not available: a dashed tile with a dot. Calm on purpose,
 * since the node or button it is on works; no question mark, cross or warning sign, which
 * would say something about the node.
 */
export const placeholderIcon: IconData = {
  width: 24,
  height: 24,
  body:
    '<rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" ' +
    'stroke-width="1.75" stroke-linecap="round" stroke-dasharray="3 3.1"/>' +
    '<circle cx="12" cy="12" r="1.75" fill="currentColor"/>'
};

const reported = new Set<string>();

/** True the first time a name is given: a workflow may show the same icon many times. */
export function reportOnce(name: string): boolean {
  if (reported.has(name)) return false;
  reported.add(name);
  return true;
}
