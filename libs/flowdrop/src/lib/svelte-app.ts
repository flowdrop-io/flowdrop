/**
 * Svelte App Wrapper for Framework Integration
 *
 * Provides mount/unmount functions for integrating FlowDrop into any web application.
 * Particularly useful for integration with vanilla JS, Drupal, WordPress, or other frameworks.
 *
 * @module svelte-app
 */

import { mount, unmount, createRawSnippet, untrack } from 'svelte';
import WorkflowEditor from './components/WorkflowEditor.svelte';
import App from './components/App.svelte';
import type {
  Workflow,
  NodeMetadata,
  PortConfig,
  CategoryDefinition,
  ConfigSchema
} from './types/index.js';
import type { EndpointConfig } from './config/endpoints.js';
import type { AuthProvider } from './types/auth.js';
import type { EditorPlaygroundConfig } from './types/playground.js';
import type { EditorLock } from './types/lock.js';
import type { FlowDropEventHandlers, FlowDropFeatures, SaveWarning } from './types/events.js';
import type { FlowDropTheme, FlowDropThemeName } from './types/theme.js';
import type { WorkflowFormatAdapter } from './registry/workflowFormatRegistry.js';
import { DEFAULT_PORT_CONFIG } from './config/defaultPortConfig.js';
import { fetchPortConfig } from './services/portConfigApi.js';
import { fetchCategories } from './services/categoriesApi.js';
import {
  createFlowDropInstance,
  definedHostHooks,
  getDefaultInstance,
  DEFAULT_DRAFT_PREFIX,
  type FlowDropInstance
} from './stores/instanceContainer.svelte.js';
import {
  DraftAutoSaveManager,
  loadDraft,
  deleteDraft,
  getDraftStorageKey,
  migrateLegacyDraftKey,
  setDraftStorage,
  resolveDraftStorage,
  clearAllDrafts as clearAllDraftsFromStorage,
  type DraftStorageOption
} from './services/draftStorage.js';
import { mergeFeatures } from './types/events.js';
import type {
  ColorSchemeOption,
  PartialSettings,
  SettingsCategory,
  SurfacePlacement
} from './types/settings.js';
import {
  initializeSettings,
  getHostColorSchemeRegistration,
  releaseHostColorScheme,
  getBehaviorSettings,
  onSettingsChange
} from './stores/settingsStore.svelte.js';
import { logger } from './utils/logger.js';
import {
  globalSaveWorkflow,
  globalExportWorkflow,
  type GlobalSaveOptions,
  type SaveRefusalOutcome,
  dismissSaveWarnings
} from './services/globalSave.js';

import type { NavbarAction, NavbarBranding } from './types/navbar.js';
import type { HostHooks, WebMCPHandle, WebMCPMountOptions } from './webmcp/types.js';
import { whenWorkflowLoaded } from './utils/whenWorkflowLoaded.svelte.js';
import { draftOffer, draftTimeLabel } from './utils/draftRestore.js';
import { showInfo, showWarning } from './services/toastService.js';
import { parseCommand } from './commands/parser.js';
import { executeCommand } from './commands/executor.js';
import { consoleRefusal } from './commands/console.js';
import { createStoreCommandContext } from './commands/storeIntegration.svelte.js';
import { dispatchUIAction } from './commands/uiActionTarget.js';
import { validateCommand } from './commands/validate.js';
import type { Command, CommandResult } from './commands/types.js';
export type { NavbarAction, NavbarBranding };
import { provideMountMessages, type MessagesOption } from './messages/index.js';
import type { ContextMenuOptions } from './editor/contextMenu.js';
export type { HostHooks, WebMCPHandle, WebMCPMountOptions };
export type {
  ContextMenuActions,
  ContextMenuContext,
  ContextMenuEntry,
  ContextMenuOptions,
  ContextMenuTarget
} from './editor/contextMenu.js';

/**
 * Mount options for FlowDrop App
 */
export interface FlowDropMountOptions {
  // Existing options
  /** Initial workflow to load */
  workflow?: Workflow;
  /** Available node types */
  nodes?: NodeMetadata[];
  /** API endpoint configuration */
  endpointConfig?: EndpointConfig;
  /** Port configuration for connections */
  portConfig?: PortConfig;
  /** Category definitions for node categories */
  categories?: CategoryDefinition[];
  /** Editor height */
  height?: string | number;
  /** Editor width */
  width?: string | number;

  // UI options
  /** Show the navbar */
  showNavbar?: boolean;
  /** Disable the node sidebar */
  disableSidebar?: boolean;
  /**
   * The texts of the editor, as a partial tree or a getter for one. What is left
   * out stays English. `terms` renames a step, a note, a wire. See `defaultMessages`
   * for the whole tree.
   *
   * A plain object also works from JSON (`drupalSettings`). A text that takes
   * parameters is a function; a plain string in its place shows without them.
   *
   * A getter is read again when Svelte state it reads (`$state`) changes. In plain
   * script, mount again for another language.
   */
  messages?: MessagesOption;
  /**
   * Show the toolbox on the left edge of the canvas (Move view, Select area,
   * Bus, Lanes). Only an editable canvas in Edit mode has it. @default true
   */
  showToolbox?: boolean;
  /**
   * Default host for the config panel: `sidebar` (default), `modal`, or
   * `below`. Seeds the user setting on first load; a later user change wins.
   */
  configPlacement?: SurfacePlacement;
  /**
   * Default host for the Command Console: `below` (default), `sidebar`, or
   * `modal`. The AI Assistant is not placed by this: it is a tab beside Nodes
   * in Edit mode's left slot (it stays with the Console only when the sidebar
   * is disabled). Seeds the user setting on first load; a later user
   * change wins.
   */
  consolePlacement?: SurfacePlacement;
  /**
   * Editor interaction mode. Replaces the former `readOnly` + `lockWorkflow`
   * mount options (2.0). `'edit'` (default) allows editing; `'readonly'` and
   * `'locked'` disable all canvas interaction (identical behavior today — see
   * App's `mode` prop JSDoc for the full matrix). With either, a person also
   * cannot change the config, interface, workflow settings or Playground
   * settings forms, or press Save (a Save in `navbarActions` with
   * `role: 'save'` does not run; one without the role does); `runCommand` and
   * `app.save()` from host code work as in `'edit'`.
   * Migration: `readOnly: true` → `mode: 'readonly'`; `lockWorkflow: true` →
   * `mode: 'locked'`.
   * @default 'edit'
   */
  mode?: 'edit' | 'readonly' | 'locked';
  /**
   * Open the editor locked: the workflow is read-only, nothing can change it
   * (canvas, config panels, console, shortcuts, undo), Save is disabled (a
   * Save in `navbarActions` stays enabled; it saves nothing and says the editor
   * is locked), and a
   * banner above the canvas lists `reasons` (plain text, optional link) and
   * offers `actions` (buttons). A button press calls `onLockAction(id)`; the
   * host answers it, for example by removing the lock with `app.setLock(null)`.
   * Selecting, panning, zooming and inspecting stay available. Unset, the
   * editor is not locked and nothing changes.
   */
  lock?: EditorLock | null;
  /** Called with the action's `id` when a person presses a button on the lock banner. */
  onLockAction?: (id: string) => void;
  /**
   * Start in Test mode (`'test'`): the Playground docked beside the canvas,
   * the inspector always open. Edit | Test is a second axis beside `mode`: it
   * only takes effect on an editable canvas (or with `testWhenLocked`) with a
   * saved workflow and no `pipelineId`, and `features.testMode` not off.
   *
   * Seeds `app.instance.editorMode`, the store that holds the mode from then
   * on; change it later with `app.instance.editorMode.set('edit' | 'test')`.
   * @default 'edit'
   */
  editorMode?: 'edit' | 'test';
  /**
   * Offer Test mode also when `mode` is `'readonly'` or `'locked'`, for people
   * who may run a workflow but not change it. The Edit | Test switch and the
   * Playground work; the workflow store also refuses every edit, including
   * `runCommand` from host code, as under a `lock` but without its banner.
   * Test is then the only mode (Edit is shown disabled); so it is under a `lock`
   * with no actions.
   * @default false
   */
  testWhenLocked?: boolean;
  /**
   * Called when the Edit | Test mode changes after mount, so a host can keep
   * its URL in step. Not called for the initial value. With `testWhenLocked`,
   * requests made while Test is the only mode are not reported, and when a lock
   * makes Test the only mode (or ends that) while Edit was requested, it is
   * called with `'test'` (or `'edit'`). Do not answer it with
   * `instance.editorMode.set`, which would replace that request. It is not called
   * when Test becomes the only mode because the workflow finished loading;
   * `'edit'` is still reported when that ends.
   */
  onEditorModeChange?: (mode: 'edit' | 'test') => void;
  /**
   * How Test mode's Playground follows a run: `pollingInterval` (ms, default
   * 1500) and `shouldStopPolling` (default: stop on `idle` only, on purpose,
   * since an async server may still emit messages). A backend that leaves a
   * session `completed` or `failed` after a turn passes its own
   * `shouldStopPolling` here. Unset, nothing changes.
   */
  playground?: EditorPlaygroundConfig;

