/**
 * FlowDrop Instance Container
 *
 * Holds all per-instance state for one FlowDrop editor: workflow state,
 * undo/redo history, playground sessions, interrupts, port coordinates,
 * categories, and pipeline panel state. Creating one container per mount is
 * what allows multiple FlowDrop editors to coexist on a single page.
 *
 * The container is provided to the component tree via Svelte context (see
 * `getInstance.svelte.ts`). A lazily-created, browser-only default instance
 * backs the legacy module-level store APIs so existing single-instance
 * consumers keep working unchanged.
 *
 * @module stores/instanceContainer
 */

import { canvasCardSizes } from '../helpers/laneSizes.js';
import { defaultMessages, type Messages } from '../messages/index.js';
import type { NodeMetadata } from '../types/index.js';
import { createNodeWords, type NodeWords } from '../utils/nodeWords.js';
import type { HostHooks } from '../webmcp/types.js';
import type { ApprovalGate } from '../webmcp/gate.js';
import { HistoryService, historyService } from '../services/historyService.js';
import { WorkflowStore } from './workflowStore.svelte.js';
import { HistoryStore } from './historyStore.svelte.js';
import { PlaygroundStore } from './playgroundStore.svelte.js';
import { InterruptStore } from './interruptStore.svelte.js';
import { RunController } from './runController.svelte.js';
import { CategoriesStore } from './categoriesStore.svelte.js';
import { PortCoordinateStore } from './portCoordinateStore.svelte.js';
import { PipelinePanelStore } from './pipelinePanelStore.svelte.js';
import { InlineEditStore } from './inlineEditStore.svelte.js';
import { EditorModeStore } from './editorModeStore.svelte.js';
import { EditorLockStore } from './lockStore.svelte.js';
import { AttachedRunStore } from './attachedRunStore.svelte.js';
import { NodeHighlightStore } from './nodeHighlightStore.svelte.js';
import { ConnectDragStore } from './connectDragStore.svelte.js';
import { LoopbackLanesStore } from './loopbackLanesStore.svelte.js';
import { EditedNodesStore } from './editedNodesStore.svelte.js';
import { DoctorStore } from './doctorStore.svelte.js';
import { SaveConflictStore } from './saveConflictStore.svelte.js';
import { PlaygroundService, playgroundService } from '../services/playgroundService.js';
import { ApiContext } from './apiContext.js';
import { PortCompatibilityChecker } from '../utils/connections.js';
import { DEFAULT_PORT_CONFIG } from '../config/defaultPortConfig.js';
import type { MeasuredCard } from '../layout/fromWorkflow.js';
import { NodeComponentRegistry } from '../registry/nodeComponentRegistry.js';
import { FieldComponentRegistry } from '../form/fieldRegistry.js';
import { WorkflowFormatRegistry } from '../registry/workflowFormatRegistry.js';
import { createBuiltinNodeComponents } from '../registry/builtinNodes.js';
import { getBuiltinFormatAdapters } from '../registry/builtinFormats.js';

/** Storage key prefix shared by the default instance and legacy consumers. */
export const DEFAULT_DRAFT_PREFIX = 'flowdrop:draft';

/**
 * All per-instance FlowDrop state.
 *
 * Store fields are added phase-by-phase as the module-level stores are
 * converted to classes (workflow, history bindings, playground, interrupts,
 * categories, port coordinates, pipeline panel).
 */
