/**
 * Keeping node and edge objects across syncs between the canvas and the
 * workflow store.
 *
 * The store wraps every new object it is given, and xyflow and the node
 * components redraw every new object they are given. So one that did not change
 * is passed on as the object the other side already has.
 *
 * @module utils/unchangedNodes
 */

/** What the canvas puts into a node's data; no part of the workflow. */
const CALLBACKS: ReadonlySet<string> = new Set(['onConfigOpen', 'onInlineCommit']);

type Fields = Record<string, unknown>;

/** The same keys, with the same values by `===`. */
function sameFields(a: object, b: object, skip?: ReadonlySet<string>): boolean {
  const keys = (of: object) => Object.keys(of).filter((key) => !skip?.has(key));
  const own = keys(a);
  return (
    own.length === keys(b).length &&
    own.every((key) => key in b && Object.is((a as Fields)[key], (b as Fields)[key]))
  );
}

/** Whether two node data hold the same, the canvas callbacks aside. */
export function sameNodeData(a: object, b: object): boolean {
  return a === b || sameFields(a, b, CALLBACKS);
}

/** `position` and `measured` are compared by value: both sides make their own objects. */
function sameNode(a: object, b: object): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => {
    if (!(key in b)) return false;
    const x = (a as Fields)[key];
    const y = (b as Fields)[key];
    if (Object.is(x, y)) return true;
    if (key !== 'data' && key !== 'position' && key !== 'measured') return false;
    return !!x && !!y && sameFields(x, y);
  });
}

/** `next`, with the node of `current` in the place of every one that equals it. */
export function keepUnchangedNodes<T extends { id: string }>(
  next: readonly T[],
  current: readonly T[]
): T[] {
  const byId = new Map(current.map((node) => [node.id, node]));
  return next.map((node) => {
    const was = byId.get(node.id);
    return was && sameNode(node, was) ? was : node;
  });
}

/** Plain data that holds the same all the way down. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => key in b && sameValue((a as Fields)[key], (b as Fields)[key]))
  );
}

/**
 * `next`, with the edge of `current` in the place of every one that equals it,
 * and `current` itself when that is all of them in the same order.
 */
export function keepUnchangedEdges<T extends { id: string }>(next: T[], current: T[]): T[] {
  const byId = new Map(current.map((edge) => [edge.id, edge]));
  const kept = next.map((edge) => {
    const was = byId.get(edge.id);
    return was && sameValue(edge, was) ? was : edge;
  });
  const all = kept.length === current.length && kept.every((edge, i) => edge === current[i]);
  return all ? current : kept;
}
