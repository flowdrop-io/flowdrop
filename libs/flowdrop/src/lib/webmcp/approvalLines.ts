/**
 * What an agent's commands do, for the person who is asked: with the names on
 * the canvas instead of ids, and a note called a note.
 *
 * Work this out before the commands run: afterwards a deleted step has no name.
 *
 * @module webmcp/approvalLines
 */

import type { Command } from '../commands/types.js';
import { countTerms, defaultTerms } from '../messages/terms.js';
import type { Messages } from '../messages/types.js';
import type { NodeComponentRegistry } from '../registry/nodeComponentRegistry.js';
import type { NodeMetadata, Workflow, WorkflowNode } from '../types/index.js';
import { generateNodeId } from '../utils/nodeIds.js';
import { nodeKind, nodeKindOf, type NodeKind } from '../utils/nodeKind.js';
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

interface Known {
  label: string;
  kind: NodeKind;
  typeId: string;
}

/** The field with a node id, or a list of them, by name; found at any depth of a command. */
const ID_FIELDS: ReadonlySet<string> = new Set([
  'nodeId',
  'sourceNodeId',
  'targetNodeId',
  'nodeIds',
  'nodes'
]);

/**
 * The nodes the commands can name: those of the workflow, and those the
 * commands add, under the ids they will get.
 */
function nodesNamed(commands: readonly Command[], context: ApprovalLinesContext) {
  const known = new Map<string, Known>();
  const types = new Map(context.nodeTypes.map((type) => [type.node_type_id, type]));
  let present: WorkflowNode[] = [...(context.workflow?.nodes ?? [])];
  for (const node of present) {
    known.set(node.id, {
      label: nodeCanvasLabel(node),
      kind: nodeKindOf(withTypeNow(node, types), context.registry),
      typeId: node.data?.metadata?.node_type_id ?? ''
    });
  }

  /** What each `add_node` adds, by its place in the list. */
  const added = new Map<number, string>();
  const add = (typeId: string, is: Known): string => {
    const id = generateNodeId(typeId, present);
    known.set(id, is);
    present = [
      ...present,
      { id, data: { metadata: { node_type_id: typeId } } } as unknown as WorkflowNode
    ];
    return id;
  };
  commands.forEach((command, at) => {
    if (command.type === 'add_node') {
      const type = types.get(command.nodeTypeId);
      added.set(
        at,
        add(command.nodeTypeId, {
          label: type?.name ?? command.nodeTypeId,
          kind: nodeKind(type),
          typeId: command.nodeTypeId
        })
      );
    } else if (command.type === 'duplicate_node') {
      const of = known.get(command.nodeId);
      if (of) add(of.typeId, of);
    } else if (command.type === 'delete_node') {
      present = present.filter((node) => node.id !== command.nodeId);
    }
  });
  return { known, added };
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
  const { known, added } = nodesNamed(commands, context);
  const texts = context.messages.webmcp;
  const terms = context.messages.terms ?? defaultTerms;

  const uses = new Map<string, number>();
  for (const { label } of known.values()) uses.set(label, (uses.get(label) ?? 0) + 1);
  // The id too where the name alone does not say which one it is.
  const name = (id: string): string => {
    const node = known.get(id);
    if (!node) return id;
    const quoted = JSON.stringify(node.label);
    return node.label !== id && uses.get(node.label)! > 1 ? `${quoted} (${id})` : quoted;
  };
  const term = (id: string): string => terms[known.get(id)?.kind ?? 'step'].one;

  /** The command with names where it has ids. Only for reading: it cannot be run. */
  const inNames = (value: unknown, field = ''): unknown => {
    if (typeof value === 'string') return ID_FIELDS.has(field) ? name(value) : value;
    if (Array.isArray(value)) return value.map((item) => inNames(item, field));
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, inNames(item, key)])
      );
    }
    return value;
  };

  const lines = commands.map((command, at) => {
    switch (command.type) {
      case 'add_node': {
        const id = added.get(at)!;
        const { lane, position } = command;
        return texts.lineAdd({ kind: term(id), name: name(id), lane, position });
      }
      case 'delete_node':
        return texts.lineDelete({ kind: term(command.nodeId), name: name(command.nodeId) });
      case 'disconnect_node':
        return texts.lineDisconnectAll({ name: name(command.nodeId) });
      case 'list_nodes':
        return texts.lineList({ what: terms.step.many });
      case 'list_edges':
        return texts.lineList({ what: terms.wire.many });
      case 'list_types':
        return texts.lineList({ what: `${terms.step.one} types` });
      case 'set_lanes': {
        const named = inNames(command) as typeof command;
        const lanes = named.lanes.map((lane) =>
          lane.nodes.length ? lane : { ...lane, nodes: [texts.lineEmptyLane] }
        );
        return describeCommand({ ...named, lanes });
      }
      default:
        return describeCommand(inNames(command) as Command);
    }
  });

  const count = (type: 'add_node' | 'delete_node'): string => {
    const counts: Partial<Record<NodeKind, number>> = {};
    commands.forEach((command, at) => {
      if (command.type !== type) return;
      const id = command.type === 'add_node' ? added.get(at)! : command.nodeId;
      const kind = known.get(id)?.kind ?? 'step';
      counts[kind] = (counts[kind] ?? 0) + 1;
    });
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
