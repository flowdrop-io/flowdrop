/**
 * What an agent's commands do, for the person who is asked: with the names on
 * the canvas instead of ids, and a note called a note.
 *
 * Work this out before the commands run: afterwards a deleted step has no name.
 *
 * @module webmcp/approvalLines
 */

import { resolveNode } from '../commands/helpers.js';
import { buildTypeMap, type Command } from '../commands/types.js';
import { countTerms } from '../messages/terms.js';
import type { Messages } from '../messages/types.js';
import type { NodeComponentRegistry } from '../registry/nodeComponentRegistry.js';
import type { NodeMetadata, Workflow, WorkflowNode } from '../types/index.js';
import { generateNodeId } from '../utils/nodeIds.js';
import { nodeKindOf, type NodeKind } from '../utils/nodeKind.js';
import { nodeCanvasLabel } from '../utils/workflowInterface.js';
import { describeCommand, summarizeCommands } from './descriptors.js';

export interface ApprovalLinesContext {
  /** The workflow as it is before the commands run. */
  workflow: Workflow | null;
  /** The types on offer: what `add_node` adds. */
  nodeTypes: readonly NodeMetadata[];
  messages: Messages;
  /** The editor's node components, for a type that only its component makes a note. */
  registry?: NodeComponentRegistry;
}

export interface ApprovalText {
  /** One line per command. */
  lines: string[];
  /** What all of them do in one sentence; undefined for a single command. */
  summary: string | undefined;
}

/** A node as the person knows it: by the name it has now, whatever the commands rename it to. */
interface Known {
  id: string;
  label: string;
  kind: NodeKind;
}

/** The fields with a node id, or a list of them; found at any depth of a command. */
const ID_FIELDS: ReadonlySet<string> = new Set([
  'nodeId',
  'sourceNodeId',
  'targetNodeId',
  'nodeIds',
  'nodes'
]);

/** Finds the node an id in a command means. Nothing when that cannot be told. */
type Find = (id: string) => Known | undefined;

/**
 * Walk the commands in order, as the executor will, and keep for each what its
 * ids mean at that point: an id that one command frees, a later one can take.
 */
function walk(commands: readonly Command[], context: ApprovalLinesContext) {
  const types = buildTypeMap([...context.nodeTypes]);
  const all: Known[] = [];
  const knownOf = new Map<WorkflowNode, Known>();
  const know = (node: WorkflowNode, label: string, kind: NodeKind, same = false): WorkflowNode => {
    const known = { id: node.id, label, kind };
    knownOf.set(node, known);
    // A swapped step is still the one step: its name does not count twice.
    if (!same) all.push(known);
    return node;
  };

  /** The nodes at this point, or null once an undo has made that unknown. */
  let present: WorkflowNode[] | null = [...(context.workflow?.nodes ?? [])];
  for (const node of present) {
    know(node, nodeCanvasLabel(node), nodeKindOf(withTypeNow(node, types), context.registry));
  }
  /** The node a type gives, under the id the executor will give it; without one after an undo. */
  const added = (
    type: NodeMetadata,
    label: string,
    kind?: NodeKind,
    same = false
  ): WorkflowNode => {
    const data = { label, config: {}, metadata: type };
    const id = present ? generateNodeId(type.node_type_id, present) : '';
    return know(
      { id, data } as unknown as WorkflowNode,
      label,
      kind ?? nodeKindOf({ data }, context.registry),
      same
    );
  };

  const steps = commands.map((command) => {
    const before = present;
    const node = (id: string) => (before ? resolveNode(id, before) : undefined);
    const find: Find = (id) => {
      const found = node(id);
      return found && knownOf.get(found);
    };
    let adds: Known | undefined;
    switch (command.type) {
      case 'add_node': {
        const type = types.get(command.nodeTypeId);
        if (!type) break;
        const one = added(type, type.name);
        adds = knownOf.get(one);
        present = before && [...before, one];
        break;
      }
      case 'duplicate_node': {
        const of = node(command.nodeId);
        const type = of?.data?.metadata;
        if (of && type)
          present = before && [
            ...before,
            added(type, knownOf.get(of)!.label, knownOf.get(of)!.kind)
          ];
        break;
      }
      case 'swap_node': {
        const old = node(command.nodeId);
        const type = types.get(command.newTypeId);
        if (!old || !type) break;
        // Still the step the person knows, under its new id.
        const swapped = added(type, knownOf.get(old)!.label, undefined, true);
        present = before && before.map((is) => (is === old ? swapped : is));
        break;
      }
      case 'delete_node': {
        const gone = node(command.nodeId);
        present = before && before.filter((is) => is !== gone);
        break;
      }
      case 'clear':
        present = [];
        break;
      case 'undo':
      case 'redo':
        present = null;
        break;
    }
    return { command, find, adds };
  });
  return { steps, all, types };
}

/** `executable` comes from the type list: it is newer than the copy saved with a node. */
function withTypeNow(node: WorkflowNode, types: Map<string, NodeMetadata>): WorkflowNode {
  const saved = node.data?.metadata;
  const executable = saved && types.get(saved.node_type_id)?.executable;
  return executable === undefined
    ? node
    : { ...node, data: { ...node.data, metadata: { ...saved, executable } } };
}

