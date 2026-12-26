/**
 * Bus commands: say what goes on a drawn bus, and let the editor decide where
 * it runs. A bus is a drawing over ordinary wires, so no command here but
 * `bus plug` adds or removes a connection. Each is one undo step, and one that
 * changes nothing writes nothing.
 *
 * @module commands/busCommands
 */

import type { Workflow, WorkflowEdge, WorkflowNode } from '../types/index.js';
import {
  addBus,
  addBusLine,
  checkLine,
  checkPlug,
  checkPutWire,
  plugBus,
  putWiresOnBus,
  removeBus,
  removeBusLine,
  renameBus,
  takeWiresOffBus,
  type BusRefusal
} from '../utils/bus/edits.js';
import { busId, busLabel } from '../utils/bus/names.js';
import { lineWires, plugReport } from '../utils/bus/offers.js';
import { busPorts, edgeBus, readBuses, storedBuses, unreadableBuses } from '../utils/bus/read.js';
import { buildHandleId, extractPortId } from '../utils/handleIds.js';
import { redrawBuses } from './busPaths.js';
import {
  fail,
  listCapped,
  nodeNotFoundMessage,
  noWorkflow,
  portNotFoundMessage,
  resolveNode,
  toShortId
} from './helpers.js';
import type {
  BusDescription,
  Command,
  CommandContext,
  CommandResult,
  CommandResultError
} from './types.js';

const REFUSALS: Record<BusRefusal, string> = {
  'unknown-bus': 'there is no such bus',
  'unknown-line': 'the bus has no such line',
  'unknown-port': 'its port is not known',
  'control-output': 'only data goes on a bus, not trigger and tool outputs',
  'event-input': 'its input only takes a trigger',
  loop: 'it would close a loop',
  'no-dynamic-inputs': 'the node takes no dynamic inputs'
};

/** What a wire of a command names: an output with all its wires, or one of them. */
interface WireRef {
  text: string;
  node: WorkflowNode;
  port: string;
  handle: string;
  edges: WorkflowEdge[];
  single: boolean;
}

type Checked<T> = { ok: true; value: T } | { ok: false; result: CommandResultError };

const no = (result: CommandResultError) => ({ ok: false as const, result });

/** `node:port`, or `node:port>node:port` (also `->`, `→` and `to`). */
const WIRE = /^(\S+?):(\S+?)(?:(?:\s*(?:->|→|>)\s*|\s+to\s+)(\S+?):(\S+))?$/;

function findWires(workflow: Workflow, wires: string[]): Checked<WireRef[]> {
  const refs: WireRef[] = [];
  for (const raw of wires) {
    const text = raw.trim();
    const match = WIRE.exec(text);
    if (!match) {
      return no(
        fail(
          'INVALID_ARGUMENT',
          `'${text}' is not a wire. Write node.1:output for all wires of an output, or node.1:output>other.1:input for one.`
        )
      );
    }
    const [, nodeId, port, targetId, targetPort] = match;
    const node = resolveNode(nodeId, workflow.nodes);
    if (!node) return no(fail('NODE_NOT_FOUND', nodeNotFoundMessage(nodeId, workflow.nodes)));
    if (!node.data?.metadata || !busPorts(node, 'output').some(({ id }) => id === port)) {
      return no(fail('PORT_NOT_FOUND', portNotFoundMessage(node, port, 'output')));
    }
    const handle = buildHandleId(node.id, 'output', port);
    let edges = workflow.edges.filter((edge) => edge.sourceHandle === handle);
    if (targetId) {
      const target = resolveNode(targetId, workflow.nodes);
      if (!target) return no(fail('NODE_NOT_FOUND', nodeNotFoundMessage(targetId, workflow.nodes)));
      const targetHandle = buildHandleId(target.id, 'input', targetPort);
      edges = edges.filter((edge) => edge.targetHandle === targetHandle);
      if (edges.length === 0) {
        return no(
          fail('INVALID_CONNECTION', `There is no wire ${text}. Connect the two ports first.`)
        );
      }
    }
    refs.push({ text, node, port, handle, edges, single: targetId !== undefined });
  }
  if (refs.length === 0) return no(fail('INVALID_ARGUMENT', 'Name at least one wire.'));
  return { ok: true, value: refs };
}

const cannotRead = () =>
  fail(
    'INVALID_ARGUMENT',
    'What is stored in metadata.buses cannot be read, so it is left as it is.'
  );

/** The bus with this id, else the one with this name. */
function findBus(workflow: Workflow, wanted: string): Checked<{ id: string; name: string }> {
  if (unreadableBuses(workflow)) return no(cannotRead());
  const all = [...readBuses(workflow)].map(([id, { label }]) => ({ id, name: label }));
  const name = wanted.trim().toLowerCase();
  const named = all.filter((bus) => bus.name.toLowerCase() === name);
  const bus = all.find(({ id }) => id === wanted.trim());
  const found = bus ?? (named.length === 1 ? named[0] : undefined);
  if (found) return { ok: true, value: found };
  const known = listCapped((named.length ? named : all).map((b) => `${b.id} (${b.name})`));
  return no(
    fail(
      'INVALID_ARGUMENT',
      named.length
        ? `More than one bus is called '${wanted}'. Use the id: ${known}.`
        : `Bus '${wanted}' not found. ${all.length ? `The buses: ${known}.` : 'There is no bus yet.'}`
    )
  );
}

