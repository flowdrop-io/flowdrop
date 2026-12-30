/**
 * Workflow Store for FlowDrop (Svelte 5 Runes)
 *
 * Provides per-instance state management for workflows with dirty state
 * tracking and undo/redo history integration.
 *
 * The reactive state lives in the {@link WorkflowStore} class — one per
 * FlowDrop instance, created by `createFlowDropInstance()` and resolved in
 * components via `getInstance().workflow`.
 *
 * @module stores/workflowStore
 */

import type { Workflow, WorkflowNode, WorkflowEdge } from '$lib/types/index.js';
import { DEFAULT_WORKFLOW_FORMAT } from '$lib/types/index.js';
import type { WorkflowChangeType } from '$lib/types/events.js';
import type { HistoryService } from '../services/historyService.js';
import { WORKFLOW_SCHEMA_VERSION } from '$lib/schemas/index.js';
import type { PortMapping } from '../utils/nodeSwap.js';
import type { WorkflowInterfaceEntry } from '$lib/types/index.js';
import { interfaceBoundHandles, rewriteInterfaceBindings } from '../utils/workflowInterface.js';
import {
  followInterfaceInputEdit,
  rewritePlaygroundReplies,
  withoutInterfaceTurns,
  withoutRepliesOnNodes,
  type InterfaceInputEdit
} from '../utils/playgroundChat.js';
import * as bus from '../utils/bus/edits.js';
import { busId } from '../utils/bus/names.js';
import { storedBuses } from '../utils/bus/read.js';
import { indexWiredHandles } from '../utils/wiredHandles.js';
import { reconcileBuses } from '../utils/bus/reconcile.js';
import { withoutWorkflowEdgeDrawing } from '../utils/edgeDrawing.js';
import * as cards from '../utils/swimlanes/cards.js';
import { cardSizes } from '../utils/swimlanes/sizes.js';
import type { SizeOf } from '../utils/swimlanes/draft.js';
import * as lanes from '../utils/swimlanes/edits.js';
import { laneId, swimlanesId } from '../utils/swimlanes/names.js';
import { readSwimlanes, storedSwimlanes } from '../utils/swimlanes/read.js';
import { reconcileSwimlanes } from '../utils/swimlanes/reconcile.js';

type WorkflowMetadata = Workflow['metadata'];

const NO_HANDLES: ReadonlySet<string> = new Set();

/**
 * A derived value that no component owns. A store may be created while a
 * component starts and be used after it: newer Svelte versions stop updating
 * a derived once its owner is gone.
 */
function lastingDerived<T>(compute: () => T): () => T {
  // A root runs nothing on the server; there the value is computed when read.
  let read = compute;
  $effect.root(() => {
    const value = $derived.by(compute);
    read = () => value;
  });
  return read;
}

/**
 * Safely build updated workflow metadata, providing defaults for required fields.
 *
 * Accepts loosely-typed legacy metadata so it can absorb 1.x documents (where
 * the schema-version field was named `version`) during load-time healing.
 *
 * Keys this library does not know (a host such as the Drupal module stores its
 * own, for example `orchestrator_settings`) are kept, so a save sends them back.
 */
function buildMetadata(
  existing?: Partial<WorkflowMetadata> & { version?: string },
  updates?: Partial<WorkflowMetadata>
): WorkflowMetadata {
  const { version: legacyVersion, ...rest } = existing ?? {};
  return {
    ...rest,
    schemaVersion: existing?.schemaVersion ?? legacyVersion ?? WORKFLOW_SCHEMA_VERSION,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    author: existing?.author,
    tags: existing?.tags,
    versionId: existing?.versionId,
    updateNumber: existing?.updateNumber,
    format: existing?.format,
    ...updates
  };
}

/**
 * Loosely-typed shape a workflow may arrive in before healing — a 1.x document
 * may have no `metadata`, or metadata carrying the legacy `version` key instead
 * of `schemaVersion`.
 */
type LegacyWorkflow = Omit<Workflow, 'metadata'> & {
  metadata?: (Partial<WorkflowMetadata> & { version?: string }) | null;
};

/**
 * Normalize workflow metadata at load time (the only back-compat path we keep,
 * mirroring the storage-key migration in commit 8fab9157).
 *
 * Rules:
 * - missing `metadata` → `buildMetadata(undefined)` (fresh required defaults)
 * - legacy `version` key present → copied to `schemaVersion` when absent, then
 *   the legacy key is dropped
 *
 * Idempotent: re-running on an already-healed workflow returns equivalent
 * metadata (round-trip stable).
 */
export function normalizeWorkflowMetadata(workflow: LegacyWorkflow): Workflow {
  const raw = workflow.metadata;
  if (!raw) {
    return { ...workflow, metadata: buildMetadata(undefined) } as Workflow;
  }

  const { version: legacyVersion, ...rest } = raw;
  const healed: WorkflowMetadata = {
    ...(rest as WorkflowMetadata),
    schemaVersion: rest.schemaVersion ?? legacyVersion ?? WORKFLOW_SCHEMA_VERSION
  };

  return { ...workflow, metadata: healed } as Workflow;
}

/**
 * Check if workflow data has actually changed
 *
 * Used to prevent unnecessary updates and infinite loops.
 */
function hasWorkflowDataChanged(
  currentWorkflow: Workflow | null,
  newNodes: WorkflowNode[],
  newEdges: WorkflowEdge[]
): boolean {
  if (!currentWorkflow) return true;

  // Check if nodes have changed
  if (currentWorkflow.nodes.length !== newNodes.length) return true;

  for (let i = 0; i < newNodes.length; i++) {
    const currentNode = currentWorkflow.nodes[i];
    const newNode = newNodes[i];

    if (!currentNode || !newNode) return true;
    if (currentNode.id !== newNode.id) return true;
    if (
      currentNode.position.x !== newNode.position.x ||
      currentNode.position.y !== newNode.position.y
    )
      return true;
    if (currentNode.data !== newNode.data) return true;
  }

  // Check if edges have changed
  if (currentWorkflow.edges.length !== newEdges.length) return true;

  for (let i = 0; i < newEdges.length; i++) {
    const currentEdge = currentWorkflow.edges[i];
    const newEdge = newEdges[i];

    if (!currentEdge || !newEdge) return true;
    if (currentEdge.id !== newEdge.id) return true;
    if (currentEdge.source !== newEdge.source || currentEdge.target !== newEdge.target) return true;
  }

  return false;
}

/** What a bus or lane edit takes besides the workflow. */
type EditArgs<Edit extends (workflow: Workflow, args: never) => Workflow> = Parameters<Edit>[1];

/** A bus to draw; the store picks its id. */
type NewBus = Omit<EditArgs<typeof bus.addBus>, 'busId'>;

/** Lanes to draw; the store picks the ids. */
type NewSwimlanes = Omit<EditArgs<typeof lanes.addSwimlanes>, 'setId' | 'lane'> & {
  lane: { label: string };
};