/** What `commands` do, in the words of the editor. */
export function approvalText(
  commands: readonly Command[],
  context: ApprovalLinesContext
): ApprovalText {
  const { steps, all, types } = walk(commands, context);
  const texts = context.messages.webmcp;
  const terms = context.messages.terms;

  const uses = new Map<string, number>();
  for (const { label } of all) uses.set(label, (uses.get(label) ?? 0) + 1);
  // Names the commands give count too: after "Rename "Fetch" to "Send"", which one is "Send"?
  for (const { command, find } of steps) {
    let given: unknown;
    if (command.type === 'rename_node') given = command.label;
    else if (command.type === 'swap_node') given = types.get(command.newTypeId)?.name;
    else if (command.type === 'set_config' && command.key === 'instanceTitle')
      given = command.value;
    else continue;
    const label = String(given);
    if (find(command.nodeId)?.label !== label) uses.set(label, (uses.get(label) ?? 0) + 1);
  }
  const offered = new Map<string, number>();
  for (const { name } of context.nodeTypes) offered.set(name, (offered.get(name) ?? 0) + 1);
  /** The name of a type, with its id where another type has the same name. */
  const typeName = (type: NodeMetadata): string =>
    JSON.stringify(type.name) + (offered.get(type.name)! > 1 ? ` (${type.node_type_id})` : '');
  /** What an agent wrote, quoted unless it is plain words. */
  const plain = (text: string): string => (/^[\w .-]*$/.test(text) ? text : JSON.stringify(text));

  // The id too where the name alone does not say which one it is. Quoted as JSON, so a name
  // cannot pass for more of the line.
  const nameOf = (node: Known): string => {
    const quoted = JSON.stringify(node.label);
    return node.id && node.label !== node.id && uses.get(node.label)! > 1
      ? `${quoted} (${node.id})`
      : quoted;
  };
  /** An id says the type already. */
  const addedName = (node: Known, typeId: string): string => {
    const name = nameOf(node);
    return name === JSON.stringify(node.label) ? typeName(types.get(typeId)!) : name;
  };
  const term = (node: Known | undefined): string => terms[node?.kind ?? 'step'].one;

  const lines = steps.map(({ command, find, adds }) => {
    const name = (id: string): string => {
      const node = find(id);
      return node ? nameOf(node) : id;
    };
    /** `node:port` or `node:port>node:port`. */
    const wireName = (wire: string): string =>
      wire
        .split(/(\s*(?:->|→|>)\s*|\s+to\s+)/)
        .map((part) => part.replace(/^([^\s:]+)(?=:)/, name))
        .join('');
    /** The command with names where it has ids. Only for reading: it cannot be run. */
    const inNames = (value: unknown, field = ''): unknown => {
      if (typeof value === 'string') {
        if (ID_FIELDS.has(field)) return name(value);
        return field === 'wires' ? wireName(value) : value;
      }
      if (Array.isArray(value)) return value.map((item) => inNames(item, field));
      if (value && typeof value === 'object') {
        return Object.fromEntries(
          Object.entries(value).map(([key, item]) => [key, inNames(item, key)])
        );
      }
      return value;
    };

    switch (command.type) {
      case 'add_node':
        return texts.lineAdd({
          kind: term(adds),
          name: adds ? addedName(adds, command.nodeTypeId) : JSON.stringify(command.nodeTypeId),
          lane: command.lane === undefined ? undefined : JSON.stringify(command.lane),
          position: command.position
        });
      case 'delete_node':
        return texts.lineDelete({ kind: term(find(command.nodeId)), name: name(command.nodeId) });
      case 'disconnect_node':
        return texts.lineDisconnectAll({ name: name(command.nodeId) });
      case 'swap_node': {
        const type = types.get(command.newTypeId);
        const named = inNames(command) as typeof command;
        return describeCommand({
          ...named,
          newTypeId: type ? typeName(type) : command.newTypeId
        });
      }
      case 'set_config': {
        const named = inNames(command) as typeof command;
        return describeCommand({ ...named, key: plain(command.key) });
      }
      case 'list_nodes':
        return texts.lineList({ what: terms.step.many });
      case 'list_edges':
        return texts.lineList({ what: terms.wire.many });
      case 'list_types':
        return texts.lineListTypes;
      case 'set_lanes': {
        const named = inNames(command) as typeof command;
        const lanes = named.lanes.map((lane) => ({
          ...lane,
          name: plain(lane.name),
          nodes: lane.nodes.length ? lane.nodes : [texts.lineEmptyLane]
        }));
        return describeCommand({ ...named, lanes });
      }
      default:
        return describeCommand(inNames(command) as Command);
    }
  });

  const count = (type: 'add_node' | 'delete_node'): string => {
    const counts: Partial<Record<NodeKind, number>> = {};
    for (const { command, find, adds } of steps) {
      if (command.type !== type) continue;
      const node = command.type === 'add_node' ? adds : find(command.nodeId);
      const kind = node?.kind ?? 'step';
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    return countTerms(context.messages, counts);
  };

  return {
    lines,
    summary: summarizeCommands([...commands], texts, {
      adds: count('add_node'),
      deletes: count('delete_node')
    })
  };
}