/** The bus an output is on, if any. */
export function busOfOutput(
  workflow: Workflow,
  handle: string
): { id: string; name: string } | null {
  for (const [id, bus] of readBuses(workflow)) {
    if (Object.values(bus.lines).some(({ from }) => from === handle))
      return { id, name: bus.label };
  }
  return null;
}

export function describeBuses(workflow: Workflow): BusDescription[] {
  return [...readBuses(workflow)].map(([id, bus]) => ({
    busId: id,
    name: bus.label,
    lines: lineWires(workflow, id).map(({ line, source, port, targets }) => ({
      line,
      from: `${toShortId(source.id)}:${port}`,
      to: targets.map((target) => `${toShortId(target.node.id)}:${target.port}`)
    })),
    plugged: bus.plugs
      .filter((plug) => workflow.nodes.some((node) => node.id === plug.node))
      .map((plug) => toShortId(plug.node))
  }));
}

/** Write what changed as one undo step, and report the bus as it is now. */
function done(
  context: CommandContext,
  before: Workflow,
  after: Workflow,
  message: string,
  id?: string
): CommandResult {
  if (after !== before) {
    context.dispatch.batchUpdate({
      ...(after.nodes !== before.nodes && { nodes: after.nodes }),
      ...(after.edges !== before.edges && { edges: after.edges }),
      metadata: { buses: after.metadata?.buses }
    });
  }
  const bus = describeBuses(after).find((item) => item.busId === id);
  return { ok: true, message, ...(bus && { data: { bus } }) };
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/**
 * Put the wires on a bus. A wire named on its own must be able to go on; of an
 * output, the wires that cannot stay as they are and are counted in `note`. A
 * wire on another bus moves, which `note` says too.
 */
function put(
  workflow: Workflow,
  id: string,
  refs: WireRef[]
): Checked<{ next: Workflow; moved: number; note: string }> {
  const buses = readBuses(workflow);
  const wanted = new Set<string>();
  const stay = new Map<string, number>();
  /** The wires that come from each other bus. */
  const from = new Map<string, Set<string>>();
  let next = workflow;
  for (const { text, node, port, edges, single } of refs) {
    const line = checkLine(workflow, { busId: id, nodeId: node.id, portId: port });
    if (line) return no(fail('INVALID_ARGUMENT', `${text} cannot go on a bus: ${REFUSALS[line]}.`));
    for (const edge of edges) {
      const on = edgeBus(edge, buses)?.bus;
      if (on === id) continue;
      const refusal = checkPutWire(workflow, { busId: id, edgeId: edge.id });
      const why = refusal && REFUSALS[refusal];
      if (!why) {
        wanted.add(edge.id);
        if (on) from.set(on, (from.get(on) ?? new Set()).add(edge.id));
      } else if (single)
        return no(fail('INVALID_ARGUMENT', `${text} cannot go on the bus: ${why}.`));
      else stay.set(why, (stay.get(why) ?? 0) + 1);
    }
    // An output without a wire that goes on starts a line, for inputs to come.
    if (!single && edges.length === 0) {
      next = addBusLine(next, { busId: id, nodeId: node.id, portId: port });
    }
  }
  next = putWiresOnBus(next, { busId: id, edgeIds: [...wanted] });
  const note = [
    ...[...from].map(
      ([bus, { size }]) => ` ${count(size, 'wire')} came off bus '${buses.get(bus)?.label}'.`
    ),
    ...[...stay].map(
      ([why, n]) => ` ${count(n, 'wire')} left as ${n === 1 ? 'it is' : 'they are'}: ${why}.`
    )
  ].join('');
  return { ok: true, value: { next, moved: wanted.size, note } };
}

export function executeBusList(context: CommandContext): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const buses = describeBuses(workflow);
  const rows = buses.flatMap(({ busId: id, name, lines, plugged }) => [
    `${id} "${name}"${plugged.length ? `, plugged into ${plugged.join(', ')}` : ''}${lines.length ? '' : ': nothing on it'}`,
    ...lines.map(({ from, to }) => `  ${from} -> ${to.join(', ') || 'nobody yet'}`)
  ]);
  return { ok: true, message: rows.join('\n') || 'No buses', data: { buses } };
}

