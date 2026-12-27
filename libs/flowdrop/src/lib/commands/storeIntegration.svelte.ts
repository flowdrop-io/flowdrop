/**
 * Store Integration Bridge
 *
 * Bridges the command system to the live Svelte stores.
 * This is the only Svelte-coupled file in commands/.
 */

import { getDefaultInstance, type FlowDropInstance } from '../stores/instanceContainer.svelte.js';
import { buildTypeMap, type CommandContext, type CommandDispatch, type UIAction } from './types.js';
import type { NodeMetadata, WorkflowNode } from '../types/index.js';
import { getEditorSettings } from '../stores/settingsStore.svelte.js';
import { resolveComponentName } from '../utils/nodeTypes.js';

/**
 * Creates a CommandContext that bridges the command system to the live Svelte stores.
 *
 * @param nodeTypes - Available node type definitions
 * @param onUIAction - Optional callback for UI-side actions (open config panel, select node)
 * @param instance - The FlowDrop instance to operate on; defaults to the
 *   page-default instance when omitted
 * @param options.agent - The caller is an agent (the AI Assistant, WebMCP), not
 *   the host or the user. An agent's context also refuses changes while the
 *   editor is mounted read-only (`fd.readOnly`); the host's own `runCommand`
 *   and the Console are not agents and only answer to the lock, so a host can
 *   lay out a model it only displays.
 * @returns CommandContext connected to live stores, or null if no workflow is loaded
 */
export function createStoreCommandContext(
  nodeTypes: NodeMetadata[],
  onUIAction?: (action: UIAction) => boolean | void,
  instance?: FlowDropInstance,
  options?: { agent?: boolean }
): CommandContext | null {
  const fd = instance ?? getDefaultInstance();
  const readWorkflow = () => fd.workflow.current;
  const actions = fd.workflow.actions;
  const history = fd.history;

  const workflow = readWorkflow();
  if (!workflow) {
    return null;
  }

  const dispatch: CommandDispatch = {
    addNode: (node) => actions.addNode(node),
    removeNode: (nodeId) => actions.removeNode(nodeId),
    updateNode: (nodeId, updates) => actions.updateNode(nodeId, updates),
    addEdge: (edge) => actions.addEdge(edge),
    removeEdge: (edgeId) => actions.removeEdge(edgeId),
    batchUpdate: (updates) => actions.batchUpdate(updates),
    editInterface: (next, edit) => fd.workflow.editInterface(next, edit),

    undo: () => {
      // A locked workflow refuses the restore; leave the history where it is.
      if (fd.workflow.locked) return false;
      // Flush a pending edit session into a committed step before undoing it.
      actions.finalizeNodeConfig();
      const previousState = history.undo();
      if (previousState) {
        actions.restoreFromHistory(previousState);
        return true;
      }
      return false;
    },

    redo: () => {
      if (fd.workflow.locked) return false;
      actions.finalizeNodeConfig();
      const nextState = history.redo();
      if (nextState) {
        actions.restoreFromHistory(nextState);
        return true;
      }
      return false;
    },

    startTransaction: (description) => {
      const currentWorkflow = readWorkflow();
      if (currentWorkflow) {
        history.startTransaction(currentWorkflow, description);
      }
    },

    // Commit the transaction's post-change (current) state so one undo reverts
    // the whole batch and redo restores its result (issue #39).
    commitTransaction: () => {
      const currentWorkflow = readWorkflow();
      if (currentWorkflow) {
        history.commitTransaction(currentWorkflow);
      }
    },
    cancelTransaction: () => {
      const snapshot = history.cancelTransaction();
      if (snapshot) {
        actions.restoreFromHistory(snapshot);
      }
    },

    emitUIAction: onUIAction,

    swapNode: (updates) => actions.swapNode(updates)
  };

  return {
    getWorkflow: () => readWorkflow(),
    nodeTypes,
    typeMap: buildTypeMap(nodeTypes),
    workflowInterface: fd.workflowInterface,
    dispatch,
    isLocked: () => fd.workflow.locked || (options?.agent === true && fd.readOnly),
    // The formats the host allows (the `workflowFormats` mount prop), not every registered one.
    formatOptions: () => fd.allowedFormatOptions().map((option) => option.const),
    // Node layout reads the canvas's measurement; without a canvas it falls back to computed geometry.
    measureNode: (nodeId) => fd.measureNode?.(nodeId),
    visualType: (node: WorkflowNode) => {
      const metadata = node.data?.metadata;
      return metadata
        ? resolveComponentName(fd.nodes, metadata, node.data?.config?.nodeType as string)
        : 'workflowNode';
    },
    get showDescriptions() {
      return getEditorSettings().showNodeDescriptions;
    },
    get layoutGaps() {
      const { layoutGapX, layoutGapY, gridSize } = getEditorSettings();
      return { gapX: layoutGapX, gapY: layoutGapY, gridSize };
    }
  };
}
