/**
 * One edit of a workflow, pure: the input is never changed, and a refusal is a
 * code with its parameters, for the host to put into words.
 *
 * @module engine/core/apply
 */

import { withoutNode } from './delete.js';
import { followSwap, planSwap, type SwapPortMapping } from './swap.js';
import type { CoreNodeType, CoreWorkflow } from './types.js';

export type Edit = { type: 'delete'; id: string } | { type: 'swap'; id: string; nodeType: string };

export interface Env {
  /**
   * Every node type the workflow may name, with those the user may not add
   * (`can.add: false`): existing nodes of them must still be understood.
   */
  nodeTypes: readonly CoreNodeType[];
}

export type Change =
  | { type: 'node_removed'; id: string }
  | { type: 'node_swapped'; from: string; to: string; ports: SwapPortMapping[] }
  | { type: 'wire_removed'; id: string };

export type ApplyFailure =
  | { ok: false; code: 'NODE_NOT_FOUND'; params: { node: string } }
  | { ok: false; code: 'NODE_TYPE_NOT_FOUND' | 'FORBIDDEN'; params: { type: string } };

export type Applied<W> = { ok: true; workflow: W; changes: Change[] } | ApplyFailure;

export function apply<W extends CoreWorkflow>(workflow: W, edit: Edit, env: Env): Applied<W> {
  const node = workflow.nodes.find((entry) => entry.id === edit.id);
  if (!node) return { ok: false, code: 'NODE_NOT_FOUND', params: { node: edit.id } };

  switch (edit.type) {
    case 'delete': {
      const next = withoutNode(workflow, node.id);
      const left = new Set(next.edges);
      return {
        ok: true,
        workflow: next,
        changes: [
          { type: 'node_removed', id: node.id },
          ...workflow.edges
            .filter((edge) => !left.has(edge))
            .map((edge): Change => ({ type: 'wire_removed', id: edge.id }))
        ]
      };
    }
    case 'swap': {
      const newType = env.nodeTypes.find((type) => type.node_type_id === edit.nodeType);
      const params = { type: edit.nodeType };
      if (!newType) return { ok: false, code: 'NODE_TYPE_NOT_FOUND', params };
      // The same type again (a newer version of it) adds nothing new.
      if (newType.can?.add === false && newType.node_type_id !== node.data.metadata?.node_type_id) {
        return { ok: false, code: 'FORBIDDEN', params };
      }
      const { nodes, edges, preview } = planSwap(workflow, node, newType, env.nodeTypes, {
        stored: true
      });
      return {
        ok: true,
        workflow: followSwap(workflow, {
          nodes,
          edges,
          oldNodeId: node.id,
          newNodeId: preview.newNodeId,
          portMappings: preview.portMappings
        }),
        changes: [
          {
            type: 'node_swapped',
            from: node.id,
            to: preview.newNodeId,
            ports: preview.portMappings
          },
          ...preview.droppedEdges.map(({ edge }): Change => ({ type: 'wire_removed', id: edge.id }))
        ]
      };
    }
  }
}
