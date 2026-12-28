/**
 * Event Handler Types for FlowDrop
 *
 * Defines high-level event handlers for enterprise integration.
 * These events allow parent applications to react to workflow lifecycle events.
 *
 * @module types/events
 */

import type {
  Workflow,
  NodeExecutionInfo,
  WorkflowNode,
  ConfigValues,
  ExternalEditLink
} from './index.js';
import type { SavedCopy } from './impact.js';
import type { SwapEventContext, SwapResult } from '../utils/nodeSwap.js';

/**
 * Types of workflow changes
 *
 * Used to identify what kind of change triggered the onWorkflowChange event.
 */
export type WorkflowChangeType =
  | 'node_add'
  | 'node_remove'
  | 'node_move'
  | 'node_config'
  | 'node_swap'
  | 'edge_add'
  | 'edge_remove'
  | 'metadata'
  | 'name'
  | 'description';

/** One thing the backend reports about a workflow it has just saved. */
export interface SaveWarning {
  /** Stable code of the finding. */
  code: string;
  /** What to tell the person. */
  message: string;
  /** The setting concerned, when the backend names one. */
  locator?: string;
  /** A page that resolves the warning: a site path or an `http(s)` address. */
  url?: string;
}

/** What a successful save reports beside the workflow itself. */
export interface SaveResult {
  warnings: SaveWarning[];
}

/**
 * High-level event handlers for enterprise integration
 *
 * These event handlers allow parent applications to hook into FlowDrop's
 * workflow lifecycle. All handlers are optional.
 *
 * @example
 * ```typescript
 * const eventHandlers: FlowDropEventHandlers = {
 *   onWorkflowChange: (workflow, changeType) => {
 *     console.log(`Workflow changed: ${changeType}`);
 *   },
 *   onDirtyStateChange: (isDirty) => {
 *     updateSaveButtonState(isDirty);
 *   },
 *   onAfterSave: async (workflow) => {
 *     showSuccess("Workflow saved!");
 *   }
 * };
 * ```
 */
export interface FlowDropEventHandlers {
  /**
   * Called instead of opening a node's externalEditLink. Resolve with the new
   * config to write it into the node (one undo step), or with nothing to leave
   * the node as it is.
   *
   * `node` and `link` are copies: changing them does not change the workflow;
   * return the config instead. The returned config replaces the node's
   * config; it is not merged, and it is copied, so changing the object later
   * does not change the workflow either. Anything but a plain object is
   * ignored. A rejection is logged and leaves the node unchanged. While the
   * editor is read-only or locked the handler is still called but its result
   * is not written (a console warning says so).
   *
   * @param node - The node whose external edit link was activated
   * @param link - That node's resolved external edit link
   */
  onExternalEdit?(
    node: WorkflowNode,
    link: ExternalEditLink
  ): ConfigValues | void | Promise<ConfigValues | void>;

  /**
   * Called when workflow changes (any modification)
   *
   * Triggered after nodes are added/removed/moved, edges are added/removed,
   * or node configurations are changed.
   *
   * @param workflow - The updated workflow
   * @param changeType - The type of change that occurred
   */
  onWorkflowChange?: (workflow: Workflow, changeType: WorkflowChangeType) => void;

  /**
   * Called when dirty state changes
   *
   * Triggered when the workflow transitions between saved and unsaved states.
   * Useful for updating UI indicators or enabling/disabling save buttons.
   *
   * @param isDirty - true if there are unsaved changes
   */
  onDirtyStateChange?: (isDirty: boolean) => void;

  /**
   * Called before save - return false to cancel
   *
   * Allows the parent application to validate or confirm before saving.
   * If this returns false, the save operation is cancelled. Not called for
   * `app.save()`, so a host may hold a save back here and write it later.
   *
   * @param workflow - The workflow about to be saved
   * @returns Promise resolving to false to cancel, true/void to proceed
   */
  onBeforeSave?: (workflow: Workflow) => Promise<boolean | void>;

