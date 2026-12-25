/**
 * Names on a bus: line names, the dynamic inputs they feed, and bus ids.
 *
 * @module utils/bus/names
 */

/** Port names that mean something of their own. */
const RESERVED_NAMES = ['trigger', 'tool', 'error', 'event', 'loop_back', 'ports'];

function unique(base: string, taken: ReadonlySet<string>): string {
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}_${n}`;
  return name;
}

/**
 * A legal dynamic port name (a letter, then letters, digits and underscores)
 * made from `wanted`, not reserved and not one of `taken`.
 */
export function busPortName(wanted: string, taken: Iterable<string> = []): string {
  const safe = wanted.replace(/[^A-Za-z0-9_]/g, '_');
  const base = /^[A-Za-z]/.test(safe) ? safe : `line_${safe}`.replace(/_+$/, '');
  return unique(base, new Set([...RESERVED_NAMES, ...taken]));
}

/** A free bus id. Ids are config keys, so they never contain a dot. */
export function busId(taken: Iterable<string>): string {
  return unique('bus', new Set(taken));
}