/** A lane to add to a set; the store picks its id. */
type NewLane = Omit<EditArgs<typeof lanes.addLane>, 'lane'> & { lane: { label: string } };

/**
 * Mutation actions for a {@link WorkflowStore}.
 *
 * Bound facade — safe to detach (`onclick={fd.workflow.actions.undo}`)
 * because every entry is bound to its store in the constructor.
 */
export interface WorkflowStoreActions {
  initialize: (workflow: Workflow) => void;
  updateWorkflow: (workflow: Workflow) => void;
  restoreFromHistory: (workflow: Workflow) => void;
  updateNodes: (nodes: WorkflowNode[]) => void;
  updateEdges: (edges: WorkflowEdge[]) => void;
  updateName: (name: string) => void;
  addNode: (node: WorkflowNode) => void;
  removeNode: (nodeId: string) => void;
  addEdge: (edge: WorkflowEdge) => void;
  removeEdge: (edgeId: string) => void;
  updateNode: (nodeId: string, updates: Partial<WorkflowNode>) => void;
  updateNodeConfig: (
    nodeId: string,
    updates: Partial<WorkflowNode>,
    opts?: { fieldKey?: string }
  ) => void;
  finalizeNodeConfig: (changeType?: WorkflowChangeType) => void;
  clear: () => void;
  updateMetadata: (metadata: Partial<Workflow['metadata']>) => void;
  batchUpdate: (updates: {
    nodes?: WorkflowNode[];
    edges?: WorkflowEdge[];
    name?: string;
    description?: string;
    metadata?: Partial<Workflow['metadata']>;
    config?: Record<string, unknown>;
    /** The workflow's public contract. Omit to leave it untouched. */
    interface?: Workflow['interface'];
    /** The workflow's Playground settings. Omit to leave them untouched. */
    playground?: Workflow['playground'];
  }) => void;
  editInterface: (next: Workflow['interface'], edit?: InterfaceInputEdit) => void;
  swapNode: (updates: {
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
    description?: string;
    /** The swapped-out node's id and its replacement — together with
     *  `portMappings`, drives the `workflow.interface` binding rewrite. Omit
     *  either to leave `interface` untouched. */
    oldNodeId?: string;
    newNodeId?: string;
    portMappings?: PortMapping[];
  }) => void;
  pushHistory: (description?: string, workflow?: Workflow) => void;
}

// =========================================================================
// WorkflowStore (per-instance reactive state)
// =========================================================================

/**
 * Per-instance workflow state with dirty tracking and history integration.
 *
 * All reads go through getters backed by `$state`, so reading them inside a
 * component template or `$derived` tracks reactively, exactly like the
 * legacy module-level functions did.
 */
export class WorkflowStore {
  /** Current workflow */
  #workflow = $state<Workflow | null>(null);

  /**
   * Monotonic edit version — bumps on every mutation action.
   *
   * Used for two purposes:
   * 1. O(1) dirty detection: isDirty = #editVersion !== #savedVersion
   * 2. Save verification protocol: include the version in the save request,
   *    backend echoes it back. If the echoed version doesn't match, the save
   *    didn't persist the version the client submitted.
   */
  #editVersion = $state<number>(0);
  #loadGeneration = 0;

  /** Read once by all cards, so that each does not walk every edge for itself. */
  #wiredHandles = lastingDerived(() => indexWiredHandles(this.#workflow?.edges ?? []));

  /**
   * Edit version captured at the last successful save.
   * When #editVersion === #savedVersion, the workflow is clean.
   */
  #savedVersion = $state<number>(0);

  /**
   * Content key of the saved (or loaded) workflow, so a history restore that
   * lands on it is clean again. Null when unknown (an older version was saved):
   * the marker then stays on. Plain field: nothing renders from it.
   */
  #savedContent: string | null = null;

  /** Callback for dirty state changes — set by the App component. */
  #onDirtyStateChange: ((isDirty: boolean) => void) | null = null;

  /** Callback for workflow changes — set by the App component. */
  #onWorkflowChange: ((workflow: Workflow, changeType: WorkflowChangeType) => void) | null = null;

  /** While above 0 the two callbacks above are not called (see {@link muteCallbacks}). */
  #muted = 0;

  /**
   * Whether we're currently restoring from history (undo/redo).
   * When true, prevents pushing to history to avoid recursive loops.
   */
  #restoringFromHistory = false;

  /**
   * Whether the editor is locked: every edit is refused, so a locked canvas
   * cannot change by any route (canvas, config panel, console, shortcuts,
   * undo). Loading a workflow (`initialize`) still works.
   */
  #locked = $state(false);

  /** Whether history recording is enabled (disable for bulk operations). */
  #historyEnabled = true;

  /**
   * Identifies the config-edit session currently in progress, as
   * `${nodeId}::${fieldKey}`, or null when no field is being edited.
   *
   * Config fields commit live on every change (see {@link updateNodeConfig}),
   * but a whole field-editing session — however many keystrokes — should be a
   * single undo step and fire the external change event only once. The session
   * is a history transaction: opened lazily on the first change, coalescing all
   * live edits, and closed by {@link finalizeNodeConfig}. A change to a
   * different node/field auto-finalizes the previous session first, giving
   * one-undo-step-per-field granularity.
   */
  #configEditKey: string | null = null;
  /** The workflow as it was before the open config edit. */
  #beforeConfigEdit: Workflow | null = null;

  /** Undo/redo engine for this instance (constructor-injected). */
  readonly #history: HistoryService;

  /** Bound mutation facade — see {@link WorkflowStoreActions}. */
  readonly actions: WorkflowStoreActions;

  constructor(history: HistoryService) {
    this.#history = history;
    this.actions = Object.freeze({
      initialize: this.initialize.bind(this),
      updateWorkflow: this.updateWorkflow.bind(this),
      restoreFromHistory: this.restoreFromHistory.bind(this),
      updateNodes: this.updateNodes.bind(this),
      updateEdges: this.updateEdges.bind(this),
      updateName: this.updateName.bind(this),
      addNode: this.addNode.bind(this),
      removeNode: this.removeNode.bind(this),
      addEdge: this.addEdge.bind(this),
      removeEdge: this.removeEdge.bind(this),
      updateNode: this.updateNode.bind(this),
      updateNodeConfig: this.updateNodeConfig.bind(this),
      finalizeNodeConfig: this.finalizeNodeConfig.bind(this),
      clear: this.clear.bind(this),
      updateMetadata: this.updateMetadata.bind(this),
      batchUpdate: this.batchUpdate.bind(this),
      editInterface: this.editInterface.bind(this),
      swapNode: this.swapNode.bind(this),
      pushHistory: this.pushHistory.bind(this)
    });
  }

  // -----------------------------------------------------------------------
  // Reactive getters
  // -----------------------------------------------------------------------

  /** Whether edits are refused (the editor is locked). */
  get locked(): boolean {
    return this.#locked;
  }