  /**
   * Called after successful save
   *
   * Triggered after the workflow has been successfully saved to the backend.
   * Useful for showing success notifications or clearing draft storage.
   *
   * @param workflow - The saved workflow (may include server-assigned IDs)
   * @param result - Present only when the backend saved the workflow with
   *   warnings (`data.warnings`)
   */
  onAfterSave?: (workflow: Workflow, result?: SaveResult) => Promise<void>;

  /**
   * Called after the refused save was saved as a copy instead ("Save as a copy"
   * in the save dialog).
   *
   * The original workflow is unchanged and the editor still holds the draft.
   * Without this handler the editor follows `copy.editorUrl` (when the backend
   * sent one): it first marks the workflow as saved, so the leave prompt stays
   * quiet, and drops the stored draft of the original. With no URL either, it
   * shows a "saved a copy" toast and stays as it is. With this handler the host
   * decides what happens next and the editor does nothing else. An error thrown
   * here is logged and never counts as a failed save.
   *
   * `copy.warnings` is present when the backend saved the copy with warnings.
   * The editor shows them in a notice (unless toasts are off), but leaving the
   * page takes the notice with it: a host that navigates to the copy should
   * show them there. Without this handler, the editor carries the warnings
   * across the page load to `copy.editorUrl` (in `sessionStorage`, when the
   * backend named `copy.id`) and the copy's editor shows the notice once.
   *
   * @param copy - The new workflow: its id and editor URL, when the backend names them
   * @param workflow - The draft that was copied
   */
  onSavedAsCopy?: (copy: SavedCopy, workflow: Workflow) => void | Promise<void>;

  /**
   * Called when save fails
   *
   * Triggered when the save operation fails due to API error.
   * Useful for showing error notifications or logging.
   *
   * @param error - The error that occurred
   * @param workflow - The workflow that failed to save
   */
  onSaveError?: (error: Error, workflow: Workflow) => Promise<void>;

  /**
   * Called when workflow is loaded
   *
   * Triggered after a workflow is loaded and initialized.
   * This includes both initial load and subsequent loads.
   *
   * @param workflow - The loaded workflow
   */
  onWorkflowLoad?: (workflow: Workflow) => void;

  /**
   * Called before unmount
   *
   * Triggered before FlowDrop is destroyed/unmounted.
   * Allows parent application to save drafts or perform cleanup.
   *
   * @param workflow - The current workflow state
   * @param isDirty - true if there are unsaved changes
   */
  onBeforeUnmount?: (workflow: Workflow, isDirty: boolean) => void;

  /**
   * Called on any API error
   *
   * Triggered when any API request fails.
   * Return true to suppress FlowDrop's default error toast.
   *
   * @param error - The error that occurred
   * @param operation - Description of the operation that failed (e.g., "save", "load", "fetchNodes")
   * @returns true to suppress default error handling, false/void to show default toast
   */
  onApiError?: (error: Error, operation: string) => boolean | void;

  /**
   * Called before a node's config panel opens, however that was asked for: the
   * gear, a click or double-click, the keyboard, the canvas menu, a link to the
   * node, Test mode, or the `config` and `select` commands of the console and
   * agents (which are told that it stayed closed).
   * Return `false` to keep the panel closed, for example to open a form of your
   * own. A node the person clicked is still selected on the canvas.
   *
   * It must answer at once: unlike `onBeforeSwap`, a promise is not waited for.
   *
   * It is a question, so one press can ask more than once (a double-click in Test
   * mode is a click first); opening the same form twice must do no harm. It is not
   * called when an open panel closes, nor for the swap picker.
   *
   * @param node - The node whose panel would open
   * @returns false to keep the panel closed, true/void to open it
   */
  onBeforeConfigOpen?: (node: WorkflowNode) => boolean | void;

  // ========================================================================
  // Node Swap Events
  // ========================================================================