  // Pipeline mode
  /** Pipeline ID for status display */
  pipelineId?: string;

  // Navbar customization
  /** Custom navbar title */
  navbarTitle?: string;
  /** Heading level of the navbar title: 1 renders it as the page's H1 (default 2) */
  navbarTitleLevel?: 1 | 2;
  /**
   * Custom navbar actions, in place of the built-in ones and in your order. Give your
   * Save `role: 'save'`, so Ctrl/Cmd+S and the unsaved mark follow it; without one,
   * the first action is taken for Save.
   */
  navbarActions?: NavbarAction[];
  /**
   * White-label logo for the navbar. Replaces the FlowDrop wordmark; `logo` is an
   * image URL or a Svelte component, `name` replaces the product name in the page title and the
   * logo's accessible name, `logoAlt` overrides the logo's accessible name, `href` an optional link around it.
   */
  branding?: NavbarBranding;
  /**
   * Host content at the navbar's trailing end, before the settings gear, e.g. a
   * user menu. Only shown with the navbar.
   *
   * The library renders an empty host element there and calls this with it, once
   * the element is in the page. The callback runs whenever the navbar renders that slot (so it may run again if the
   * navbar is re-mounted); the function it returns, if any, is called when the slot
   * goes away.
   *
   * @example
   * // Svelte host
   * navbarEnd: (target) => {
   *   const c = mount(UserMenu, { target });
   *   return () => unmount(c);
   * }
   *
   * @example
   * // Plain JS host
   * navbarEnd: (target) => target.append(button)
   */
  navbarEnd?: (target: HTMLElement) => void | (() => void);
  /** Show settings gear icon in navbar */
  showSettings?: boolean;
  /** Show the "Connected" status indicator in the navbar (default: true) */
  showStatus?: boolean;

  // NEW: Authentication provider
  /** Authentication provider for API requests */
  authProvider?: AuthProvider;

  // NEW: Event handlers
  /** Event handlers for workflow lifecycle */
  eventHandlers?: FlowDropEventHandlers;

  // NEW: Feature flags
  /** Feature configuration */
  features?: FlowDropFeatures;

  // NEW: Default settings overrides
  /** Initial settings overrides (theme, behavior, editor, ui, api) */
  settings?: PartialSettings;

  /**
   * Lets the embedding page supply a fourth colour-scheme choice, "follow the
   * host". Generic: FlowDrop shows `host.label` verbatim and resolves
   * `host.value` (`'auto'` = the operating system). With it, `'host'` is the
   * default preference; a saved preference the user never chose moves to it, an
   * explicit Light or Dark is kept. `host.subscribe` re-resolves on live changes.
   * Without it: Auto / Light / Dark only. See {@link ColorSchemeOption}.
   */
  colorScheme?: ColorSchemeOption;

  // NEW: Draft storage key
  /** Custom storage key for workflow drafts */
  draftStorageKey?: string;

  // NEW: Draft storage backend
  /**
   * Where workflow drafts are persisted.
   *
   * - `'local'` (default): `localStorage` — drafts survive reloads and remain
   *   stored on the device even after the tab or browser is closed, until
   *   saved or cleared. Call `clearAllDrafts()` on logout for shared devices.
   * - `'session'`: `sessionStorage` — drafts are scoped to the tab and removed
   *   when it closes (they do not survive crash-and-reopen).
   * - A custom `DraftStorageAdapter` — note the adapter interface is
   *   synchronous, so it suits in-memory stores and write-through caches;
   *   async backends (IndexedDB, network) need a sync cache in front.
   *
   * The resolved adapter is captured per mount, so multiple FlowDrop
   * instances on one page can use different backends.
   *
   * Note: neither built-in backend protects against same-origin script access
   * (XSS). End users can additionally opt out of draft persistence at runtime
   * via the "Store Drafts in Browser" behavior setting.
   */
  draftStorage?: DraftStorageOption;

  // NEW: Workflow format adapters
  /** Custom workflow format adapters to register */
  formatAdapters?: WorkflowFormatAdapter[];
  /**
   * Format ids this host supports (e.g. `['flowdrop']`). Filters the
   * "Workflow Format" options in the Workflow Settings panel; when one or
   * zero options remain the field is hidden entirely and the stored format
   * is left untouched. Omit to offer every registered format.
   */
  workflowFormats?: string[];
  /**
   * Extra JSON Schema properties for the Workflow Settings panel. Their values
   * are stored in `workflow.config`: loaded from the workflow passed in,
   * returned by `getWorkflow()` and saved with it. The built-in keys (`name`,
   * `description`, `format`, `interface`, `playground`) are reserved: a
   * property using one is ignored with a console warning.
   */
  workflowSettingsSchema?: ConfigSchema;

  // NEW: Visual theme
  /** Visual theme — named built-in ('graphite' | 'classic' | 'minimal' | 'drafter') or custom theme object */
  theme?: FlowDropTheme | FlowDropThemeName;

  // Settings modal customization
  /** Which settings tabs to show in the modal (defaults to all) */
  settingsCategories?: SettingsCategory[];
  /** Show the "Sync to Cloud" button in the settings modal */
  showSettingsSyncButton?: boolean;
  /** Show the reset buttons in the settings modal */
  showSettingsResetButton?: boolean;