  /** Refuse (or allow again) every edit. Ends an open config-edit session first. */
  setLocked(locked: boolean): void {
    if (locked === this.#locked) return;
    if (locked) this.finalizeNodeConfig();
    this.#locked = locked;
  }

  /** The current workflow, or null when none is loaded. */
  get current(): Workflow | null {
    return this.#workflow;
  }

  /**
   * Whether there are unsaved changes.
   *
   * Reads both #editVersion and #savedVersion, so Svelte tracks them as
   * reactive dependencies — any component using this re-renders when dirty
   * state changes.
   */
  get isDirty(): boolean {
    return this.#editVersion !== this.#savedVersion;
  }

  /** The workflow ID, or null. */
  get id(): string | null {
    return this.#workflow?.id ?? null;
  }

  /**
   * Stays the same when a save gives the workflow its id, and changes when
   * another workflow comes: what the canvas keys itself on. Null without a workflow.
   *
   * @internal
   */
  get editingId(): string | null {
    if (!this.#workflow) return null;
    const id = this.#workflow.id ?? '';
    return this.#alias?.id === id ? this.#alias.editingId : id;
  }

  /** The workflow name, or 'Untitled Workflow'. */
  get name(): string {
    return this.#workflow?.name ?? 'Untitled Workflow';
  }

  /** The workflow nodes. */
  get nodes(): WorkflowNode[] {
    return this.#workflow?.nodes ?? [];
  }

  /** The workflow edges. */
  get edges(): WorkflowEdge[] {
    return this.#workflow?.edges ?? [];
  }

  /** The workflow metadata, with defaults. */
  get metadata(): WorkflowMetadata {
    return (
      this.#workflow?.metadata ?? {
        schemaVersion: WORKFLOW_SCHEMA_VERSION,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        versionId: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        updateNumber: 0
      }
    );
  }

  /**
   * The handle ids of one node that have an edge on them.
   * @internal For the node cards.
   */
  wiredHandles(nodeId: string): ReadonlySet<string> {
    return this.#wiredHandles().get(nodeId) ?? NO_HANDLES;
  }

  /** The workflow format string. */
  get format(): string {
    return this.#workflow?.metadata?.format ?? DEFAULT_WORKFLOW_FORMAT;
  }

  /** Workflow change summary (useful for triggering saves). */
  get changeSummary(): { nodes: WorkflowNode[]; edges: WorkflowEdge[]; name: string } {
    return {
      nodes: this.nodes,
      edges: this.edges,
      name: this.name
    };
  }

  /** Workflow validation state. */
  get validation(): {
    hasNodes: boolean;
    hasEdges: boolean;
    nodeCount: number;
    edgeCount: number;
    isValid: boolean;
  } {
    const nodes = this.nodes;
    const edges = this.edges;
    return {
      hasNodes: nodes.length > 0,
      hasEdges: edges.length > 0,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      isValid: nodes.length > 0 && edges.length >= 0
    };
  }

  /** Workflow metadata change summary. */
  get metadataChangeSummary(): { createdAt: string; updatedAt: string; schemaVersion: string } {
    const metadata = this.metadata;
    return {
      createdAt: metadata.createdAt,
      updatedAt: metadata.updatedAt,
      schemaVersion: metadata.schemaVersion ?? WORKFLOW_SCHEMA_VERSION
    };
  }

  /**
   * Set of all handle IDs currently connected to edges.
   *
   * Handle IDs are formatted `{nodeId}-{direction}-{portId}`.
   */
  get connectedHandles(): Set<string> {
    const handles = new Set<string>();

    this.edges.forEach((edge) => {
      // Add source handle (output port)
      if (edge.sourceHandle) {
        handles.add(edge.sourceHandle);
      }
      // Add target handle (input port)
      if (edge.targetHandle) {
        handles.add(edge.targetHandle);
      }
    });

    return handles;
  }

  /**
   * Handle IDs bound to a `workflow.interface` entry, mapped to the entry
   * itself — one memoized pass over `resolveInterface`, shared by every node
   * component and `FormPorts` instead of each re-deriving it per port. See
   * `utils/workflowInterface.ts#interfaceBoundHandles` for what counts as
   * "bound" (only bindings that resolve to a live port).
   */
  get interfaceBoundHandles(): Map<string, WorkflowInterfaceEntry> {
    return this.#workflow ? interfaceBoundHandles(this.#workflow) : new Map();
  }

  /**
   * The current monotonic edit version.
   *
   * Use this for the save verification protocol:
   * 1. Before save: `const v = store.editVersion`
   * 2. Include `v` in the save request payload
   * 3. Backend echoes `v` in the response
   * 4. If echoed version matches: `store.markAsSaved()`
   * 5. If not: the save didn't persist the version you submitted — reset from backend response
   */
  get editVersion(): number {
    return this.#editVersion;
  }

  /** Counts the `initialize()` calls: a reload of the same id is a new load. */
  get loadGeneration(): number {
    return this.#loadGeneration;
  }

  /** Whether history recording is enabled. */
  get historyEnabled(): boolean {
    return this.#historyEnabled;
  }

  /** Enable or disable history recording (e.g. for bulk operations). */
  set historyEnabled(enabled: boolean) {
    this.#historyEnabled = enabled;
  }

  // -----------------------------------------------------------------------
  // Callback setters & save protocol
  // -----------------------------------------------------------------------

  /** Set the dirty state change callback. */
  setOnDirtyStateChange(callback: ((isDirty: boolean) => void) | null): void {
    this.#onDirtyStateChange = callback;
  }

  /** Set the workflow change callback. */
  setOnWorkflowChange(
    callback: ((workflow: Workflow, changeType: WorkflowChangeType) => void) | null
  ): void {
    this.#onWorkflowChange = callback;
  }

  /**
   * Mark the current workflow state as saved.
   *
   * Captures the edit version so isDirty becomes false. Call this after a
   * successful backend save. Pass the `editVersion` read when the saved
   * snapshot was taken: an edit made while the save was in flight is then not
   * marked saved. Without it, the current version is taken.
   */
  markAsSaved(version?: number): void {
    this.#savedContent =
      this.#workflow && (version === undefined || version === this.#editVersion)
        ? this.#contentKey(this.#workflow)
        : null;
    const wasDirty = this.#editVersion !== this.#savedVersion;
    this.#savedVersion = Math.min(version ?? this.#editVersion, this.#editVersion);
    const isDirty = this.#editVersion !== this.#savedVersion;
    if (wasDirty !== isDirty) this.#emitDirty(isDirty);
  }

  /**
   * Take the server's word on the workflow's id, revision and permissions after a
   * save (the load path sets them with the payload), and on `metadata` keys it filled in.
   * Bookkeeping only: no history entry, no dirty flag, no
   * change notification — the document the user edits is unchanged. Keys the
   * server did not send are left as they were.
   */
  acknowledgeServer(state: {
    id?: Workflow['id'];
    revision?: Workflow['revision'];
    can?: Workflow['can'];
    metadata?: Partial<Workflow['metadata']>;
  }): void {
    if (!this.#workflow) return;
    if (state.id && state.id !== this.#workflow.id) {
      this.#alias = { id: state.id, editingId: this.editingId ?? '' };
    }
    if (state.metadata) this.#fillInHistory(this.#workflow.metadata, state.metadata);
    this.#setWorkflow({
      ...this.#workflow,
      ...(state.id && { id: state.id }),
      ...(state.metadata && {
        metadata: { ...this.#workflow.metadata, ...state.metadata } as Workflow['metadata']
      }),
      ...(state.revision !== undefined && { revision: state.revision }),
      ...(state.can !== undefined && { can: state.can })
    });
  }

  /** What the server put in the metadata, also in the steps that had the same as now: undo keeps it. */
  #fillInHistory(now: Workflow['metadata'], filled: Partial<Workflow['metadata']>): void {
    const old = (now ?? {}) as unknown as Record<string, unknown>;
    this.#history.amendBack((state) => {
      const then = (state.metadata ?? {}) as unknown as Record<string, unknown>;
      const same = Object.entries(filled).filter(
        ([key]) => JSON.stringify(then[key]) === JSON.stringify(old[key])
      );
      return {
        ...state,
        metadata: { ...then, ...Object.fromEntries(same) } as unknown as Workflow['metadata']
      };
    });
  }

  /**
   * Stop calling the dirty-state and workflow-change callbacks until the
   * returned release is called, e.g. while a change is made and then taken as
   * the workflow's new clean state, which the host should not hear about.
   *
   * On release the host hears only what is still true: the dirty state when it
   * differs from the one at muting, and one `'metadata'` change when the
   * workflow is dirty and was replaced meanwhile. Release is idempotent.
   */
  muteCallbacks(): () => void {
    const dirtyBefore = this.isDirty;
    const workflowBefore = this.#workflow;
    this.#muted++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#muted--;
      if (this.#muted > 0) return;
      const dirty = this.isDirty;
      if (dirty !== dirtyBefore) this.#emitDirty(dirty);
      if (dirty && this.#workflow !== workflowBefore) this.#notifyWorkflowChange('metadata');
    };
  }

  /** What {@link editingId} is while the workflow has this id, when not the id itself. */
  #alias: { id: string; editingId: string } | null = null;

  /** Node data that undo or redo put back. */
  readonly #restored = new WeakSet<object>();

  /**
   * Whether a node's data is as a restore from history left it, not an edit.
   * @internal For the lane layer.
   */
  isRestored(data: object): boolean {
    return this.#restored.has(data);
  }

  /**
   * Set the restoring from history flag.
   *
   * Used internally by the history store when performing undo/redo.
   */
  setRestoringFromHistory(restoring: boolean): void {
    this.#restoringFromHistory = restoring;
  }

  // -----------------------------------------------------------------------
  // Internal helpers
  // -----------------------------------------------------------------------

  /**
   * Bump the edit version and notify dirty state change if needed.
   * Called by every mutation action.
   */
  #bumpVersion(): void {
    this.#editVersion++;
    // Dirty state just flipped from clean → dirty
    if (this.#editVersion - 1 === this.#savedVersion) {
      this.#emitDirty(true);
    }
  }

  /**
   * The workflow's content as a string, without bookkeeping that edits, saves
   * and the server rewrite: `updatedAt`, `versionId`, `updateNumber`, `revision`
   * and `can`. Key order can only make two equal contents differ, which leaves
   * the unsaved marker on (the safe side).
   */
  #contentKey(workflow: Workflow): string {
    const { metadata, revision: _revision, can: _can, ...content } = workflow;
    const {
      updatedAt: _updatedAt,
      versionId: _versionId,
      updateNumber: _updateNumber,
      ...stableMetadata
    } = metadata ?? ({} as Partial<Workflow['metadata']>);
    return JSON.stringify({ ...content, metadata: stableMetadata });
  }

  /** Tell the host the dirty state changed, unless the callbacks are muted. */
  #emitDirty(isDirty: boolean): void {
    if (this.#muted === 0) this.#onDirtyStateChange?.(isDirty);
  }

  /**
   * Notify external listeners of a workflow change.
   * Does NOT bump the version — callers that mutate must call #bumpVersion() explicitly.
   */
  #notifyWorkflowChange(changeType: WorkflowChangeType): void {
    if (this.#workflow && this.#onWorkflowChange && this.#muted === 0) {
      this.#onWorkflowChange(this.#workflow, changeType);
    }
  }

  /**
   * Record the current (post-change) state to history.
   *
   * Call this AFTER mutating `#workflow` so the entry captures the new committed
   * state — the history stack's top is the live state, making one undo == one
   * change (see issue #39). Passing the pre-change state instead makes a single
   * undo skip a step once there are two or more sequential edits.
   *
   * @param description - Description of the change that was just made
   * @param workflow - Optional workflow to push (uses store state if not provided)
   */
  #pushToHistory(description?: string, workflow?: Workflow): void {
    if (!this.#historyEnabled || this.#restoringFromHistory) {
      return;
    }

    const workflowToPush = workflow ?? this.#workflow;
    if (workflowToPush) {
      this.#history.push(workflowToPush, { description });
    }
  }

  /**
   * The one place a workflow is put into the store, so the drawn buses and lanes
   * never lag behind the nodes and edges. While a config field is being edited
   * the buses wait for {@link finalizeNodeConfig}: a port renamed key by key
   * would otherwise lose its line half-way through. A config edit changes no
   * node id, so the lanes need not wait. What only says how a wire is drawn
   * (see {@link withoutWorkflowEdgeDrawing}) is dropped here.
   */
  #setWorkflow(workflow: Workflow, before: Workflow | null = this.#workflow): Workflow {
    const wires = withoutWorkflowEdgeDrawing(workflow);
    const next = reconcileSwimlanes(
      this.#configEditKey === null ? reconcileBuses(wires, before) : wires
    );
    this.#workflow = next;
    return next;
  }

  /**
   * The workflow with Playground replies on nodes it lost since the current one
   * dropped, so every way of removing a node (canvas, console, clear) keeps the
   * replies pointing at live nodes. Cheap when nothing is stored: node moves
   * call this on every drag.
   */
  #withoutRepliesOnRemovedNodes(next: Workflow): Workflow {
    const previous = this.#workflow;
    if (!previous || previous.nodes === next.nodes) return next;
    if (!next.playground?.chat?.replies?.length) return next;
    const kept = new Set(next.nodes.map((node) => node.id));
    const removed = new Set(previous.nodes.map((node) => node.id).filter((id) => !kept.has(id)));
    return withoutRepliesOnNodes(next, removed);
  }

  // -----------------------------------------------------------------------
  // Mutation actions
  // -----------------------------------------------------------------------

  /**
   * Initialize workflow (from load or new).
   *
   * This sets the initial saved snapshot, clears dirty state, and initializes history.
   */
  initialize(workflow: Workflow): void {
    this.#loadGeneration++;
    // The next workflow may have the id this one was drawn under (both new).
    const id = workflow.id ?? '';
    this.#alias =
      this.#alias && this.editingId === id
        ? { id, editingId: `${id}#${this.#loadGeneration}` }
        : null;
    this.#configEditKey = null;
    workflow = this.#setWorkflow(normalizeWorkflowMetadata(workflow), null);
    // Reset version counters — workflow is "clean" after initialization
    this.#editVersion = 0;
    this.#savedVersion = 0;
    this.#savedContent = this.#contentKey(workflow);
    this.#emitDirty(false);
    // Initialize history with the loaded workflow
    this.#history.initialize(workflow);
  }

  /**
   * Update the entire workflow.
   *
   * Note: This is typically called from SvelteFlow sync and should not push to history
   * for every small change. History is pushed by specific actions or drag handlers.
   */
  updateWorkflow(workflow: Workflow): void {
    if (this.#locked) return;
    this.#setWorkflow(this.#withoutRepliesOnRemovedNodes(workflow));
    this.#bumpVersion();
    this.#notifyWorkflowChange('metadata');
  }

  /**
   * Restore workflow from history (undo/redo).
   *
   * This bypasses history recording to prevent recursive loops.
   */
  restoreFromHistory(workflow: Workflow): void {
    if (this.#locked) return;
    // Undo/redo supersedes any in-progress config edit; drop the session marker
    // (the history service already closed the transaction).
    this.#configEditKey = null;
    this.#restoringFromHistory = true;
    // What a save gave the workflow after the state was recorded is not undone:
    // without the id the next save would make a second workflow, and with the
    // old revision it would clash with the save before it.
    const now = this.#workflow;
    if (now && (!workflow.id || workflow.id === now.id)) {
      workflow = {
        ...workflow,
        id: now.id,
        ...(now.revision !== undefined && { revision: now.revision }),
        ...(now.can !== undefined && { can: now.can })
      };
    }
    // A recorded state was already settled when it was recorded.
    workflow = this.#setWorkflow(normalizeWorkflowMetadata(workflow), null);
    // As the store holds them, so that they are the same objects later.
    for (const node of this.#workflow?.nodes ?? []) this.#restored.add(node.data);
    // Decide clean/dirty before bumping, so the host sees one flip at most.
    const wasDirty = this.isDirty;
    const clean = this.#savedContent !== null && this.#contentKey(workflow) === this.#savedContent;
    this.#editVersion++;
    // Back on the saved content: the document is clean, whatever the edit count.
    if (clean) this.#savedVersion = this.#editVersion;
    if (wasDirty !== this.isDirty) this.#emitDirty(this.isDirty);
    this.#notifyWorkflowChange('metadata');
    this.#restoringFromHistory = false;
  }

  /** Update nodes. */
  updateNodes(nodes: WorkflowNode[]): void {
    if (!this.#workflow || this.#locked) return;

    // Check if nodes have actually changed to prevent infinite loops
    if (!hasWorkflowDataChanged(this.#workflow, nodes, this.#workflow.edges)) {
      return;
    }

    // Generate unique version identifier
    const versionId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    this.#setWorkflow(
      this.#withoutRepliesOnRemovedNodes({
        ...this.#workflow,
        nodes,
        metadata: buildMetadata(this.#workflow.metadata, {
          versionId,
          updateNumber: (this.#workflow.metadata?.updateNumber ?? 0) + 1
        })
      })
    );
    this.#bumpVersion();
    this.#notifyWorkflowChange('node_move');
  }

  /** Update edges. */
  updateEdges(edges: WorkflowEdge[]): void {
    if (!this.#workflow || this.#locked) return;

    // Check if edges have actually changed to prevent infinite loops
    if (!hasWorkflowDataChanged(this.#workflow, this.#workflow.nodes, edges)) {
      return;
    }

    // Generate unique version identifier
    const versionId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    this.#setWorkflow({
      ...this.#workflow,
      edges,
      metadata: buildMetadata(this.#workflow.metadata, {
        versionId,
        updateNumber: (this.#workflow.metadata?.updateNumber ?? 0) + 1
      })
    });
    this.#bumpVersion();
    this.#notifyWorkflowChange('edge_add');
  }

  /** Update workflow name. */
  updateName(name: string): void {
    if (!this.#workflow || this.#locked) return;
    this.#setWorkflow({
      ...this.#workflow,
      name,
      metadata: buildMetadata(this.#workflow.metadata)
    });
    this.#bumpVersion();
    this.#notifyWorkflowChange('name');
  }

  /** Add a node. */
  addNode(node: WorkflowNode): void {
    if (!this.#workflow || this.#locked) return;
    this.#setWorkflow({
      ...this.#workflow,
      nodes: [...this.#workflow.nodes, node],
      metadata: buildMetadata(this.#workflow.metadata)
    });
    this.#pushToHistory('Add node');
    this.#bumpVersion();
    this.#notifyWorkflowChange('node_add');
  }

  /**
   * Remove a node.
   *
   * This is an atomic operation that also removes connected edges.
   * A single undo will restore both the node and its edges.
   */
  removeNode(nodeId: string): void {
    if (!this.#workflow || this.#locked) return;
    this.#setWorkflow(
      this.#withoutRepliesOnRemovedNodes({
        ...this.#workflow,
        nodes: this.#workflow.nodes.filter((node) => node.id !== nodeId),
        edges: this.#workflow.edges.filter(
          (edge) => edge.source !== nodeId && edge.target !== nodeId
        ),
        metadata: buildMetadata(this.#workflow.metadata)
      })
    );
    this.#pushToHistory('Delete node');
    this.#bumpVersion();
    this.#notifyWorkflowChange('node_remove');
  }

  /** Add an edge. */
  addEdge(edge: WorkflowEdge): void {
    if (!this.#workflow || this.#locked) return;
    // Never append an edge whose id already exists — SvelteFlow keys edges by id
    // and a duplicate throws `each_key_duplicate`, taking down the canvas. Guard
    // before touching history so a no-op stays a no-op.
    if (this.#workflow.edges.some((e) => e.id === edge.id)) return;
    this.#setWorkflow({
      ...this.#workflow,
      edges: [...this.#workflow.edges, edge],
      metadata: buildMetadata(this.#workflow.metadata)
    });
    this.#pushToHistory('Add connection');
    this.#bumpVersion();
    this.#notifyWorkflowChange('edge_add');
  }

  /** Remove an edge. */
  removeEdge(edgeId: string): void {
    if (!this.#workflow || this.#locked) return;
    this.#setWorkflow({
      ...this.#workflow,
      edges: this.#workflow.edges.filter((edge) => edge.id !== edgeId),
      metadata: buildMetadata(this.#workflow.metadata)
    });
    this.#pushToHistory('Delete connection');
    this.#bumpVersion();
    this.#notifyWorkflowChange('edge_remove');
  }

  /**
   * Update a specific node.
   *
   * Used for config changes. Pushes to history for undo support.
   */
  updateNode(nodeId: string, updates: Partial<WorkflowNode>): void {
    if (!this.#workflow || this.#locked) return;
    this.#setWorkflow({
      ...this.#workflow,
      nodes: this.#workflow.nodes.map((node) =>
        node.id === nodeId ? { ...node, ...updates } : node
      ),
      metadata: buildMetadata(this.#workflow.metadata)
    });
    this.#pushToHistory('Update node config');
    this.#bumpVersion();
    this.#notifyWorkflowChange('node_config');
  }

  /**
   * Apply a live config edit to a node.
   *
   * Unlike {@link updateNode}, this is cheap enough to call on every keystroke:
   * it does NOT snapshot the workflow to history and does NOT fire the external
   * change event per call. Instead it opens (lazily) a single history
   * transaction for the field-editing session and defers the change event to
   * {@link finalizeNodeConfig}. Editing a different node or field first
   * finalizes the previous session, so undo granularity is one step per field.
   *
   * The store always reflects the latest value immediately (the mutation and
   * version bump happen here), so a save mid-session persists the current
   * value even if the session hasn't been finalized yet.
   *
   * @param nodeId - Node whose config is being edited
   * @param updates - Partial node updates (typically `{ data }`)
   * @param opts.fieldKey - The config field being edited; drives per-field
   *   session boundaries. Omit to treat the whole node as one session.
   * @returns `false` when the edit was refused (no workflow, or the editor is
   *   locked): whatever mirrors the store must not show it either.
   */
  updateNodeConfig(
    nodeId: string,
    updates: Partial<WorkflowNode>,
    opts?: { fieldKey?: string }
  ): boolean {
    if (!this.#workflow || this.#locked) return false;

    const sessionKey = `${nodeId}::${opts?.fieldKey ?? ''}`;
    // Moving to a different field/node closes the previous field's session.
    if (this.#configEditKey !== null && this.#configEditKey !== sessionKey) {
      this.finalizeNodeConfig();
    }
    // Open a transaction for this session on first touch. `push()` calls are
    // no-ops until it commits, so the per-keystroke edits below never clone.
    if (this.#configEditKey === null) {
      if (this.#historyEnabled && !this.#restoringFromHistory) {
        this.#history.startTransaction(this.#workflow, 'Update node config');
      }
      this.#configEditKey = sessionKey;
      this.#beforeConfigEdit = this.#workflow;
    }

    this.#setWorkflow({
      ...this.#workflow,
      nodes: this.#workflow.nodes.map((node) =>
        node.id === nodeId ? { ...node, ...updates } : node
      ),
      metadata: buildMetadata(this.#workflow.metadata)
    });
    this.#bumpVersion();
    // Deliberately no #pushToHistory (coalesced into the transaction) and no
    // #notifyWorkflowChange (deferred to finalize) — that is the whole point.
    return true;
  }

  /**
   * Finalize the in-progress config-edit session, if any.
   *
   * Commits the session's history transaction (one undo step for the whole
   * session) and fires the external change event once. Idempotent: a no-op
   * when no session is open. Call on blur, panel close, node switch, and before
   * save. Undo/redo call this first (via the history facade / command dispatch)
   * so a session becomes a committed step before it is undone.
   */
  finalizeNodeConfig(changeType: WorkflowChangeType = 'node_config'): void {
    if (this.#configEditKey === null) return;
    this.#configEditKey = null;
    // A session can only be open when a workflow is loaded, so #workflow is
    // non-null here. The buses catch up now that the edit is finished.
    const edited = this.#workflow;
    if (edited) this.#setWorkflow(edited, this.#beforeConfigEdit);
    this.#beforeConfigEdit = null;
    if (this.#workflow !== edited) this.#bumpVersion();
    // Commit its final (post-change) state as one undo step.
    if (this.#historyEnabled && this.#workflow) {
      this.#history.commitTransaction(this.#workflow);
    }
    this.#notifyWorkflowChange(changeType);
  }

  /**
   * Clear the workflow.
   *
   * Resets the workflow and clears history.
   */
  clear(): void {
    this.#configEditKey = null;
    this.#workflow = null;
    this.#editVersion = 0;
    this.#savedVersion = 0;
    this.#savedContent = null;
    this.#history.clear();
    this.#emitDirty(false);
  }

  /** Update workflow metadata. */
  updateMetadata(metadata: Partial<Workflow['metadata']>): void {
    if (!this.#workflow || this.#locked) return;
    this.#setWorkflow({
      ...this.#workflow,
      metadata: buildMetadata(this.#workflow.metadata, metadata)
    });
    this.#bumpVersion();
    this.#notifyWorkflowChange('metadata');
  }

  /**
   * Batch update nodes and edges.
   *
   * Useful for complex operations that update multiple things at once.
   * Creates a single history entry for the entire batch.
   */
  batchUpdate(updates: {
    nodes?: WorkflowNode[];
    edges?: WorkflowEdge[];
    name?: string;
    description?: string;
    metadata?: Partial<Workflow['metadata']>;
    config?: Record<string, unknown>;
    interface?: Workflow['interface'];
    playground?: Workflow['playground'];
  }): void {
    if (!this.#workflow || this.#locked) return;
    const next: Workflow = {
      ...this.#workflow,
      ...(updates.nodes && { nodes: updates.nodes }),
      ...(updates.edges && { edges: updates.edges }),
      ...(updates.name && { name: updates.name }),
      ...(updates.description !== undefined && {
        description: updates.description
      }),
      ...(updates.config !== undefined && { config: updates.config }),
      // Keyed on presence, not on value: `undefined` is a meaningful interface —
      // "this workflow declares no contract" — so a caller clearing it must be
      // able to say so. Testing `!== undefined` silently dropped that update and
      // left the old contract in place.
      ...('interface' in updates && { interface: updates.interface }),
      ...('playground' in updates && { playground: updates.playground }),
      metadata: buildMetadata(this.#workflow.metadata, updates.metadata ?? undefined)
    };
    this.#setWorkflow(updates.nodes ? this.#withoutRepliesOnRemovedNodes(next) : next);
    this.#pushToHistory('Batch update');
    this.#bumpVersion();
    this.#notifyWorkflowChange('metadata');
  }

  /**
   * Replace the workflow's public contract after an edit: the one path every
   * interface edit takes (the Interface tab, the canvas tags, the Ports tab),
   * so each is one undo step and marks the workflow dirty.
   *
   * `edit` says an input id was renamed or removed. The chat binding in the
   * Playground settings names inputs by id, so it follows in the same update
   * and never names an input the interface no longer has. Settings that bind
   * nothing any more must not fall back to `turn` marks left on the
   * interface, which go in the same update.
   */
  editInterface(next: Workflow['interface'], edit?: InterfaceInputEdit): void {
    const playground = this.#workflow?.playground;
    const followed = edit ? followInterfaceInputEdit(playground, edit) : playground;
    const cleared = followed !== playground && followed?.chat === null;
    this.batchUpdate({
      interface: cleared ? withoutInterfaceTurns(next) : next,
      ...(followed !== playground && { playground: followed })
    });
  }

  /**
   * Swap a node — atomically replaces nodes and edges with a descriptive history entry.
   *
   * Unlike batchUpdate, this uses `"node_swap"` as the change type and
   * records a meaningful description for the undo history.
   */
  swapNode(updates: {
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
    description?: string;
    oldNodeId?: string;
    newNodeId?: string;
    portMappings?: PortMapping[];
  }): void {
    if (!this.#workflow || this.#locked) return;
    // Node swap is the one mutation that actively moves interface bindings —
    // every other mutation (including delete) leaves them untouched. The chat
    // binding's replies name node ports directly, so they move with it.
    const playgroundAfterSwap =
      updates.oldNodeId && updates.newNodeId
        ? rewritePlaygroundReplies(
            this.#workflow.playground,
            updates.oldNodeId,
            updates.newNodeId,
            updates.portMappings ?? []
          )
        : this.#workflow.playground;
    const interfaceAfterSwap =
      updates.oldNodeId && updates.newNodeId
        ? rewriteInterfaceBindings(
            this.#workflow.interface,
            updates.oldNodeId,
            updates.newNodeId,
            updates.portMappings ?? []
          )
        : this.#workflow.interface;
    const swapped: Workflow = {
      ...this.#workflow,
      nodes: updates.nodes,
      edges: updates.edges,
      interface: interfaceAfterSwap,
      ...(playgroundAfterSwap !== undefined && { playground: playgroundAfterSwap }),
      metadata: buildMetadata(this.#workflow.metadata)
    };
    const edgesBefore = this.#workflow.edges;
    const { oldNodeId, newNodeId, portMappings = [] } = updates;
    this.#setWorkflow(
      oldNodeId && newNodeId
        ? cards.followSwimlaneSwap(
            bus.followBusSwap(swapped, { edgesBefore, oldNodeId, newNodeId, portMappings }),
            { from: oldNodeId, to: newNodeId }
          )
        : swapped
    );
    this.#pushToHistory(updates.description ?? 'Swap node');
    this.#bumpVersion();
    this.#notifyWorkflowChange('node_swap');
  }

  /**
   * Push the current (post-change) state to history manually.
   *
   * Use this AFTER operations that modify the workflow through other means
   * (e.g., drag operations handled by SvelteFlow directly), passing the
   * resulting state so undo returns to the state before the operation.
   *
   * @param description - Description of the change that was just made
   * @param workflow - Optional workflow to push (uses store state if not provided)
   */
  pushHistory(description?: string, workflow?: Workflow): void {
    // A locked store refuses every edit, so there is nothing to undo.
    if (this.#locked) return;
    this.#pushToHistory(description, workflow);
  }

  // -----------------------------------------------------------------------
  // Drawn buses: thin over `utils/bus/edits`. Each is one undo step, and
  // returns false when there was nothing to do (the `check…` functions there
  // say why) or the editor is locked.
  // -----------------------------------------------------------------------

  /** Apply one edit of a drawing, buses or lanes, as one user action. */
  #editDrawing<Args>(
    description: string,
    changeType: WorkflowChangeType,
    edit: (workflow: Workflow, args: Args) => Workflow,
    args: Args
  ): boolean {
    if (!this.#workflow || this.#locked) return false;
    // An open config edit would swallow this action into its own undo step.
    this.finalizeNodeConfig();
    const current = this.#workflow;
    const next = edit(current, args);
    if (next === current) return false;
    this.#putDrawing(next, changeType, description);
    return true;
  }

  /** Put an edited drawing in the store; with a description it is an undo step. */
  #putDrawing(next: Workflow, changeType: WorkflowChangeType, description?: string): void {
    // An edit may touch the drawing alone, as when a wire that is there joins the bus.
    const drawingOnly =
      next.edges === this.#workflow?.edges && next.nodes === this.#workflow?.nodes;
    this.#setWorkflow({ ...next, metadata: buildMetadata(next.metadata) });
    if (description) this.#pushToHistory(description);
    this.#bumpVersion();
    this.#notifyWorkflowChange(drawingOnly ? 'metadata' : changeType);
  }

  /** Draw a bus. Returns its id, or null when it was not added. */
  addBus(args: NewBus): string | null {
    if (!this.#workflow) return null;
    const id = busId(Object.keys(storedBuses(this.#workflow)));
    return this.#editDrawing('Add bus', 'metadata', bus.addBus, { ...args, busId: id }) ? id : null;
  }

  /** Change a bus's path, pins or both. */
  reshapeBus(args: EditArgs<typeof bus.reshapeBus>): boolean {
    return this.#editDrawing('Change bus', 'metadata', bus.reshapeBus, args);
  }

  renameBus(args: EditArgs<typeof bus.renameBus>): boolean {
    return this.#editDrawing('Rename bus', 'metadata', bus.renameBus, args);
  }

  /** Remove a bus; its edges stay, as plain wires. */
  removeBus(args: EditArgs<typeof bus.removeBus>): boolean {
    return this.#editDrawing('Delete bus', 'metadata', bus.removeBus, args);
  }

  /** Start a line from an output. */
  addBusLine(args: EditArgs<typeof bus.addBusLine>): boolean {
    return this.#editDrawing('Add bus line', 'metadata', bus.addBusLine, args);
  }

  /** Take a line into an input. */
  takeBusLine(args: EditArgs<typeof bus.takeBusLine>): boolean {
    return this.#editDrawing('Add connection', 'edge_add', bus.takeBusLine, args);
  }

  /** Put wires that are there already on a bus. */
  putWiresOnBus(args: EditArgs<typeof bus.putWiresOnBus>): boolean {
    return this.#editDrawing('Put wires on bus', 'metadata', bus.putWiresOnBus, args);
  }

  /** Make wires on a bus plain wires again. */
  takeWiresOffBus(args: EditArgs<typeof bus.takeWiresOffBus>): boolean {
    return this.#editDrawing('Take wires off bus', 'metadata', bus.takeWiresOffBus, args);
  }

  /** Take a line off a bus; its edges stay, as plain wires. */
  removeBusLine(args: EditArgs<typeof bus.removeBusLine>): boolean {
    return this.#editDrawing('Take line off bus', 'metadata', bus.removeBusLine, args);
  }

  /** Plug a bus into a node: the first time, or to add lines later. */
  plugBus(args: EditArgs<typeof bus.plugBus>): boolean {
    return this.#editDrawing('Plug in bus', 'edge_add', bus.plugBus, args);
  }

  /** Take a node's cable off a bus; its edges stay, as plain wires. */
  unplugBus(args: EditArgs<typeof bus.unplugBus>): boolean {
    return this.#editDrawing('Unplug bus', 'metadata', bus.unplugBus, args);
  }

  /** As {@link unplugBus}, for some lines of the cable. */
  leaveOutBusLines(args: EditArgs<typeof bus.leaveOutBusLines>): boolean {
    return this.#editDrawing('Leave out bus lines', 'metadata', bus.leaveOutBusLines, args);
  }

  // -----------------------------------------------------------------------
  // Drawn lanes: thin over `utils/swimlanes`. The caller says how large the
  // cards are. Each is one undo step unless it says otherwise, and returns
  // false when there was nothing to do or the editor is locked.
  // -----------------------------------------------------------------------

  /** Draw a set with one lane. Returns the set's id, or null when it was not added. */
  addSwimlanes(args: NewSwimlanes): string | null {
    if (!this.#workflow) return null;
    const setId = swimlanesId(Object.keys(storedSwimlanes(this.#workflow)));
    const added = this.#editDrawing('Add lanes', 'node_move', lanes.addSwimlanes, {
      ...args,
      setId,
      lane: { ...args.lane, id: laneId() }
    });
    return added ? setId : null;
  }

  /** Add a lane to a set. Returns its id, or null when it was not added. */
  addLane(args: NewLane): string | null {
    if (!this.#workflow) return null;
    const set = readSwimlanes(this.#workflow).get(args.setId);
    const id = laneId(set?.lanes.map((lane) => lane.id));
    const added = this.#editDrawing('Add lane', 'node_move', lanes.addLane, {
      ...args,
      lane: { ...args.lane, id }
    });
    return added ? id : null;
  }

  removeLane(args: EditArgs<typeof lanes.removeLane>): boolean {
    return this.#editDrawing('Delete lane', 'node_move', lanes.removeLane, args);
  }

  /** Remove a set; its nodes stay where they are. */
  removeSwimlanes(args: EditArgs<typeof lanes.removeSwimlanes>): boolean {
    return this.#editDrawing('Delete lanes', 'node_move', lanes.removeSwimlanes, args);
  }

  renameSwimlanes(args: EditArgs<typeof lanes.renameSwimlanes>): boolean {
    return this.#editDrawing('Rename lanes', 'node_move', lanes.renameSwimlanes, args);
  }

  renameLane(args: EditArgs<typeof lanes.renameLane>): boolean {
    return this.#editDrawing('Rename lane', 'node_move', lanes.renameLane, args);
  }

  reorderLane(args: EditArgs<typeof lanes.reorderLane>): boolean {
    return this.#editDrawing('Reorder lanes', 'node_move', lanes.reorderLane, args);
  }

  moveSwimlanes(args: EditArgs<typeof lanes.moveSwimlanes>): boolean {
    return this.#editDrawing('Move lanes', 'node_move', lanes.moveSwimlanes, args);
  }

  resizeLane(args: EditArgs<typeof lanes.resizeLane>): boolean {
    return this.#editDrawing('Resize lane', 'node_move', lanes.resizeLane, args);
  }

  resizeSwimlanes(args: EditArgs<typeof lanes.resizeSwimlanes>): boolean {
    return this.#editDrawing('Resize lanes', 'node_move', lanes.resizeSwimlanes, args);
  }

  putInLane(args: EditArgs<typeof cards.putInLane>): boolean {
    return this.#editDrawing('Move to lane', 'node_move', cards.putInLane, args);
  }

  takeOutOfLanes(args: EditArgs<typeof cards.takeOutOfLanes>): boolean {
    return this.#editDrawing('Take out of lanes', 'node_move', cards.takeOutOfLanes, args);
  }

  /**
   * Settle cards that are at their new place in the store already: after a drag,
   * a paste or a new node. No history entry: the caller pushes one afterwards, so
   * that the move and what it does to the lanes are one step. For the same reason
   * an open config edit stays open.
   * @internal For the canvas.
   */
  dropCards(args: { ids: string[]; leadId: string; sizeOf: SizeOf }): boolean {
    const current = this.#workflow;
    if (!current || this.#locked) return false;
    const ids = new Set(args.ids);
    const next = cards.dropCards(current, {
      moves: current.nodes
        .filter((node) => ids.has(node.id))
        .map((node) => ({ id: node.id, at: node.position })),
      leadId: args.leadId,
      sizeOf: args.sizeOf
    });
    if (next === current) return false;
    this.#putDrawing(next, 'node_move');
    return true;
  }

  /**
   * After an edit that made cards larger, once they are measured: their lanes
   * grow, as part of that edit and of its undo step.
   * @internal For the canvas.
   */
  growSwimlanes(args: EditArgs<typeof cards.growLanes>): boolean {
    const current = this.#workflow;
    if (!current || this.#locked) return false;
    if (this.#historyEnabled) this.#growInHistory(current, args);
    const next = cards.growLanes(current, args);
    if (next === current) return false;
    // Says `metadata` when only a lane grew.
    this.#putDrawing(next, 'node_move');
    return true;
  }

  /**
   * The lanes grow in every newest step that already has a card as it is now:
   * the edit that changed it, and each one after.
   */
  #growInHistory(current: Workflow, args: EditArgs<typeof cards.growLanes>): void {
    const { nodeIds, sizeOf, grown } = args;
    const dataOf = (workflow: Workflow) =>
      new Map(workflow.nodes.map((node) => [node.id, node.data]));
    const now = dataOf(current);
    this.#history.amendBack((state) => {
      const then = dataOf(state);
      const isAsNow = (id: string) =>
        then.has(id) && JSON.stringify(then.get(id)) === JSON.stringify(now.get(id));
      const same = nodeIds.filter(isAsNow);
      if (same.length === 0) return null;
      // Sizes are measured off the canvas as it is now: not for a card that was
      // otherwise in this step, or is gone since.
      const assumed = cardSizes(state.nodes);
      return cards.growLanes(state, {
        nodeIds: same,
        grown: grown?.filter((id) => same.includes(id)),
        sizeOf: (id) => (isAsNow(id) && sizeOf(id).width ? sizeOf(id) : assumed(id))
      });
    });
  }

  /**
   * Once after a load, when the cards are measured: position wins over the lists.
   * Part of loading, not an edit: the workflow stays clean, undo starts from the
   * result and the host is not told. Refused once something was edited.
   * @internal For the canvas.
   */
  adoptSwimlanes(args: EditArgs<typeof cards.adoptPositions>): boolean {
    const current = this.#workflow;
    if (!current || this.#locked || this.#editVersion !== 0) return false;
    const next = cards.adoptPositions(current, args);
    if (next === current) return false;
    const adopted = this.#setWorkflow(next);
    this.#savedContent = this.#contentKey(adopted);
    this.#history.initialize(adopted);
    return true;
  }
}