  /**
   * Called before a node swap is executed.
   * Return false to cancel the swap.
   *
   * @param context - Data-only swap context (oldNode, newMetadata, preview, overrides)
   * @returns false to cancel, true/void to proceed
   */
  onBeforeSwap?: (context: SwapEventContext) => boolean | void | Promise<boolean | void>;

  /**
   * Called after a node swap is successfully executed.
   *
   * @param result - The swap result with updated nodes/edges
   * @param oldNode - The node that was replaced
   * @param newNodeId - The ID of the newly created node
   */
  onAfterSwap?: (result: SwapResult, oldNode: WorkflowNode, newNodeId: string) => void;

  // ========================================================================
  // Agent Spec Runtime Events
  // ========================================================================

  /**
   * Called when an Agent Spec execution starts
   *
   * @param executionId - The runtime execution ID
   */
  onAgentSpecExecutionStarted?: (executionId: string) => void;

  /**
   * Called when an Agent Spec execution completes successfully
   *
   * @param executionId - The runtime execution ID
   * @param results - Execution results from the runtime
   */
  onAgentSpecExecutionCompleted?: (executionId: string, results: Record<string, unknown>) => void;

  /**
   * Called when an Agent Spec execution fails
   *
   * @param executionId - The runtime execution ID
   * @param error - The error that occurred
   */
  onAgentSpecExecutionFailed?: (executionId: string, error: Error) => void;

  /**
   * Called when a node's execution status is updated during Agent Spec execution
   *
   * @param nodeId - The FlowDrop node ID
   * @param status - Updated execution info
   */
  onAgentSpecNodeStatusUpdate?: (nodeId: string, status: NodeExecutionInfo) => void;
}

/**
 * Feature flags for FlowDrop
 *
 * Controls optional features and behaviors.
 * All features have sensible defaults.
 */
export interface FlowDropFeatures {
  /**
   * Save drafts to browser storage automatically
   *
   * When enabled, FlowDrop will periodically save the current workflow
   * to draft storage (localStorage by default, configurable via the
   * `draftStorage` mount option). This helps prevent data loss. End users
   * can additionally opt out at runtime via the "Store Drafts in Browser"
   * behavior setting.
   *
   * @default true
   */
  autoSaveDraft?: boolean;

  /**
   * Auto-save interval in milliseconds
   *
   * How often to save drafts to storage when autoSaveDraft is enabled.
   *
   * @default 30000 (30 seconds)
   */
  autoSaveDraftInterval?: number;

  /**
   * Show toast notifications
   *
   * When enabled, FlowDrop will show toast notifications for
   * success, error, and loading states.
   *
   * @default true
   */
  showToasts?: boolean;

  /**
   * Ask the browser to confirm before leaving the page while the workflow has
   * unsaved changes.
   *
   * Applies to `mountFlowDropApp` only (not `mountWorkflowEditor`, whose host
   * owns the page) and not to `readonly` or `locked` mounts. The browser shows
   * its own wording. The listener is removed again on `destroy()`.
   *
   * @default true
   */
  confirmUnsavedLeave?: boolean;

  /**
   * Enable node swap functionality
   *
   * When enabled, users can swap a node for a different type
   * while preserving compatible connections and configuration.
   *
   * @default true
   */
  enableNodeSwap?: boolean;

  /**
   * Register the built-in heavy form editors (markdown / code / template).
   *
   * The full editor is batteries-included: node config fields with
   * `format: 'markdown'` / `'code'` / `'template'` render real CodeMirror
   * editors out of the box. Their chunks are code-split and load lazily, so
   * an editor that never opens such a field never downloads CodeMirror/marked.
   *
   * Set to `false` only if you want to strip those editors (e.g. to shave the
   * lazy chunks) and either live with the textarea fallback or register your
   * own field components via `instance.fields.register(...)`.
   *
   * This does not affect the standalone `@flowdrop/flowdrop/form` primitive,
   * which stays opt-in regardless.
   *
   * @default true
   */
  builtinEditors?: boolean;