  // NEW: Multi-instance support
  /**
   * Identifier for this FlowDrop instance.
   *
   * When omitted, the first mount on the page becomes the *default* instance
   * (id `default`). Additional mounts get auto-generated ids (`fd-1`,
   * `fd-2`, …). Every instance scopes its draft/panel storage keys by id
   * (`flowdrop:draft:<id>:…`); the default instance migrates 1.x bare keys
   * on first read.
   *
   * Pass an explicit id whenever you mount more than one editor with drafts
   * enabled, so keys stay stable across page loads.
   */
  instanceId?: string;

  /**
   * Expose the editor's commands as WebMCP **editor tools** for a
   * browser-resident agent (Chrome 149+ / Edge 150+ origin trial, Brave Leo,
   * ChatGPT Desktop). `true` uses the defaults — prefix `flowdrop`, mutations
   * behind a confirm dialog; pass a {@link WebMCPMountOptions} to change them.
   * The adapter is loaded on demand (`@flowdrop/flowdrop/webmcp`), so the
   * core bundle is unchanged when this is off. No-op in browsers without the
   * API. Default off.
   */
  webmcp?: boolean | WebMCPMountOptions;

  /**
   * The host's save/run/status hooks, published on the instance as
   * `instance.host` for every agent surface the editor has — the AI
   * Assistant panel's tool loop today, the WebMCP editor tools when
   * {@link webmcp} is on. `onSave` defaults to the mount's own Save. Hooks
   * given inside the {@link webmcp} option take precedence, so a host that
   * already passes them there need not repeat them; pass them here when the
   * assistant must be able to run the workflow even with WebMCP switched off.
   */
  host?: HostHooks;

  /**
   * Customise the canvas context menu (right-click on a node, a selection or
   * the empty canvas; Shift+F10 / the Menu key). `items(ctx, defaults)`
   * receives the built-in entries and returns the final list: append, remove,
   * reorder or pass them through. It is synchronous; if it throws or returns a
   * non-array the built-in entries are used. Errors thrown by an entry's `run`
   * are logged, never rethrown. The menu only opens in `mode: 'edit'`.
   * Passed straight to the editor, not published on the instance: unlike
   * {@link host} (agent surfaces), this is purely editor UI.
   */
  contextMenu?: ContextMenuOptions;
}

/** Options for {@link MountedFlowDropApp.runCommand}. */
export interface RunCommandOptions {
  /**
   * Make the command's result the workflow's clean starting point: no undo
   * step and not dirty. Refused with `code: 'DIRTY'` when the workflow already
   * has unsaved changes.
   */
  baseline?: boolean;
}

/**
 * Return type for mounted FlowDrop app
 */
export interface MountedFlowDropApp {
  /**
   * This mount's state container — workflow, history, playground, interrupts,
   * categories, and the rest. The 2.0 replacement for the removed
   * module-level store APIs: where 1.x called `workflowActions.addNode(...)`
   * or `historyService.undo()`, call `app.instance.workflow.addNode(...)` /
   * `app.instance.history.undo()` on the mount that owns the editor.
   */
  instance: FlowDropInstance;

  /**
   * Lock the editor (see the `lock` mount option) or, with `null`, unlock it.
   * The same as `app.instance.lock.set(...)`.
   */
  setLock: (lock: EditorLock | null) => void;

  /**
   * Destroy the app and clean up resources
   */
  destroy: () => void;

  /**
   * Check if there are unsaved changes
   */
  isDirty: () => boolean;

  /**
   * Mark the workflow as saved (clears dirty state)
   */
  markAsSaved: () => void;

  /**
   * Get the current workflow data
   */
  getWorkflow: () => Workflow | null;

  /**
   * Trigger save operation. Resolves `true` when the workflow was written,
   * `false` when the person cancelled it or there was nothing to save; rejects
   * when the request failed. Calls `onAfterSave`, `onSaveError` and
   * `onApiError`, but not `onBeforeSave`. Do not wait for it inside one of the
   * save handlers: it joins the save that is waiting for that handler.
   */
  save: () => Promise<boolean>;

  /**
   * Trigger export operation (downloads JSON)
   */
  export: () => void;

  /**
   * Clear all FlowDrop workflow drafts from the configured draft storage
   * (`localStorage` unless changed via the `draftStorage` mount option).
   *
   * Removes every key beginning with `flowdrop:draft:` plus the custom
   * `draftStorageKey` configured at mount time (if any). Call this from
   * the host application's logout handler so drafts do not persist across
   * user sessions on shared devices.
   *
   * @returns The number of entries removed.
   */
  clearAllDrafts: () => number;

  /**
   * Run one Command Console command against this mount's workflow, as if it
   * had been typed into the console: `await app.runCommand('layout auto')`.
   *
   * `command` is a console line (parsed with the editing DSL) or an already
   * parsed `Command` object. An object is checked first: an unknown `type`, or
   * a field that is missing or of the wrong kind, resolves with
   * `code: 'INVALID_ARGUMENT'` and runs nothing. Never rejects: failures (a
   * line that does not parse, an unknown node, ...) resolve to
   * `{ ok: false, error, code }`.
   *
   * - **Waits for the workflow.** The mount resolves before the editor has
   *   loaded its workflow, so a call made right after mounting waits for it.
   *   If the mount is destroyed first, or was already destroyed, the call
   *   resolves with `{ ok: false, code: 'NO_WORKFLOW' }`.
   * - **One undo step per call**, the same as typing the command in the
   *   console; the workflow becomes dirty.
   * - **Sizes before first paint.** `layout auto` reads node sizes the canvas
   *   has measured and `layout beautify` asks the mounted canvas to measure
   *   them. A call made before the canvas has rendered falls back to computed
   *   geometry, so the result can differ slightly from the same command run
   *   later.
   * - **`options.baseline`** makes the command's result the workflow's clean
   *   starting point: `isDirty()` is `false` afterwards and the undo history
   *   starts over from it (earlier undo steps are cleared too). Useful to
   *   tidy a loaded model before the user sees it. It needs a workflow with no
   *   unsaved changes: when the workflow is dirty the command is not run and
   *   the call resolves with `{ ok: false, code: 'DIRTY' }`. `undo` and `redo`
   *   are refused with `code: 'INVALID_ARGUMENT'`. `onDirtyStateChange` and
   *   `onWorkflowChange` are not called for a baseline run; a failed command
   *   that still left changes is reported once it returns. A failed command,
   *   or one that changes nothing (`info`, `list nodes`), keeps the undo
   *   history. A draft saved earlier is not overwritten by the re-baselined
   *   workflow.
   * - **Read-only mounts** (`mode: 'readonly' | 'locked'`) accept it too, so a
   *   host can lay out a model it only displays.
   * - **UI actions** (select a node, open its config panel, fit/zoom/pan) are
   *   applied by `mountFlowDropApp`'s editor shell. `mountWorkflowEditor` has
   *   no shell, so they are dropped there.
   * - **Console commands** (`session`, `mode`, `runs`, `save`, `export`) belong
   *   to the editor Console and are not available: they resolve with
   *   `{ ok: false, code: 'CONSOLE_REFUSED' }` (`session` lines keep the
   *   `SESSION_REFUSED` code they had in 2.18), and the error names the WebMCP
   *   tool that does the same where there is one (`set_editor_mode`, `save`).
   */
  runCommand: (command: string | Command, options?: RunCommandOptions) => Promise<CommandResult>;

