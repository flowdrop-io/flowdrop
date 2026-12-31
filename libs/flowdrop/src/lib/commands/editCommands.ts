/**
 * The `delete` and `swap` commands. They need no canvas, so the headless
 * engine runs them too: nothing imported here may reach Svelte or the DOM.
 *
 * @module commands/editCommands
 */

import { planSwap } from '../engine/core/swap.js';
import type { NodeMetadata } from '../types/index.js';
import { extractPortId } from '../utils/handleIds.js';
import {
  nodeNotFoundMessage,
  resolveNode,
  toShortId,
  toShortTypeId,
  typeNotFoundMessage
} from './helpers.js';
import { andThen, hasLanes, laneChanges } from './laneText.js';
import type {
  Command,
  CommandContext,
  CommandDispatch,
  CommandResult,
  SwapNodeResultData
} from './types.js';

/** What these commands use of a {@link CommandContext}. */
export type EditContext = Pick<CommandContext, 'getWorkflow' | 'typeMap' | 'nodeTypes'> & {
  dispatch: Pick<CommandDispatch, 'removeNode' | 'swapNode' | 'batchUpdate'>;
  /** The workflow is as it is saved, not as an editor holds it (see {@link planSwap}). */
  stored?: boolean;
};

/** The host said no (`can.add: false`); the server would refuse it too. */
export function typeForbidden(type: NodeMetadata): CommandResult {
  return {
    ok: false,
    error: `Not allowed: the user may not add nodes of type ${toShortTypeId(type.node_type_id)}.`,
    code: 'FORBIDDEN'
  };
}

export function executeDeleteNode(
  command: Extract<Command, { type: 'delete_node' }>,
  context: EditContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  context.dispatch.removeNode(node.id);

  return {
    ok: true,
    message: `Deleted node ${toShortId(node.id)}`
  };
}

export function executeSwapNode(
  command: Extract<Command, { type: 'swap_node' }>,
  context: EditContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const newMetadata = context.typeMap.get(command.newTypeId);
  if (!newMetadata) {
    return {
      ok: false,
      error: typeNotFoundMessage(command.newTypeId, context),
      code: 'NODE_TYPE_NOT_FOUND'
    };
  }
  // The same type again (a newer version of it) adds nothing new.
  if (
    newMetadata.can?.add === false &&
    newMetadata.node_type_id !== node.data.metadata?.node_type_id
  ) {
    return typeForbidden(newMetadata);
  }

  const { nodes, edges, preview } = planSwap(workflow, node, newMetadata, context.nodeTypes, {
    stored: context.stored
  });

  if (context.dispatch.swapNode) {
    context.dispatch.swapNode({
      nodes,
      edges,
      oldNodeId: node.id,
      newNodeId: preview.newNodeId,
      portMappings: preview.portMappings
    });
  } else {
    context.dispatch.batchUpdate({ nodes, edges });
  }

  // Name each dropped edge so the user can see exactly what was lost
  const droppedEdgeDetails = preview.droppedEdges.map(({ edge }) => {
    const sourcePort = extractPortId(edge.sourceHandle ?? undefined) ?? '?';
    const targetPort = extractPortId(edge.targetHandle ?? undefined) ?? '?';
    return `${toShortId(edge.source)}:${sourcePort} → ${toShortId(edge.target)}:${targetPort}`;
  });

  const resultData: SwapNodeResultData = {
    oldNodeId: toShortId(node.id),
    newNodeId: toShortId(preview.newNodeId),
    newType: command.newTypeId,
    keptEdges: preview.keptEdges.length,
    droppedEdges: preview.droppedEdges.length,
    droppedEdgeDetails,
    hasDataLoss: preview.hasDataLoss,
    configCarriedOver: preview.configCarriedOver,
    configReset: preview.configReset
  };

  const after = context.getWorkflow() ?? workflow;

  // Cap the inline list — a badly mismatched swap can drop dozens of edges,
  // and the full list is always available in resultData.droppedEdgeDetails
  const MAX_NAMED_DROPPED_EDGES = 5;
  const namedDropped = droppedEdgeDetails.slice(0, MAX_NAMED_DROPPED_EDGES);
  const unnamedCount = droppedEdgeDetails.length - namedDropped.length;
  const droppedMsg =
    preview.droppedEdges.length > 0
      ? ` (${preview.droppedEdges.length} edge(s) dropped: ${namedDropped.join(', ')}${
          unnamedCount > 0 ? `, … and ${unnamedCount} more` : ''
        })`
      : '';

  return {
    ok: true,
    message: andThen(
      `Swapped ${toShortId(node.id)} → ${toShortId(preview.newNodeId)} (${command.newTypeId})${droppedMsg}`,
      hasLanes(workflow) ? laneChanges(workflow, after) : ''
    ),
    data: resultData
  };
}