export interface FlowDropInstance {
  /** Unique id for this instance (used to scope storage keys). */
  readonly id: string;
  /** Prefix for draft localStorage keys — legacy bare prefix for the default instance. */
  readonly storagePrefix: string;
  /** Whether this is the page-default instance (legacy storage keys, module-API reachable). */
  readonly isDefault: boolean;
  /** Undo/redo engine for this instance. */
  readonly history: HistoryService;
  /** Workflow state with dirty tracking and history integration. */
  readonly workflow: WorkflowStore;
  /** Reactive rune bindings around `history` (undo/redo button state). */
  readonly historyBindings: HistoryStore;
  /** Playground sessions, messages, and execution state. */
  readonly playground: PlaygroundStore;
  /**
   * The playground API client and its polling loop. The default instance
   * uses the exported `playgroundService` singleton, so legacy external
   * `playgroundService.stopPolling()` calls still reach it; every other
   * instance owns a separate service, so sessions poll independently.
   */
  readonly playgroundService: PlaygroundService;
  /**
   * The session and run executors of this instance: load, create and select
   * sessions, take a turn, launch a run, signal, stop, poll. The Playground
   * and the editor Console both drive them from here, so there is one code
   * path; the controller Test mode builds on.
   */
  readonly runs: RunController;
  /** Pending interrupt/confirmation dialogs. */
  readonly interrupts: InterruptStore;
  /** Endpoint configuration, auth provider, and API client for this instance. */
  readonly api: ApiContext;
  /** Node component registry, seeded with the built-in node components. */
  readonly nodes: NodeComponentRegistry;
  /**
   * Form field component registry. Starts empty (built-in light fields are
   * resolved inline); heavy editors are registered on demand via
   * `registerCodeEditorField(fd.fields)` etc.
   */
  readonly fields: FieldComponentRegistry;
  /** Workflow format registry, seeded with the flowdrop + agentspec adapters. */
  readonly formats: WorkflowFormatRegistry;
  /** Node category definitions. */
  readonly categories: CategoriesStore;
  /**
   * Port-to-port data-type compatibility checker for this instance.
   * Seeded with `DEFAULT_PORT_CONFIG`; re-initialized by mount after the
   * backend's port config is fetched.
   */
  readonly portCompatibility: PortCompatibilityChecker;
  /** Canvas port coordinates. */
  readonly portCoordinates: PortCoordinateStore;
  /** Pipeline panel open/close state (instance-scoped persistence). */
  readonly pipelinePanel: PipelinePanelStore;
  /**
   * The "open this node for typing in place" channel. Nodes registered with
   * `editsInPlace` (the caption) watch it for their own id.
   */
  readonly inlineEdit: InlineEditStore;
  /**
   * The Edit | Test mode of this editor. `fd.editorMode.set('test')` is how a
   * host (or a run bar) takes the editor into Test mode; the navbar switch
   * writes the same store.
   */
  readonly editorMode: EditorModeStore;
  /**
   * The lock on this editor: why the workflow is read-only and which actions
   * the banner offers. `fd.lock.set({ reasons, actions })` locks it, `set(null)`
   * unlocks it. While it is set, every edit is refused.
   */
  readonly lock: EditorLockStore;
  /**
   * The run attached to the Assistant (`fd.attachedRun.attach(id)`): the chat
   * request carries it as `attachedRunId`, and the Assistant's run tools read it.
   */
  readonly attachedRun: AttachedRunStore;
  /**
   * Hover and selection shared by Playground messages and canvas nodes, and
   * the "show this node's last run" request a message link makes.
   */
  readonly highlight: NodeHighlightStore;
  /** The wire being dragged out of a port: cards light the ports that take its type. */
  readonly connectDrag: ConnectDragStore;
  /** The return lanes loopback edges are drawn along. */
  readonly loopbackLanes: LoopbackLanesStore;
  /**
   * Which nodes changed since the shown run started (the `edited` mark in Test
   * mode). `App` feeds it the shown run and the effective mode.
   */
  readonly editedNodes: EditedNodesStore;
  /**
   * The problems the backend's Doctor finds in the draft, and the remedies it
   * offers (the Problems indicator and the node badges read it).
   */
  readonly doctor: DoctorStore;
  /**
   * The node types this editor currently knows: what `App` fetched (or was
   * given), merged with the format-provided nodes. Written by the editor as
   * its fetch lands; read by anything that needs the list without fetching
   * again (the WebMCP adapter's `list_types`, `add_node`).
   */
  readonly nodeTypes: NodeTypesStore;
  /**
   * The host's save/run/status hooks for this editor, as the mount supplied
   * them (`mountFlowDropApp` sets `onSave` to its own Save and copies the
   * `webmcp` option's `onRun`/`onRunStatus`). Read by anything that offers
   * the `save`, `run` and `run_status` tools without a WebMCP runtime — the
   * chat panel's tool loop — so both agents persist and run exactly the way
   * clicking Save does.
   */
  readonly host: HostHooksStore;
  /**
   * A save the server refused because someone else saved first: the toast's
   * Keep mine / Load theirs / Compare choices and the compare dialog's state.
   */
  readonly saveConflict: SaveConflictStore;
  /**
   * The approval gate every agent surface on this editor asks — the WebMCP
   * registration and the chat panel's tool loop. Whichever surface comes
   * first creates its gate and publishes it here; the other reuses it, so one
   * "don't ask again for edits" covers both and two dialogs never stack. The
   * publisher clears it when it goes away. `null` until a surface exists.
   */
  approvalGate: ApprovalGate | null;
  /**
   * The skin scope (`data-fd-scope`) of the editor rendering this instance,
   * set by `App` while it is mounted. Overlays mounted outside the editor tree
   * (the WebMCP approval dialog) copy it so they keep the editor's skin.
   * `null` when no editor is mounted.
   */
  skinScope: string | null;
  /**
   * The formats the host allows (the `workflowFormats` mount prop), or `null`
   * for no restriction. Provided by `App` while it is mounted; read it through
   * {@link allowedFormatOptions}. Reactive. With two `App`s on one instance the
   * last one mounted wins, and when it unmounts the previous one's list is back
   * (see {@link provideFormatAllowlist}). Assigning it directly sets the value
   * used when no `App` provides one.
   *
   * No stripping of `@internal` members happens in this package's type output,
   * so this member is part of the public type: treat it as read-only.
   */
  formatAllowlist: readonly string[] | null;
  /**
   * Provide the formats allowlist for as long as the caller is mounted. The
   * latest provider wins; the returned function withdraws only this provider,
   * so an `App` that unmounts never clears the list another `App` set.
   * Called by `App`; a host has no reason to call it.
   */
  provideFormatAllowlist(read: () => readonly string[] | null): () => void;
  /**
   * The formats the format picker and `workflow format` offer: the registered
   * ones narrowed to {@link formatAllowlist}.
   */
  allowedFormatOptions(): Array<{ const: string; title: string }>;
  /**
   * Whether the editor was mounted with a `mode` other than `'edit'`. Provided
   * by `App` and `WorkflowEditor` while mounted, so it also holds for a
   * `WorkflowEditor mode="readonly"` mounted on its own. While true, the agent
   * surfaces (the WebMCP tool runtime and the AI Assistant) refuse edits the
   * way they do for a locked workflow. The host's own `runCommand` and the
   * Console are not agents and are not affected, so a host can still lay out a
   * model it only displays. Reactive. The latest provider wins and withdrawing
   * it restores the previous one's value (see {@link provideReadOnly}).
   * Assigning it directly sets the value used when nothing provides one.
   *
   * This member is part of the public type (the package does not strip
   * `@internal` members); treat it as read-only.
   */
  readOnly: boolean;
  /**
   * Provide {@link readOnly} for as long as the caller is mounted. The latest
   * provider wins; the returned function withdraws only this provider, so a
   * component that unmounts never clears what another one set. Called by
   * `App` and `WorkflowEditor`; a host has no reason to call it.
   */
  provideReadOnly(read: () => boolean): () => void;
  /**
   * Make the workflow store refuse every edit, as a lock does but without the
   * banner, until the returned function is called. Holds add up, and removing
   * the lock does not end them. Called by `App` (`testWhenLocked`); a host uses
   * `lock` instead.
   */
  holdEdits(): () => void;
  /**
   * Whether this editor offers the workflow interface
   * (`features.workflowInterface`). True unless a mounted editor says otherwise.
   * The canvas, the Console and the agent tools read it here.
   */
  readonly workflowInterface: boolean;
  /**
   * Provide {@link workflowInterface} for as long as the caller is mounted, as
   * {@link provideReadOnly} does. Called by `App` and `mountWorkflowEditor`.
   */
  provideWorkflowInterface(read: () => boolean): () => void;
  /**
   * How the mounted canvas measured a node (size and handle centres from its
   * top-left), registered by the editor while its canvas is mounted. Node
   * layout commands read it so they work from the geometry on screen; without
   * a canvas they fall back to computed geometry.
   */
  measureNode: ((nodeId: string) => MeasuredCard | undefined) | null;
  /**
   * The messages this editor shows, merged with the host's overrides. `App`
   * registers its live tree; until then (and on a page with no editor mounted)
   * these are the defaults. Code that runs outside the component tree reads
   * strings from here instead of `defaultMessages`.
   */
  readonly messages: () => Messages;
  /** What this editor calls its nodes: "note", "2 steps and 1 note". */
  readonly words: NodeWords;
  /** Register the getter `messages()` reads, in place of any other. */
  setMessages(get: () => Messages): void;
  /**
   * Provide the texts of a mounted surface to `messages()`. The last editor
   * counts; a `fallback` (a playground, an editor without texts of its own)
   * only while no editor provides any. Returns the function that takes them back.
   */
  provideMessages(get: () => Messages, surface?: 'editor' | 'fallback'): () => void;
  /**
   * Run `fn` when this instance is destroyed. Returns an unsubscribe; calling
   * it before `destroy()` means `fn` never runs. Adapters that bind to an
   * instance (WebMCP, host integrations) hook their teardown here instead of
   * wrapping `destroy`.
   */
  onDestroy(fn: () => void): () => void;
  /**
   * Dispose all per-instance resources (subscriptions, effect roots,
   * external callbacks). Safe to call more than once. Must not touch
   * sibling instances.
   */
  destroy(): void;
}