  /**
   * The WebMCP registration when the `webmcp` mount option was set and the
   * browser has the API; `undefined` otherwise. The adapter attaches in the
   * background once the workflow is loaded, so this is `undefined` for a
   * moment after mount even when the API exists. Detached automatically on
   * `destroy()`.
   */
  readonly webmcp?: WebMCPHandle;
}

/**
 * Internal state for a mounted FlowDrop instance
 */
interface MountedAppState {
  svelteApp: ReturnType<typeof mount>;
  draftManager: DraftAutoSaveManager | null;
  eventHandlers: FlowDropEventHandlers | null;
  /** Unsubscribe from the draft opt-out settings listener (null when drafts are disabled) */
  unsubscribeDraftSettings: (() => void) | null;
}

// ---------------------------------------------------------------------------
// Instance acquisition
// ---------------------------------------------------------------------------

/** Whether a mount currently owns the page-default instance. */
let defaultInstanceClaimed = false;

/**
 * Resolve the FlowDrop instance for a new mount.
 *
 * No `instanceId` + default unclaimed → the page-default instance (legacy
 * storage keys, reachable via the module-level store APIs). Everything else
 * gets its own isolated instance.
 */
function acquireInstance(instanceId?: string): { fd: FlowDropInstance; isDefault: boolean } {
  if (!instanceId && !defaultInstanceClaimed) {
    defaultInstanceClaimed = true;
    return { fd: getDefaultInstance(), isDefault: true };
  }
  return { fd: createFlowDropInstance({ id: instanceId }), isDefault: false };
}

/**
 * Release a mount's instance on destroy.
 *
 * Non-default instances are fully destroyed (subscriptions, effect roots,
 * callbacks). The default instance is only *released* — its callbacks are
 * cleared but its reactive wiring stays alive, matching the pre-multi-instance
 * behavior where module stores survived unmount and a later mount reused them.
 */
function releaseInstance(fd: FlowDropInstance, isDefault: boolean): void {
  // Toasts outlive the mount that showed them.
  dismissSaveWarnings(fd);
  if (isDefault) {
    fd.workflow.setOnDirtyStateChange(null);
    fd.workflow.setOnWorkflowChange(null);
    // A host run's status poll must not outlive the mount.
    fd.runs.stopHostPolling();
    defaultInstanceClaimed = false;
  } else {
    fd.destroy();
  }
}

/**
 * Forget the lock of a released default instance. A lock belongs to the mount
 * that set it; the next mount starts unlocked unless its own options say
 * otherwise. Called after the component is unmounted, so a blur during the
 * unmount cannot write into the instance once it is unlocked again.
 */
function releaseLock(fd: FlowDropInstance, isDefault: boolean): void {
  if (isDefault) fd.lock.clear();
}

/**
 * Resolve endpoint config, port config and categories from mount options and
 * apply them to the given instance (API context, port-compatibility checker,
 * categories). Shared by `mountFlowDropApp` and `mountWorkflowEditor`.
 *
 * @returns the resolved {@link EndpointConfig} (merged with defaults), which the
 *   callers forward to their mounted component.
 */
async function configureInstance(
  fd: FlowDropInstance,
  options: {
    endpointConfig?: EndpointConfig;
    portConfig?: PortConfig;
    categories?: CategoryDefinition[];
    authProvider?: AuthProvider;
  }
): Promise<EndpointConfig> {
  const { endpointConfig, portConfig, categories, authProvider } = options;

  // Create endpoint configuration, merging with defaults so all required
  // endpoints are present.
  const { defaultEndpointConfig } = await import('./config/endpoints.js');
  const config: EndpointConfig = endpointConfig
    ? {
        ...defaultEndpointConfig,
        ...endpointConfig,
        endpoints: {
          ...defaultEndpointConfig.endpoints,
          ...endpointConfig.endpoints
        }
      }
    : defaultEndpointConfig;

  // Initialize port configuration (fetch from API when not supplied).
  let finalPortConfig = portConfig;
  if (!finalPortConfig) {
    try {
      finalPortConfig = await fetchPortConfig(config, authProvider);
    } catch (error) {
      logger.warn('Failed to fetch port config from API, using default:', error);
      finalPortConfig = DEFAULT_PORT_CONFIG;
    }
  }

  // Configure this instance's API context and port compatibility checker.
  fd.api.configure(config, authProvider);
  fd.portCompatibility.reinitialize(finalPortConfig);

  // Initialize this instance's categories (fetch from API when not supplied).
  if (categories) {
    fd.categories.initialize(categories);
  } else {
    try {
      const fetchedCategories = await fetchCategories(config, authProvider);
      fd.categories.initialize(fetchedCategories);
    } catch (error) {
      logger.warn('Failed to fetch categories from API, using defaults:', error);
    }
  }

  return config;
}

/**
 * Attach the WebMCP adapter for a `mountFlowDropApp` mount.
 *
 * Adds no request and no mount latency: node types are read lazily from the
 * instance, which `App` fills from the same fetch it already makes (or from
 * the mount's `nodes` option, seeded below), and attachment waits for the
 * workflow to be known so every tool description names it. Resolves
 * `undefined` when the browser has no WebMCP runtime or the mount was
 * destroyed first.
 */
function attachWebMCPToMount(
  fd: FlowDropInstance,
  options: WebMCPMountOptions,
  isDestroyed: () => boolean
): Promise<WebMCPHandle | undefined> {
  return new Promise((resolve) => {
    // Dynamic imports keep the adapter and the rune helper out of the core
    // entry's static graph (see scripts/check-bundle.mjs).
    whenWorkflowLoaded(fd, async () => {
      if (isDestroyed()) return resolve(undefined);
      const { attachWebMCP } = await import('./webmcp/index.js');
      if (isDestroyed()) return resolve(undefined);
      resolve(attachWebMCP(fd, options) ?? undefined);
    });
  });
}

/**
 * Build `runCommand` for a mount (shared by `mountFlowDropApp` and
 * `mountWorkflowEditor`).
 *
 * @param isDestroyed - Whether the mount is gone.
 * @param registerCancel - Registers a callback the mount calls on destroy to
 *   settle a call still waiting for the workflow; returns its unregister.
 * @param onBaseline - Runs after a successful baseline run, e.g. to tell a
 *   draft manager the re-baselined workflow is not an unsaved draft.
 */