export function executeBusCreate(
  command: Extract<Command, { type: 'bus_create' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  if (unreadableBuses(workflow)) return cannotRead();
  const refs = findWires(workflow, command.wires);
  if (!refs.ok) return refs.result;

  const labels = [...readBuses(workflow).values()].map(({ label }) => label);
  const label = busLabel(command.name?.trim() || 'Bus', labels);
  const id = busId(Object.keys(storedBuses(workflow)));
  // Any path will do: it is drawn around the cards once the wires are on it.
  const path: [number, number][] = [
    [0, 0],
    [0, 200]
  ];
  const added = put(addBus(workflow, { busId: id, label, path }), id, refs.value);
  if (!added.ok) return added.result;
  const { next, moved, note } = added.value;
  const lines = Object.keys(readBuses(next).get(id)?.lines ?? {}).length;
  if (lines === 0) return fail('INVALID_ARGUMENT', `Nothing to put on a new bus.${note}`);
  return done(
    context,
    workflow,
    redrawBuses(next, context, id),
    `Created bus '${label}' (${id}) with ${count(lines, 'output')} and ${count(moved, 'wire')}.${note}`,
    id
  );
}

export function executeBusPut(
  command: Extract<Command, { type: 'bus_put' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const bus = findBus(workflow, command.bus);
  if (!bus.ok) return bus.result;
  const refs = findWires(workflow, command.wires);
  if (!refs.ok) return refs.result;
  const { id, name } = bus.value;
  const result = put(workflow, id, refs.value);
  if (!result.ok) return result.result;
  const { next, moved, note } = result.value;
  const what =
    next === workflow
      ? `Nothing to put on bus '${name}'.`
      : moved
        ? `Put ${count(moved, 'wire')} on bus '${name}'.`
        : `Put on bus '${name}'; nothing takes it yet.`;
  return done(context, workflow, next, `${what}${note}`, id);
}

export function executeBusTakeOff(
  command: Extract<Command, { type: 'bus_take_off' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const refs = findWires(workflow, command.wires);
  if (!refs.ok) return refs.result;
  const buses = readBuses(workflow);
  const edges = refs.value.flatMap((ref) => ref.edges).filter((edge) => edgeBus(edge, buses));
  const edgeIds = [...new Set(edges.map((edge) => edge.id))];
  let next = takeWiresOffBus(workflow, { edgeIds });
  // An output named as a whole leaves the bus, so its line goes too.
  for (const ref of refs.value.filter(({ single }) => !single)) {
    for (const [id, bus] of buses) {
      for (const [line, { from }] of Object.entries(bus.lines)) {
        if (from === ref.handle) next = removeBusLine(next, { busId: id, line });
      }
    }
  }
  const message =
    next === workflow
      ? 'None of them is on a bus.'
      : edgeIds.length
        ? `Took ${count(edgeIds.length, 'wire')} off the bus.`
        : 'Took it off the bus.';
  return done(context, workflow, next, message);
}

export function executeBusPlug(
  command: Extract<Command, { type: 'bus_plug' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const bus = findBus(workflow, command.bus);
  if (!bus.ok) return bus.result;
  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) return fail('NODE_NOT_FOUND', nodeNotFoundMessage(command.nodeId, workflow.nodes));
  const { id, name } = bus.value;
  const refusal = checkPlug(workflow, { busId: id, nodeId: node.id });
  if (refusal) {
    return fail(
      'INVALID_ARGUMENT',
      `Bus '${name}' cannot be plugged into ${toShortId(node.id)}: ${REFUSALS[refusal]}.`
    );
  }
  const next = plugBus(workflow, { busId: id, nodeId: node.id });
  const { plugged, loops, config } = plugReport(workflow, next, id, node.id);
  const after = readBuses(next);
  const inputs = next.edges
    .filter((edge) => edge.target === node.id && edgeBus(edge, after)?.bus === id)
    .map((edge) => extractPortId(edge.targetHandle) ?? '');
  const notes = [
    loops.length ? ` Left out, would loop: ${loops.join(', ')}.` : '',
    ...config.map(({ label, value }) => ` ${label} set to ${value}.`)
  ].join('');
  return done(
    context,
    workflow,
    next,
    (next === workflow
      ? `Nothing to plug into ${toShortId(node.id)}.`
      : `Plugged bus '${name}' into ${toShortId(node.id)}: ${count(plugged, 'line')} (inputs ${listCapped(inputs)}).`) +
      notes,
    id
  );
}

export function executeBusRename(
  command: Extract<Command, { type: 'bus_rename' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const bus = findBus(workflow, command.bus);
  if (!bus.ok) return bus.result;
  const name = command.name.trim();
  if (!name) return fail('INVALID_ARGUMENT', 'A bus needs a name.');
  const taken = [...readBuses(workflow)].some(
    ([id, { label }]) => id !== bus.value.id && label.trim().toLowerCase() === name.toLowerCase()
  );
  if (taken) return fail('INVALID_ARGUMENT', `There is already a bus "${name}".`);
  const next = renameBus(workflow, { busId: bus.value.id, label: name });
  return done(
    context,
    workflow,
    next,
    next === workflow
      ? `The bus is called '${name}' already`
      : `Renamed bus '${bus.value.name}' to '${name}'`,
    bus.value.id
  );
}

export function executeBusDelete(
  command: Extract<Command, { type: 'bus_delete' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return noWorkflow();
  const bus = findBus(workflow, command.bus);
  if (!bus.ok) return bus.result;
  const next = removeBus(workflow, { busId: bus.value.id });
  return done(context, workflow, next, `Deleted bus '${bus.value.name}'. Its wires stay.`);
}