/**
 * The instance's node-type list. A getter and a setter over one `$state`, so
 * a reader inside an effect tracks it and a reader outside one just gets the
 * current array.
 */
export class NodeTypesStore {
  #list = $state<NodeMetadata[]>([]);

  /** The list as last set; empty until the editor's fetch lands. */
  get current(): NodeMetadata[] {
    return this.#list;
  }

  set(list: NodeMetadata[]): void {
    this.#list = list;
  }
}

/**
 * The hooks actually supplied: an explicit `undefined` is dropped, so it can
 * never shadow a default when the result is spread over one.
 */
export function definedHostHooks(hooks: HostHooks): HostHooks {
  const out: HostHooks = {};
  if (hooks.onSave) out.onSave = hooks.onSave;
  if (hooks.onRun) out.onRun = hooks.onRun;
  if (hooks.onRunStatus) out.onRunStatus = hooks.onRunStatus;
  return out;
}

/**
 * The host hooks of one editor. A plain holder, not reactive: hooks are set
 * once by the mount and read at call time.
 */
export class HostHooksStore {
  #hooks: HostHooks = {};

  get current(): HostHooks {
    return this.#hooks;
  }

  /** Replace the hooks. Keys set to `undefined` are dropped. */
  set(hooks: HostHooks): void {
    this.#hooks = definedHostHooks(hooks);
  }
}