function createRunCommand(
  fd: FlowDropInstance,
  isDestroyed: () => boolean,
  registerCancel: (cancel: () => void) => () => void,
  onBaseline?: () => void
): MountedFlowDropApp['runCommand'] {
  const gone = (): CommandResult => ({
    ok: false,
    code: 'NO_WORKFLOW',
    error: 'The editor was destroyed before a workflow was available.'
  });

  const run = (command: string | Command, options?: RunCommandOptions): CommandResult => {
    if (isDestroyed() || !fd.workflow.current) return gone();

    let parsed: Command;
    if (typeof command === 'string') {
      // Every Console line (session, mode, runs, save, export) is refused; a
      // `session` line keeps the code it had in 2.18 so hosts that match it still do.
      const console = consoleRefusal(command);
      if (console) {
        const code = /^session(\s|$)/i.test(command.trim()) ? 'SESSION_REFUSED' : 'CONSOLE_REFUSED';
        return { ok: false, code, error: console };
      }
      const result = parseCommand(command);
      if (!result.ok) return { ok: false, code: 'PARSE_ERROR', error: result.error };
      parsed = result.command;
    } else {
      // Not from the parser: a host may have built it by hand, in plain JS.
      const problem = validateCommand(command);
      if (problem) return { ok: false, code: 'INVALID_ARGUMENT', error: problem };
      parsed = command;
    }

    const baseline = options?.baseline === true;
    if (baseline && fd.workflow.isDirty) {
      return {
        ok: false,
        code: 'DIRTY',
        error:
          'baseline needs a workflow with no unsaved changes; save or discard them first. Nothing was run.'
      };
    }
    // Undo/redo would step past the saved state and then call it clean.
    if (baseline && (parsed.type === 'undo' || parsed.type === 'redo')) {
      return {
        ok: false,
        code: 'INVALID_ARGUMENT',
        error: `${parsed.type} cannot be run as a baseline. Nothing was run.`
      };
    }

    const context = createStoreCommandContext(
      fd.nodeTypes.current ?? [],
      (action) => dispatchUIAction(fd, action),
      fd
    );
    if (!context) return gone();

    // A baseline run is not a change the host should hear about: on release
    // it is told only what is still true (a failed command that left changes).
    const release = baseline ? fd.workflow.muteCallbacks() : null;
    try {
      const result = executeCommand(parsed, context);
      // A command that changed nothing (`info`, `list nodes`, ...) leaves the
      // workflow clean: keep its undo history.
      if (baseline && result.ok && fd.workflow.isDirty) {
        const current = fd.workflow.current;
        if (current) fd.workflow.initialize(current);
        onBaseline?.();
      }
      return result;
    } finally {
      release?.();
    }
  };

  // The promise never rejects, whatever the executor does.
  const settle = (command: string | Command, options?: RunCommandOptions): CommandResult => {
    try {
      return run(command, options);
    } catch (error) {
      logger.error('runCommand failed:', error);
      return {
        ok: false,
        code: 'INTERNAL_ERROR',
        error: `The command failed: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  };

  return (command, options) =>
    new Promise<CommandResult>((resolve) => {
      if (isDestroyed()) return resolve(gone());
      let settled = false;
      let unregister: (() => void) | null = null;
      const finish = (result: CommandResult) => {
        if (settled) return;
        settled = true;
        unregister?.();
        resolve(result);
      };
      // Fires at once when the workflow is already loaded.
      const stopWaiting = whenWorkflowLoaded(fd, () => finish(settle(command, options)));
      if (!settled) {
        unregister = registerCancel(() => {
          stopWaiting();
          finish(gone());
        });
      }
    });
}

/**
 * What the default `onSave` tells an agent when the backend refused the save
 * because things use the workflow, by what the person chose in the dialog.
 */
const SAVE_REFUSED_MESSAGES: Record<SaveRefusalOutcome, string> = {
  kept:
    'Nothing was saved: the change breaks places that use this workflow, so the server refused it. ' +
    'The person was shown those places and kept editing; tell them, do not retry.',
  copied:
    'The workflow itself was not changed: the change breaks places that use it, so the server ' +
    'refused it, and the person saved the draft as a new workflow instead.',
  discarded:
    'Nothing was saved: the change breaks places that use this workflow, so the server refused it, ' +
    'and the person discarded the unsaved changes. The editor now holds the saved version.'
};

/**
 * Mount the full FlowDrop App with navbar, sidebars, and workflow editor
 *
 * Use this for a complete workflow editing experience with all UI components.
 *
 * @param container - DOM element to mount the app into
 * @param options - Configuration options for the app
 * @returns Promise resolving to a MountedFlowDropApp instance
 *
 * @example
 * ```typescript
 * const app = await mountFlowDropApp(document.getElementById("editor"), {
 *   workflow: myWorkflow,
 *   endpointConfig: createEndpointConfig("/api/flowdrop"),
 *   authProvider: new CallbackAuthProvider({
 *     getToken: () => authService.getAccessToken()
 *   }),
 *   eventHandlers: {
 *     onDirtyStateChange: (isDirty) => updateSaveButton(isDirty),
 *     onAfterSave: () => showSuccess("Saved!")
 *   }
 * });
 * ```
 */
export async function mountFlowDropApp(
  container: HTMLElement,
  options: FlowDropMountOptions = {}
): Promise<MountedFlowDropApp> {
  const {
    workflow,
    nodes,
    endpointConfig,
    portConfig,
    categories,
    height = '100vh',
    width = '100%',
    showNavbar = false,
    disableSidebar,
    showToolbox,
    messages,
    configPlacement,
    consolePlacement,
    mode,
    lock,
    onLockAction,
    editorMode,
    testWhenLocked,
    onEditorModeChange,
    playground,
    pipelineId,
    navbarTitle,
    navbarTitleLevel,
    navbarActions,
    branding,
    navbarEnd,
    showSettings,
    showStatus,
    authProvider,
    eventHandlers,
    features: userFeatures,
    settings: initialSettings,
    colorScheme,
    draftStorageKey: customDraftKey,
    draftStorage,
    formatAdapters,
    workflowFormats,
    workflowSettingsSchema,
    theme,
    settingsCategories,
    showSettingsSyncButton,
    showSettingsResetButton,
    instanceId,
    webmcp,
    host,
    contextMenu
  } = options;

  // The host's element callback becomes a snippet: one empty host element, handed
  // to the callback in `setup`, whose return value is the cleanup.
  if (navbarEnd && showNavbar !== true) {
    logger.warn(
      '[FlowDrop] navbarEnd was given but showNavbar is not true: the navbar is hidden, so navbarEnd will not render.'
    );
  }
  const navbarEndSnippet = navbarEnd
    ? createRawSnippet(() => ({
        render: () => '<div class="flowdrop-navbar__host-end"></div>',
        setup: (el) => {
          let cleanup: (() => void) | undefined;
          let gone = false;
          const run = (): void => {
            if (gone) return;
            // untrack: state the host reads must not re-run the navbar. A throwing
            // callback is logged and skipped, so it cannot break the editor.
            try {
              const result = untrack(() => navbarEnd(el as HTMLElement));
              if (typeof result === 'function') cleanup = result;
            } catch (error) {
              logger.error('[FlowDrop] navbarEnd callback failed:', error);
            }
          };
          // On the editor's first render the navbar is built before it is
          // attached to the page; the host gets the element once it is in it.
          if (el.isConnected) run();
          else queueMicrotask(run);
          return () => {
            gone = true;
            cleanup?.();
          };
        }
      }))
    : undefined;

  // Per-instance state container — this is what allows multiple FlowDrop
  // editors to coexist on one page without sharing workflow/history state.
  const { fd, isDefault } = acquireInstance(instanceId);

  // Register custom format adapters before mounting
  if (formatAdapters) {
    for (const adapter of formatAdapters) {
      fd.formats.register(adapter);
    }
  }

  // Merge features with defaults
  const features = mergeFeatures(userFeatures);

  // Resolve this instance's draft storage backend. The adapter is captured
  // here and threaded into the draft manager and clearAllDrafts, so a later
  // mount with a different backend cannot retarget this instance. The
  // module-level default is also updated for the standalone helpers
  // (last mount wins there — instance paths do not depend on it).
  const draftStorageAdapter = resolveDraftStorage(draftStorage ?? 'local');
  setDraftStorage(draftStorageAdapter);

  // Apply initial settings overrides and initialize theme
  await initializeSettings({
    defaults: initialSettings,
    colorScheme
  });
  // The registration this mount made, if any, released again on destroy.
  const hostColorSchemeRegistration = colorScheme?.host ? getHostColorSchemeRegistration() : null;

  // Resolve and apply endpoint config, port config and categories to this
  // instance (see configureInstance).
  const config = await configureInstance(fd, {
    endpointConfig,
    portConfig,
    categories,
    authProvider
  });

  // Set up event handler callbacks in this instance's store
  if (eventHandlers?.onDirtyStateChange) {
    fd.workflow.setOnDirtyStateChange(eventHandlers.onDirtyStateChange);
  }

  if (eventHandlers?.onWorkflowChange) {
    fd.workflow.setOnWorkflowChange(eventHandlers.onWorkflowChange);
  }

  // The mount's `nodes` seed the instance's node-type list; App replaces it
  // with the merged (props + format nodes) list as soon as it has one.
  if (nodes && nodes.length > 0) {
    fd.nodeTypes.set(nodes);
  }

  // Create the Svelte App component with configuration
  const svelteApp = mount(App, {
    target: container,
    props: {
      instance: fd,
      workflow,
      nodes,
      height,
      width,
      showNavbar,
      disableSidebar,
      showToolbox,
      messages,
      configPlacement,
      consolePlacement,
      mode,
      lock,
      onLockAction,
      editorMode,
      testWhenLocked,
      onEditorModeChange,
      playground,
      pipelineId,
      navbarTitle,
      navbarTitleLevel,
      navbarActions,
      branding,
      navbarEnd: navbarEndSnippet,
      showSettings,
      showStatus,
      endpointConfig: config,
      authProvider,
      // App's event-handler props are flat (the grouped `eventHandlers` option
      // is a mount-API convenience). onDirtyStateChange / onWorkflowChange are
      // wired into the instance store above; onBeforeUnmount is handled in
      // unmount() below; the remaining handlers map 1:1 to App props.
      onBeforeSave: eventHandlers?.onBeforeSave,
      onAfterSave: eventHandlers?.onAfterSave,
      onSaveError: eventHandlers?.onSaveError,
      onSavedAsCopy: eventHandlers?.onSavedAsCopy,
      onDiscardDraft: () => state.draftManager?.markAsSaved(),
      onSavedHere: draftSaved,
      onApiError: eventHandlers?.onApiError,
      onWorkflowLoad: eventHandlers?.onWorkflowLoad,
      onExternalEdit: eventHandlers?.onExternalEdit
        ? (node, link) => eventHandlers.onExternalEdit!(node, link)
        : undefined,
      onBeforeConfigOpen: eventHandlers?.onBeforeConfigOpen,
      onBeforeSwap: eventHandlers?.onBeforeSwap,
      onAfterSwap: eventHandlers?.onAfterSwap,
      features,
      theme,
      settingsCategories,
      showSettingsSyncButton,
      showSettingsResetButton,
      workflowFormats,
      workflowSettingsSchema,
      contextMenu
    }
  });

  // Set up draft auto-save manager
  let draftManager: DraftAutoSaveManager | null = null;
  let unsubscribeDraftSettings: (() => void) | null = null;
  let cancelDraftOffer: (() => void) | null = null;

  // A read-only or locked mount can never change the workflow, so it neither
  // writes nor offers drafts: one an editable visit left behind stays, unless
  // the user opts out of browser drafts.
  const canEdit = mode !== 'readonly' && mode !== 'locked';

  // Instance-scoped prefix: every instance (including the default) gets
  // 'flowdrop:draft:<id>' sub-keys.
  const storageKey = getDraftStorageKey(workflow?.id, customDraftKey, fd.storagePrefix);

  if (features.autoSaveDraft && canEdit) {
    // One-time migration: 1.x stored the page-default instance's drafts under
    // the bare 'flowdrop:draft:<workflowId>' key. Move an existing draft to
    // the scoped key so an upgrade mid-edit doesn't lose work.
    if (fd.isDefault && !customDraftKey) {
      migrateLegacyDraftKey(
        getDraftStorageKey(workflow?.id, undefined, DEFAULT_DRAFT_PREFIX),
        storageKey,
        draftStorageAdapter
      );
    }

    draftManager = new DraftAutoSaveManager({
      storageKey,
      interval: features.autoSaveDraftInterval,
      enabled: features.autoSaveDraft,
      getWorkflow: () => fd.workflow.current,
      isDirty: () => fd.workflow.isDirty,
      // User-facing opt-out: the "Store Drafts in Browser" behavior setting.
      // Checked on every save so toggling it takes effect immediately.
      isPersistenceAllowed: () => getBehaviorSettings().storeDraftsInBrowser,
      storage: draftStorageAdapter
    });

    draftManager.start();

    // Offer a draft left behind by an earlier session (a reload, a crash).
    // Not for a brand-new workflow: its key is shared by every tab.
    const offerKey = draftManager.getStorageKey();
    if (!offerKey.endsWith(':new')) {
      const manager = draftManager;
      const offerDraft = (loaded: Workflow): void => {
        const draft = loadDraft(offerKey, draftStorageAdapter);
        const offer = draftOffer(draft, loaded);
        if (!draft) return;
        if (!offer) {
          manager.clearDraft();
          return;
        }
        const text = fd.messages().drafts;
        // The offer is open until Restore or Discard: keep the draft meanwhile.
        const release = manager.holdDraft();
        showWarning(
          {
            title: text.found({ time: draftTimeLabel(offer.savedAt) }),
            body: offer.savedSince ? text.savedSince : undefined,
            actions: [
              {
                label: text.restore,
                primary: true,
                onClick: () => {
                  // A locked workflow refuses the restore, and saving the draft
                  // now would write the saved version over it. Keep the hold, so
                  // the clean workflow does not delete the draft either: it is
                  // offered again when the workflow next opens.
                  if (fd.workflow.locked) {
                    showInfo(text.restoreLocked);
                    return;
                  }
                  release();
                  fd.workflow.batchUpdate({
                    nodes: draft.workflow.nodes,
                    edges: draft.workflow.edges,
                    name: draft.workflow.name,
                    description: draft.workflow.description,
                    interface: draft.workflow.interface,
                    playground: draft.workflow.playground,
                    // Explicit, so a bus or lanes the draft had deleted go too.
                    metadata: {
                      buses: draft.workflow.metadata?.buses,
                      swimlanes: draft.workflow.metadata?.swimlanes
                    }
                  });
                  manager.forceSave();
                }
              },
              {
                label: text.discard,
                onClick: () => {
                  release();
                  manager.clearDraft();
                }
              }
            ]
          },
          { id: `flowdrop:draft-offer:${offerKey}` }
        );
      };
      if (fd.lock.isLocked) {
        // A locked editor cannot restore, so the offer waits for the lock to go.
        // Meanwhile the workflow is clean and an autosave tick would delete the
        // draft: hold it until then.
        const releaseLockHold = manager.holdDraft();
        const stopWatching = fd.lock.onChange((locked) => {
          if (locked) return;
          stopWatching();
          releaseLockHold();
          cancelDraftOffer = whenWorkflowLoaded(fd, offerDraft);
        });
        cancelDraftOffer = () => {
          stopWatching();
          releaseLockHold();
        };
      } else {
        cancelDraftOffer = whenWorkflowLoaded(fd, offerDraft);
      }
    }
  }

  if (features.autoSaveDraft) {
    // When the user opts out, also remove the draft already in storage.
    unsubscribeDraftSettings = onSettingsChange((event) => {
      if (
        event.category === 'behavior' &&
        event.key === 'storeDraftsInBrowser' &&
        event.newValue === false
      ) {
        // The manager knows the key a first save moved the draft to.
        if (draftManager) draftManager.clearDraft();
        else {
          deleteDraft(storageKey, draftStorageAdapter);
          // No migration ran on this mount: a 1.x draft is still under its old key.
          if (fd.isDefault && !customDraftKey && workflow?.id) {
            deleteDraft(
              getDraftStorageKey(workflow.id, undefined, DEFAULT_DRAFT_PREFIX),
              draftStorageAdapter
            );
          }
        }
      }
    });
  }

  // Store state for cleanup
  const state: MountedAppState = {
    svelteApp,
    draftManager,
    eventHandlers: eventHandlers ?? null,
    unsubscribeDraftSettings
  };

  /**
   * A save was written, from the Save button, autosave or `app.save()`. The draft
   * of a new workflow moves from '<prefix>:new', which every tab shares, to the
   * workflow's own key, so that it is offered when that workflow opens again.
   */
  function draftSaved(): void {
    const manager = state.draftManager;
    if (!manager) return;
    const id = fd.workflow.current?.id;
    if (!customDraftKey && id) {
      manager.updateStorageKey(getDraftStorageKey(id, undefined, fd.storagePrefix));
    }
    // An offer to restore the stored draft is still open: it stays until that is answered.
    if (manager.held) return;
    // A saved workflow has no draft, but edits made while it was saved are one,
    // written anew: the stored one may be from before the workflow had its id.
    if (fd.workflow.isDirty) manager.forceSave();
    else manager.markAsSaved();
  }

  // WebMCP editor tools, opt-in. Attached below, once `mountedApp` exists —
  // its default `onSave` is `mountedApp.save()`.
  let webmcpHandle: WebMCPHandle | undefined;
  let destroyed = false;
  // Calls to runCommand still waiting for the workflow; settled on destroy.
  const pendingRuns = new Set<() => void>();

  // Ask the browser to confirm leaving the page while there are unsaved changes.
  let removeLeaveGuard: (() => void) | undefined;
  if (
    features.confirmUnsavedLeave &&
    mode !== 'readonly' &&
    mode !== 'locked' &&
    typeof window !== 'undefined'
  ) {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (!fd.workflow.isDirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    removeLeaveGuard = () => window.removeEventListener('beforeunload', onBeforeUnload);
  }

  /**
   * The mount's Save (`app.save()`, the default WebMCP `onSave`). `heard.onRefused`
   * hears when the backend refused it because things use the workflow,
   * `heard.onWarnings` what the backend reported about what it did write.
   */
  const saveFromMount = (
    heard: Pick<GlobalSaveOptions, 'onRefused' | 'onWarnings'> = {}
  ): Promise<boolean> =>
    globalSaveWorkflow({
      instance: fd,
      ...heard,
      features,
      // The outcome of the save reaches the host as from the Save button.
      // `onBeforeSave` is not asked: a host may hold a save back there and
      // write it with `app.save()` once it is ready.
      eventHandlers: {
        onAfterSave: eventHandlers?.onAfterSave,
        onSavedAsCopy: eventHandlers?.onSavedAsCopy,
        onSaveError: eventHandlers?.onSaveError,
        onApiError: eventHandlers?.onApiError,
        onWorkflowLoad: eventHandlers?.onWorkflowLoad
      },
      onDiscardDraft: () => state.draftManager?.markAsSaved(),
      onSavedHere: draftSaved
    });

  // Create the mounted app interface
  const mountedApp: MountedFlowDropApp = {
    instance: fd,
    setLock: (next) => fd.lock.set(next),
    get webmcp() {
      return webmcpHandle;
    },

    destroy: () => {
      removeLeaveGuard?.();
      // Remove the agent-facing tools before anything else goes away.
      destroyed = true;
      webmcpHandle?.detach();
      for (const cancel of [...pendingRuns]) cancel();

      // Call onBeforeUnmount if provided
      if (state.eventHandlers?.onBeforeUnmount) {
        const currentWorkflow = fd.workflow.current;
        if (currentWorkflow) {
          state.eventHandlers.onBeforeUnmount(currentWorkflow, fd.workflow.isDirty);
        }
      }

      // Stop draft manager
      if (state.draftManager) {
        // Save one final draft if dirty (no-op when the user opted out)
        if (fd.workflow.isDirty) {
          state.draftManager.forceSave();
        }
        state.draftManager.stop();
      }

      // A draft offer still waiting for the workflow is no longer wanted
      cancelDraftOffer?.();

      // Stop listening for the draft opt-out setting
      if (state.unsubscribeDraftSettings) {
        state.unsubscribeDraftSettings();
        state.unsubscribeDraftSettings = null;
      }

      if (hostColorSchemeRegistration !== null) {
        releaseHostColorScheme(hostColorSchemeRegistration);
      }

      // Release this mount's instance: clears its callbacks (and, for
      // non-default instances, all subscriptions/effect roots) without
      // touching sibling instances on the same page.
      releaseInstance(fd, isDefault);

      // Unmount Svelte app
      unmount(state.svelteApp);
      releaseLock(fd, isDefault);
    },

    isDirty: () => fd.workflow.isDirty,

    markAsSaved: () => {
      fd.workflow.markAsSaved();
      if (state.draftManager) {
        // Migrate the draft key when the host confirms a save. New workflows start
        // on '<prefix>:new', a key shared across all tabs. If the host has
        // written the server-assigned ID back into the store before calling
        // markAsSaved(), we can move to a unique per-workflow key and stop
        // competing with other tabs that may also have unsaved new workflows.
        // Skip when customDraftKey is set — the host manages that key explicitly.
        if (!customDraftKey) {
          const currentWorkflow = fd.workflow.current;
          if (currentWorkflow?.id) {
            state.draftManager.updateStorageKey(
              getDraftStorageKey(currentWorkflow.id, undefined, fd.storagePrefix)
            );
          }
        }
        state.draftManager.markAsSaved();
      }
    },

    getWorkflow: () => fd.workflow.current,

    runCommand: createRunCommand(
      fd,
      () => destroyed,
      (cancel) => {
        pendingRuns.add(cancel);
        return () => pendingRuns.delete(cancel);
      },
      // The re-baselined workflow is clean, so it is not a draft to restore.
      () => state.draftManager?.markAsSaved()
    ),

    save: async () => saveFromMount(),

    export: () => {
      globalExportWorkflow({ instance: fd });
    },

    clearAllDrafts: () => {
      const extras = customDraftKey ? [customDraftKey] : [];
      // Clear this instance's backend, not whatever the module default is now
      const removed = clearAllDraftsFromStorage(extras, draftStorageAdapter);
      if (state.draftManager) {
        state.draftManager.markAsSaved();
      }
      return removed;
    }
  };

  // WebMCP editor tools, opt-in. Attaches in the background — mounting does
  // not wait for it — and detaches with the mount. Defaults `onSave` to the
  // mount's own Save so a browser agent's `save` tool persists exactly like
  // clicking Save does; a host that supplies its own `onSave` overrides it.
  //
  // The same hooks are published on the instance (`fd.host`) whether or not
  // WebMCP is on: the chat panel's tool loop offers `save`, `run` and
  // `run_status` through them, so the built-in assistant and a browser agent
  // persist and run the same way.
  const defaultOnSave: NonNullable<WebMCPMountOptions['onSave']> = async () => {
    // The dialog answers through the callback, before the save resolves.
    const heard: { refused?: SaveRefusalOutcome; warnings?: SaveWarning[] } = {};
    const saved = await saveFromMount({
      onRefused: (outcome) => (heard.refused = outcome),
      onWarnings: (warnings) => (heard.warnings = warnings)
    });
    const data = heard.warnings && { warnings: heard.warnings };
    if (saved) {
      return data ? { ok: true, message: 'Workflow saved with warnings', data } : undefined;
    }
    if (heard.refused) {
      return {
        ok: false,
        code: 'WORKFLOW_IN_USE_BREAKING',
        message: SAVE_REFUSED_MESSAGES[heard.refused],
        // Only a copy can have warnings here.
        ...(data && { data })
      };
    }
    return {
      ok: false,
      code: 'UNAVAILABLE',
      message: 'Nothing was saved: the host cancelled the save or no workflow is loaded.'
    };
  };
  // Hook keys are merged through `definedHostHooks` on both inputs, so an
  // explicit `onSave: undefined` in either never shadows the default.
  const webmcpGiven: WebMCPMountOptions = webmcp === true || !webmcp ? {} : webmcp;
  const { onSave: _s, onRun: _r, onRunStatus: _rs, ...webmcpRest } = webmcpGiven;
  const webmcpOptions: WebMCPMountOptions = {
    ...webmcpRest,
    onSave: defaultOnSave,
    ...definedHostHooks(host ?? {}),
    ...definedHostHooks(webmcpGiven)
  };
  fd.host.set({
    onSave: webmcpOptions.onSave,
    onRun: webmcpOptions.onRun,
    onRunStatus: webmcpOptions.onRunStatus
  });
  if (webmcp) {
    void attachWebMCPToMount(fd, webmcpOptions, () => destroyed).then((handle) => {
      if (destroyed) handle?.detach();
      else webmcpHandle = handle;
    });
  }

  return mountedApp;
}

/**
 * Mount the WorkflowEditor component in a container
 *
 * Simpler alternative to mountFlowDropApp - only mounts the editor without navbar.
 *
 * @param container - DOM element to mount the editor into
 * @param options - Configuration options
 * @returns Promise resolving to a MountedFlowDropApp instance
 */
export async function mountWorkflowEditor(
  container: HTMLElement,
  options: {
    /** Initial workflow to load into the editor */
    workflow?: Workflow;
    endpointConfig?: EndpointConfig;
    portConfig?: PortConfig;
    categories?: CategoryDefinition[];
    authProvider?: AuthProvider;
    /** Instance identifier — see {@link FlowDropMountOptions.instanceId}. */
    instanceId?: string;
    /**
     * Register the built-in markdown/code/template editors. Batteries-included
     * by default (chunks load lazily). See {@link FlowDropFeatures.builtinEditors}.
     * @default true
     */
    builtinEditors?: boolean;
    /** Feature switches this mount honours — see {@link FlowDropFeatures.workflowInterface}. */
    features?: Pick<FlowDropFeatures, 'workflowInterface'>;
    /** Customise the canvas context menu — see {@link FlowDropMountOptions.contextMenu}. */
    contextMenu?: ContextMenuOptions;
    /** Show the canvas toolbox — see {@link FlowDropMountOptions.showToolbox}. @default true */
    showToolbox?: boolean;
    /** The texts of the editor — see {@link FlowDropMountOptions.messages}. */
    messages?: MessagesOption;
    /**
     * Open the editor locked: the workflow is read-only, nothing can change it
     * (canvas, undo), and a banner above the canvas lists `reasons` (plain text,
     * optional link) and offers `actions` (buttons). A button press calls
     * `onLockAction(id)`; the host answers it, for example by removing the lock
     * with `app.setLock(null)`. Selecting, panning, zooming and inspecting stay
     * available. Unset, the editor is not locked and nothing changes.
     */
    lock?: EditorLock | null;
    /** Called with the action's `id` when a person presses a button on the lock banner. */
    onLockAction?: (id: string) => void;
  } = {}
): Promise<MountedFlowDropApp> {
  const {
    workflow,
    endpointConfig,
    portConfig,
    categories,
    authProvider,
    instanceId,
    builtinEditors,
    contextMenu,
    showToolbox,
    messages,
    lock,
    onLockAction,
    features
  } = options;

  // Per-instance state container (see mountFlowDropApp)
  const { fd, isDefault } = acquireInstance(instanceId);

  // Resolve and apply endpoint config, port config and categories to this
  // instance (see configureInstance).
  const config = await configureInstance(fd, {
    endpointConfig,
    portConfig,
    categories,
    authProvider
  });

  // Seed the instance's workflow before mounting so the editor renders it
  // immediately. (1.x accepted this option but silently ignored it.)
  if (workflow) {
    fd.workflow.initialize(workflow);
  }

  // A lock does not stop `initialize`, so the order of the two does not matter.
  if (lock !== undefined) fd.lock.set(lock);
  const unsubscribeLockAction = onLockAction ? fd.lock.onAction((id) => onLockAction(id)) : null;

  const withdrawWorkflowInterface = fd.provideWorkflowInterface(
    () => features?.workflowInterface !== false
  );

  // Only `App` merges and provides the messages by itself.
  const texts = provideMountMessages(fd, messages);

  // Create the Svelte component
  const svelteApp = mount(WorkflowEditor, {
    target: container,
    context: texts.context,
    props: {
      instance: fd,
      endpointConfig: config,
      authProvider,
      builtinEditors,
      contextMenu,
      showToolbox
    }
  });

  let destroyed = false;
  const pendingRuns = new Set<() => void>();

  // Create the mounted app interface (simpler version)
  const mountedApp: MountedFlowDropApp = {
    instance: fd,
    setLock: (next) => fd.lock.set(next),

    destroy: () => {
      destroyed = true;
      for (const cancel of [...pendingRuns]) cancel();
      unsubscribeLockAction?.();
      withdrawWorkflowInterface();
      texts.release();
      releaseInstance(fd, isDefault);
      unmount(svelteApp);
      releaseLock(fd, isDefault);
    },

    isDirty: () => fd.workflow.isDirty,

    markAsSaved: () => fd.workflow.markAsSaved(),

    getWorkflow: () => fd.workflow.current,

    runCommand: createRunCommand(
      fd,
      () => destroyed,
      (cancel) => {
        pendingRuns.add(cancel);
        return () => pendingRuns.delete(cancel);
      }
    ),

    save: async () => {
      return globalSaveWorkflow({ instance: fd });
    },

    export: () => {
      globalExportWorkflow({ instance: fd });
    },

    clearAllDrafts: () => clearAllDraftsFromStorage()
  };

  return mountedApp;
}

/**
 * Unmount a FlowDrop app
 *
 * @param app - The mounted app to unmount
 */
export function unmountFlowDropApp(app: MountedFlowDropApp): void {
  if (app && typeof app.destroy === 'function') {
    app.destroy();
  }
}
