/**
 * Names on a bus: line names, the dynamic inputs they feed, and bus ids.
 *
 * @module utils/bus/names
 */

/**
 * Names a dynamic port may not have (spec DYN-3). The list is what the FlowDrop
 * Drupal backend refuses (`ReservedName::forbiddenPortNames()`), plus `event`
 * (the trigger event input, spec SCH-47) and `engine`. Names starting with two
 * underscores are reserved too; a name made here always starts with a letter.
 */
export const RESERVED_PORT_NAMES: readonly string[] = [
  'input',
  'output',
  'trigger',
  'tool',
  'loop_back',
  'error',
  'active_branches',
  'artifacts',
  'branches',
  'nodeType',
  'instanceTitle',
  'instanceDescription',
  'maxRetries',
  'ports',
  'dynamicInputs',
  'dynamicOutputs',
  'event',
  'engine'
];

export function unique(base: string, taken: ReadonlySet<string>): string {
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}_${n}`;
  return name;
}

/**
 * A line name made from `wanted`: a letter, then letters, digits and
 * underscores, and not one of `taken`. A line is not a port, so a reserved port
 * name is fine here.
 */
export function busLineName(wanted: string, taken: Iterable<string> = []): string {
  const safe = wanted.replace(/[^A-Za-z0-9_]/g, '_');
  const base = /^[A-Za-z]/.test(safe) ? safe : `line_${safe}`.replace(/_+$/, '');
  return unique(base, new Set(taken));
}

/**
 * The name of a dynamic input made for a line: a legal, free and unreserved port
 * name. A reserved name is prefixed, and so is one starting with `loop_back`,
 * since a target handle that contains it counts as a loopback input.
 */
export function busInputName(line: string, taken: Iterable<string> = []): string {
  const reserved = RESERVED_PORT_NAMES.includes(line) || line.startsWith('loop_back');
  return busLineName(reserved ? `line_${line}` : line, taken);
}

/**
 * Whether a name can be the id of a drawing, which is a config key: a dot is
 * refused there, a number would make PHP save the map as a list, and
 * `__proto__` would be lost.
 */
export function isConfigKey(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(value);
}

/**
 * A free bus id. `taken` includes the ids that edges name, so a new bus does not
 * pick up leftover edges of one that is gone. Ids never contain a dot.
 */
export function busId(taken: Iterable<string>): string {
  return unique('bus', new Set(taken));
}

/** The name a new bus gets: `base`, then "`base` 2", "`base` 3", the first one free. */
export function busLabel(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let label = base;
  for (let n = 2; used.has(label); n++) label = `${base} ${n}`;
  return label;
}