export interface CreateInstanceOptions {
  /** Explicit instance id; auto-generated (`fd-<n>`) when omitted. */
  id?: string;
  /**
   * Marks the page-default instance: it keeps the legacy (unscoped) storage
   * keys and reuses the exported `historyService` singleton so legacy
   * imports keep operating on the same history stack.
   */
  isDefault?: boolean;
}

// Feeds auto-generated ids only (`fd-1`, `fd-2`, …) — cosmetic monotonicity.
// Incrementing across SSR requests is harmless; no state hangs off the value.
let instanceCounter = 0;

/**
 * What the mounted surfaces provide to an instance; reading `current` is reactive.
 *
 * The list is kept outside the state: a component takes its entry back while it is
 * destroyed, and state read then can be from before the same update. Where one editor
 * replaces another, that would drop the entry of the new one.
 */
function createProviders<T>() {
  let entries: T[] = [];
  let current = $state.raw<T[]>([]);
  return {
    get current() {
      return current;
    },
    change(next: (entries: T[]) => T[]): void {
      current = entries = next(entries);
    }
  };
}

/**
 * Create a fully wired FlowDrop instance.
 *
 * Creation order matters: history first, then stores that depend on it
 * (constructor injection — no module-singleton imports).
 */
export function createFlowDropInstance(options: CreateInstanceOptions = {}): FlowDropInstance {
  const isDefault = options.isDefault ?? false;
  const id = options.id ?? (isDefault ? 'default' : `fd-${++instanceCounter}`);
  // Every instance gets an id-scoped prefix — the default instance's 1.x bare
  // keys are migrated on first read (see migrateLegacyDraftKey / PipelinePanelStore.init).
  const storagePrefix = `${DEFAULT_DRAFT_PREFIX}:${id}`;

  // The default instance reuses the exported singleton (public API via
  // `@flowdrop/flowdrop/editor`) so external `historyService.undo()` etc.
  // keep operating on the default editor's history stack.
  const history = isDefault ? historyService : new HistoryService();

  const workflow = new WorkflowStore(history);
  // A lock makes the workflow store refuse every edit, whoever asks.
  const lock = new EditorLockStore();
  // The lock store blurs a field being typed in before it locks, so that edit lands first.
  // Plain values: a hold can be released while a component is torn down, where
  // state can still read as it was before.
  let lockOn = false;
  let editHolds = 0;
  const applyLocked = (): void => workflow.setLocked(lockOn || editHolds > 0);
  lock.onChange((locked) => {
    lockOn = locked;
    applyLocked();
  });
  const historyBindings = new HistoryStore(history);
  // A locked workflow keeps its history where it is: undo and redo would only
  // move the position, because the store refuses the restore.
  historyBindings.setIsBlockedCheck(() => workflow.locked);
  // Default wiring: undo/redo restores into this instance's workflow store.
  // WorkflowEditor overrides this with a richer callback while mounted.
  historyBindings.setOnRestoreCallback((restored) => workflow.restoreFromHistory(restored));
  // Before any undo/redo, flush a pending config-edit session into a committed
  // step so it can be undone atomically (the history service won't commit a
  // dangling transaction itself — it has no access to the live state).
  historyBindings.setBeforeNavigateCallback(() => workflow.finalizeNodeConfig());

  const playground = new PlaygroundStore();
  const instancePlaygroundService = isDefault ? playgroundService : new PlaygroundService();
  const api = new ApiContext();
  const doctor = new DoctorStore(workflow, api, {
    history: {
      undo: () => historyBindings.undo(),
      position: () => historyBindings.state.currentIndex
    },
    messages: () => readMessages()
  });
  const runs = new RunController({
    playground,
    service: instancePlaygroundService,
    api,
    workflow
  });

  // Reactive, so the loopback lanes recompute once the canvas registers its measurement.
  let measureNodeFn = $state.raw<((nodeId: string) => MeasuredCard | undefined) | null>(null);

  const instanceFormats = new WorkflowFormatRegistry(getBuiltinFormatAdapters());
  let formatAllowlist = $state.raw<readonly string[] | null>(null);
  let readOnlyFlag = $state(false);
  // Providers, oldest first: the last one answers; withdrawing one restores the one before.
  let allowlistProviders = $state.raw<Array<() => readonly string[] | null>>([]);
  let readOnlyProviders = $state.raw<Array<() => boolean>>([]);
  const workflowInterfaceProviders = createProviders<() => boolean>();

  const cleanups: Array<() => void> = [
    () => historyBindings.cleanup(),
    () => historyBindings.setOnRestoreCallback(null),
    () => historyBindings.setBeforeNavigateCallback(null),
    () => historyBindings.setIsBlockedCheck(null),
    () => doctor.dispose(),
    () => workflow.setOnDirtyStateChange(null),
    () => workflow.setOnWorkflowChange(null),
    () => playground.dispose(),
    // Drop the surface's options (callbacks into a mounted component).
    () => runs.configure({}),
    // Its host-run poll and session-status subscription.
    () => runs.dispose(),
    // An owned service stops with its instance. The default one is the shared
    // singleton and keeps the legacy behavior (outlives its mounts).
    () => {
      if (!isDefault) instancePlaygroundService.stopPolling();
    }
  ];

  /** The getters provided, the one that counts last. */
  const providedMessages = createProviders<{ get: () => Messages }>();
  let ownMessages: { get: () => Messages } | undefined;
  const readMessages = (): Messages => providedMessages.current.at(-1)?.get() ?? defaultMessages;
  let words: NodeWords | undefined;

  const instance: FlowDropInstance = {
    id,
    storagePrefix,
    isDefault,
    history,
    workflow,
    historyBindings,
    playground,
    playgroundService: instancePlaygroundService,
    runs,
    interrupts: new InterruptStore(),
    api,
    nodes: new NodeComponentRegistry({
      registrations: createBuiltinNodeComponents(),
      defaultType: 'workflowNode'
    }),
    fields: new FieldComponentRegistry(),
    formats: instanceFormats,
    categories: new CategoriesStore(),
    portCoordinates: new PortCoordinateStore(),
    portCompatibility: new PortCompatibilityChecker(DEFAULT_PORT_CONFIG),
    // The default instance keeps the legacy bare localStorage key.
    pipelinePanel: new PipelinePanelStore(id),
    inlineEdit: new InlineEditStore(),
    editorMode: new EditorModeStore(),
    lock,
    attachedRun: new AttachedRunStore(),
    highlight: new NodeHighlightStore(),
    connectDrag: new ConnectDragStore(),
    loopbackLanes: new LoopbackLanesStore(),
    editedNodes: new EditedNodesStore(() => workflow.current),
    doctor,
    nodeTypes: new NodeTypesStore(),
    host: new HostHooksStore(),
    saveConflict: new SaveConflictStore({
      workflow,
      loadWorkflow: (id) => api.client.loadWorkflow(id),
      schedule: () => doctor.schedule(),
      messages: () => readMessages(),
      termFor: (node) => instance.words.termFor(node),
      sizesOf: (nodes) => canvasCardSizes({ measureNode: measureNodeFn }, nodes)
    }),
    approvalGate: null,
    skinScope: null,
    get formatAllowlist() {
      const top = allowlistProviders.at(-1);
      return top ? top() : formatAllowlist;
    },
    set formatAllowlist(list) {
      formatAllowlist = list;
    },
    provideFormatAllowlist(read) {
      allowlistProviders = [...allowlistProviders, read];
      return () => {
        allowlistProviders = allowlistProviders.filter((p) => p !== read);
      };
    },
    allowedFormatOptions() {
      const top = allowlistProviders.at(-1);
      const allowed = top ? top() : formatAllowlist;
      return instanceFormats
        .getOneOfOptions()
        .filter((option) => !allowed || allowed.includes(option.const));
    },
    get readOnly() {
      const top = readOnlyProviders.at(-1);
      return top ? top() : readOnlyFlag;
    },
    set readOnly(value) {
      readOnlyFlag = value;
    },
    holdEdits() {
      // As `lock.set` does: an edit in progress lands before it would be refused.
      // With no workflow there is none, and a second editor mounting locked must
      // not take the focus from a field in the first.
      if (!workflow.locked && workflow.current) lock.settleEdits();
      editHolds += 1;
      applyLocked();
      let held = true;
      return () => {
        if (!held) return;
        held = false;
        editHolds -= 1;
        applyLocked();
      };
    },
    provideReadOnly(read) {
      readOnlyProviders = [...readOnlyProviders, read];
      return () => {
        readOnlyProviders = readOnlyProviders.filter((p) => p !== read);
      };
    },
    get workflowInterface() {
      return workflowInterfaceProviders.current.at(-1)?.() ?? true;
    },
    provideWorkflowInterface(read) {
      workflowInterfaceProviders.change((entries) => [...entries, read]);
      return () =>
        workflowInterfaceProviders.change((entries) => entries.filter((p) => p !== read));
    },
    get measureNode() {
      return measureNodeFn;
    },
    set measureNode(fn) {
      measureNodeFn = fn;
    },
    messages: () => readMessages(),
    get words() {
      return (words ??= createNodeWords({
        registry: instance.nodes,
        nodeTypes: () => instance.nodeTypes.current,
        messages: () => readMessages()
      }));
    },
    setMessages(get) {
      const before = ownMessages;
      const entry = (ownMessages = { get });
      providedMessages.change((entries) => [...entries.filter((other) => other !== before), entry]);
    },
    provideMessages(get, surface = 'editor') {
      const entry = { get };
      providedMessages.change((entries) =>
        surface === 'editor' ? [...entries, entry] : [entry, ...entries]
      );
      return () => providedMessages.change((entries) => entries.filter((other) => other !== entry));
    },
    onDestroy(fn) {
      cleanups.push(fn);
      return () => {
        const i = cleanups.indexOf(fn);
        if (i !== -1) cleanups.splice(i, 1);
      };
    },
    destroy() {
      while (cleanups.length > 0) {
        cleanups.pop()?.();
      }
    }
  };
  return instance;
}

// =========================================================================
// Default instance (backward compatibility)
// =========================================================================

let defaultInstance: FlowDropInstance | null = null;

/**
 * Get the page-default FlowDrop instance, creating it on first access.
 *
 * **Browser-only.** Reactive per-user state must never live at module scope
 * on the server — a module-level default would leak between SvelteKit
 * requests. Server renders must provide an instance via context instead
 * (`<App>` and `<WorkflowEditor>` do this automatically).
 */
export function getDefaultInstance(): FlowDropInstance {
  if (typeof window === 'undefined') {
    throw new Error(
      '[flowdrop] The default FlowDrop instance is browser-only to prevent ' +
        'cross-request state leakage during SSR. Render inside <App> or ' +
        '<WorkflowEditor> (which provide an instance via context), or pass ' +
        'an explicit instance.'
    );
  }
  return (defaultInstance ??= createFlowDropInstance({ isDefault: true }));
}