  /**
   * Offer the Command Console tab in the console / AI Assistant group.
   *
   * The console is a command line for the editor's DSL. Hosts whose users
   * are not developers may prefer to hide it, so nobody mistakes it for a
   * chat. When both `console` and `assistant` are off, the group's toggle
   * button and its backtick shortcut disappear as well.
   *
   * @default true
   */
  console?: boolean;

  /**
   * Offer the AI Assistant tab in the console / AI Assistant group.
   *
   * Independent of this flag, the tab is only offered when the endpoint
   * configuration carries a `chat` endpoint group — an assistant with no
   * backend has nothing to say. Browser agents (WebMCP) do not depend on the
   * panel: they drive the same tool runtime through the browser's model
   * context and keep working with the assistant hidden.
   *
   * @default true
   */
  assistant?: boolean;

  /**
   * Offer Test mode: the Edit | Test switch in the canvas toolbar. Test mode docks the
   * Playground beside the canvas and keeps the inspector open, for testing a
   * workflow while you edit it.
   *
   * The switch is only shown for a saved workflow on an editable canvas
   * (`mode: 'edit'`, no `pipelineId`). A host that wants to drive the mode
   * itself uses `instance.editorMode` (and the
   * `editorMode` option to start in Test). Turn this off for a backend that
   * has no Playground endpoints.
   *
   * @default true
   */
  testMode?: boolean;

  /**
   * Offer the workflow interface (the public inputs and outputs). Turn this off
   * for a backend that has none: no Interface tab in the workflow settings (and
   * no tab bar when General is the only tab), no interface tags on the canvas,
   * no publish entries on ports, no `interface_*` agent tools, and `interface`
   * commands are refused. A workflow's `interface` data is kept and saved
   * unchanged. Also read by `mountWorkflowEditor`.
   *
   * @default true
   */
  workflowInterface?: boolean;

  /**
   * Offer a Run button in the canvas toolbar in Edit mode. It saves unsaved
   * changes, then starts the workflow through `host.onRun` or the
   * `workflows.run` endpoint and shows the run on the canvas. Drawn only for a
   * saved workflow on an editable canvas whose backend can start a run.
   *
   * @default true
   */
  runButton?: boolean;

  /**
   * Offer the Runs list in Test mode: a "Runs" control in the canvas toolbar
   * listing the workflow's past runs (from `endpoints.pipelines.list`), where
   * opening one shows its node statuses on the canvas. Turn this off for a
   * backend that has no pipelines list.
   *
   * @default true
   */
  runsList?: boolean;

  /**
   * Where the host's admin pages for runs live, as URL templates (`{workflowId}`
   * and `{pipelineId}` are filled in). `runs` is the Runs list's "Open in admin"
   * link, `run` the link on each row. A link without a template is not drawn:
   * FlowDrop hard-codes no host paths.
   *
   * @example { runs: '/admin/flowdrop/pipelines?workflow={workflowId}' }
   */
  adminLinks?: { runs?: string; run?: string };
}

/**
 * Default feature values
 *
 * Used when features are not explicitly configured.
 */
export const DEFAULT_FEATURES: Required<FlowDropFeatures> = {
  autoSaveDraft: true,
  autoSaveDraftInterval: 30000,
  showToasts: true,
  confirmUnsavedLeave: true,
  enableNodeSwap: true,
  builtinEditors: true,
  console: true,
  assistant: true,
  testMode: true,
  workflowInterface: true,
  runButton: true,
  runsList: true,
  adminLinks: {}
};

/**
 * Merge user-provided features with defaults
 *
 * @param features - User-provided feature configuration
 * @returns Complete feature configuration with defaults applied
 */
export function mergeFeatures(features?: FlowDropFeatures): Required<FlowDropFeatures> {
  return {
    ...DEFAULT_FEATURES,
    ...features
  };
}
