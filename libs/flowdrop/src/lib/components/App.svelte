<!--
  FlowDrop App Component
  Main application wrapper with navbar, sidebars, and workflow editor
  Styled with BEM syntax
-->

<script lang="ts">
  import type { ContextMenuOptions } from '../editor/contextMenu.js';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { on } from 'svelte/events';
  import MainLayout from '$lib/components/layouts/MainLayout.svelte';
  import WorkflowEditor from '$lib/components/WorkflowEditor.svelte';
  import NodeSidebar from '$lib/components/NodeSidebar.svelte';
  import DockedPlayground from '$lib/components/playground/DockedPlayground.svelte';
  import CanvasIconButton from '$lib/components/CanvasIconButton.svelte';
  import IconButton from '$lib/components/primitives/IconButton.svelte';
  import EditorStatusBar from '$lib/components/EditorStatusBar.svelte';
  import MenuIcon from '$lib/components/icons/MenuIcon.svelte';
  import MenuOpenIcon from '$lib/components/icons/MenuOpenIcon.svelte';
  import ConfigForm from '$lib/components/ConfigForm.svelte';
  import NodeInspector from '$lib/components/NodeInspector.svelte';
  import WorkflowSettingsPanel from '$lib/components/WorkflowSettingsPanel.svelte';
  import { getNodeWords } from '$lib/utils/nodeWords.js';
  import WorkflowCompareDialog from '$lib/components/WorkflowCompareDialog.svelte';
  import RunInputsDialog from '$lib/components/RunInputsDialog.svelte';
  import ConfigPanel from '$lib/components/ConfigPanel.svelte';
  import WorkflowInterfaceEditor from '$lib/components/WorkflowInterfaceEditor.svelte';
  import WorkflowPlaygroundSettings from '$lib/components/WorkflowPlaygroundSettings.svelte';
  import {
    resolvePlaygroundChat,
    withPlaygroundChat,
    withoutInterfaceTurns
  } from '$lib/utils/playgroundChat.js';
  import ReadOnlyDetails from '$lib/components/ReadOnlyDetails.svelte';
  import LockFence from '$lib/components/LockFence.svelte';
  import { testModeBlocker, type ConsoleHost } from '$lib/commands/console.js';
  import { provideEditBlocker, provideTestBlocker } from '../stores/editorModeStore.svelte.js';
  import CommandConsole from '$lib/components/console/CommandConsole.svelte';
  import ConsoleStrip from '$lib/components/console/ConsoleStrip.svelte';
  import {
    resolveSidebarWidths,
    SIDEBAR_MIN_WIDTH,
    SIDEBAR_MAX_WIDTH,
    SIDEBAR_MAX_RATIO,
    clampSidebarWidth
  } from '$lib/utils/sidebarWidths.js';
  import {
    resolveWorkflowSheetWidth,
    clampSheetWidth,
    sheetMaxWidth,
    SHEET_MIN_WIDTH,
    SHEET_KEY_STEP
  } from '$lib/utils/sheetWidths.js';
  import AIChatPanel from '$lib/components/chat/AIChatPanel.svelte';
  import TabbedSurface from '$lib/components/surfaces/TabbedSurface.svelte';
  import type { Snippet } from 'svelte';
  import type { SurfaceTab } from '$lib/components/surfaces/TabbedSurface.svelte';
  import SurfaceOverlay from '$lib/components/surfaces/SurfaceOverlay.svelte';
  import type { UIAction } from '$lib/commands/index.js';
  import NodeSwapPicker from '$lib/components/NodeSwapPicker.svelte';
  import SwapMappingEditor from '$lib/components/SwapMappingEditor.svelte';
  import Navbar from '$lib/components/Navbar.svelte';
  import DoctorMenu from '$lib/components/DoctorMenu.svelte';
  import type { NavbarAction, NavbarBranding } from '$lib/types/navbar.js';
  import type {
    NodeMetadata,
    Workflow,
    WorkflowNode,
    ConfigSchema,
    ExternalEditLink
  } from '$lib/types/index.js';
  import type { InteractiveSwapState, SwapEventContext } from '$lib/utils/nodeSwap.js';
  import {
    computeInteractiveState,
    buildSwapPreviewFromState,
    executeSwap,
    validateSwapResult
  } from '$lib/utils/nodeSwap.js';
  import type { SwapStrategy } from '$lib/utils/nodeSwap.js';
  import { DEFAULT_WORKFLOW_FORMAT } from '$lib/types/index.js';
  import { createEndpointConfig } from '$lib/config/endpoints.js';
  import type { EndpointConfig } from '$lib/config/endpoints.js';
  import { authenticatedFetch } from '$lib/utils/fetchWithAuth.js';
  import { splitWorkflowSettings } from '$lib/utils/workflowSettings.js';
  import type { AuthProvider } from '$lib/types/auth.js';
  import type { FlowDropEventHandlers, FlowDropFeatures } from '$lib/types/events.js';
  import { mergeFeatures } from '$lib/types/events.js';
  import type { FlowDropTheme, FlowDropThemeName } from '$lib/types/theme.js';
  import { buildScopedSkinCss, toScopeId } from '$lib/themes/scopedSkinCss.js';
  import { resolveTheme } from '$lib/themes/index.js';
  import { provideInstance } from '../stores/getInstance.svelte.js';
  import type { FlowDropInstance } from '../stores/instanceContainer.svelte.js';
  import {
    globalSaveWorkflow,
    showCarriedSaveWarnings,
    dismissSaveWarnings,
    dismissStaleSaveWarnings,
    globalExportWorkflow,
    saveRefusal
  } from '$lib/services/globalSave.js';
  import { apiToasts, dismissToast, showError, showInfo } from '$lib/services/toastService.js';
  import { workflowLaunchService } from '$lib/services/workflowLaunchService.js';
  import { canOfferRun } from '$lib/utils/runOffer.js';
  import { collectInterfaceInputs, interfaceFormEntriesFor } from '$lib/utils/workflowInterface.js';
  import { initAutoSave } from '$lib/services/autoSaveService.js';
  import {
    getUiSettings,
    updateSettings,
    seedUiDefaults,
    initializeTheme
  } from '../stores/settingsStore.svelte.js';
  import { logger } from '../utils/logger.js';
  import { currentType, hidesPanel } from '../utils/nodeOffer.js';
  import { runExternalEdit } from '../utils/externalEdit.svelte.js';
  import { provideUIActionTarget } from '../commands/uiActionTarget.js';
  import { themeScope } from '../utils/themeScope.svelte.js';
  import {
    resolveInspectorSurface,
    closeTarget,
    openingNodeTab,
    type NodeInspectorTab
  } from '../utils/inspectorSurface.js';
  import { validateWorkflowData } from '../utils/validation.js';
  import { pageFont } from '../utils/pageFont.js';
  import type { SettingsCategory, SurfacePlacement } from '$lib/types/settings.js';
  import type { EditorPlaygroundConfig } from '../types/playground.js';
  import type { EditorMode } from '../stores/editorModeStore.svelte.js';
  import type { EditorLock } from '../types/lock.js';
  import {
    defaultMessages,
    getMessages,
    hasMessages,
    mergeMessages,
    setMessages,
    m
  } from '$lib/messages/index.js';
  import type { MessagesOverride } from '$lib/messages/index.js';

  /**
   * Configuration props for runtime customization
   */
  interface Props {
    /** Initial workflow to load */
    workflow?: Workflow;
    /** Pre-loaded node types (if provided, skips API fetch) */
    nodes?: NodeMetadata[];
    /** Editor height */
    height?: string | number;
    /** Editor width */
    width?: string | number;
    /** Show the navbar */
    showNavbar?: boolean;
    /** Disable the node sidebar */
    disableSidebar?: boolean;
    /**
     * Show the toolbox on the left edge of the canvas (Move view, Select area,
     * Bus, Lanes). Only an editable canvas in Edit mode has it. @default true
     */
    showToolbox?: boolean;
    /**
     * Default host for the node/workflow configuration panel: `sidebar` (right
     * rail), `modal` (centered overlay), or `below` (bottom panel). Seeds the
     * user setting on first load — a value the user later changes wins.
     * @default 'sidebar'
     */
    configPlacement?: SurfacePlacement;
    /**
     * Default host for the Command Console (the AI Assistant is a tab beside Nodes in the left slot). Seeds the user setting
     * on first load — a value the user later changes wins.
     * @default 'below'
     */
    consolePlacement?: SurfacePlacement;
    /**
     * Editor interaction mode. Replaces the former `readOnly` + `lockWorkflow`
     * boolean pair (2.0 breaking change).
     *
     * | mode         | node drag / connect / select | proximity-connect | node swap | bottom console panel + toggle |
     * |--------------|------------------------------|-------------------|-----------|-------------------------------|
     * | `'edit'`     | enabled                      | enabled           | enabled   | available                     |
     * | `'readonly'` | disabled                     | disabled          | disabled  | hidden                        |
     * | `'locked'`   | disabled                     | disabled          | disabled  | hidden                        |
     *
     * `'readonly'` and `'locked'` also stop a person from changing the workflow
     * anywhere else: the config, interface, workflow settings and Playground
     * settings forms are read-only, and Save (the button and Ctrl/Cmd+S) is
     * refused. A Save of your own in `navbarActions` is refused when it has
     * `role: 'save'`; without the role it runs. The workflow store is not locked,
     * so host code still changes and saves it (`runCommand`, `app.save()`).
     *
     * In 1.x `readOnly` and `lockWorkflow` gated the exact same set of
     * interactions and were always combined as `!readOnly && !lockWorkflow`,
     * so any combination of the two booleans collapsed to "edit" (both false)
     * or "disabled" (either true). `'readonly'` and `'locked'` therefore behave
     * identically today; the two names are kept as distinct intents so future
     * versions can differentiate them without another breaking change.
     *
     * Migration: `readOnly` → `mode="readonly"`; `lockWorkflow` →
     * `mode="locked"`; both `false` (or unset) → `mode="edit"` (the default).
     *
     * @default 'edit'
     */
    mode?: 'edit' | 'readonly' | 'locked';
    /**
     * Start in, or switch to, Test mode: the Playground docked beside the
     * canvas, which keeps the rest of the width (a node opens its inspector as a
     * sheet over it). A second axis beside `mode`: it
     * only takes effect on an editable canvas (`mode: 'edit'`, or any `mode`
     * with `testWhenLocked`) with a saved
     * workflow and no `pipelineId`, and `features.testMode` not off.
     *
     * Seeds `instance.editorMode`, the per-instance store that is the source
     * of truth afterwards (the canvas toolbar's Edit | Test switch writes it, and so
     * can a host: `instance.editorMode.set('test')`). A later change of this
     * prop sets the store again. While Test is the only mode (`testWhenLocked`), a
     * later change of this prop to `'test'` is not kept as a request; to stay in
     * Test after that ends, call `instance.editorMode.set('test')`.
     *
     * @default 'edit'
     */
    editorMode?: EditorMode;
    /**
     * Offer Test mode also when `mode` is `'readonly'` or `'locked'`, for people
     * who may run a workflow but not change it. The Edit | Test switch and the
     * Playground work (conversations, runs, badges, run details); running changes
     * nothing in the workflow. With `true` and such a `mode`, the workflow store
     * also refuses every edit, as under a `lock` (without its banner), including
     * `runCommand` from host code. On such a canvas Test is the only
     * mode: the editor is in it from the start, and the switch shows Edit
     * disabled. While `mode` is `'edit'` it matters only under a `lock` with no
     * actions, which does the same; a `lock` never takes Test mode away.
     * @default false
     */
    testWhenLocked?: boolean;
    /**
     * Lock the editor: the workflow becomes read-only and a banner above the
     * canvas lists the `reasons` and offers the `actions` (buttons the host
     * answers through `onLockAction`). While locked, nothing can change the
     * workflow (canvas, config panels, console, shortcuts, undo) and Save is
     * disabled (a host's own Save action stays enabled; pressing it saves nothing
     * and says the editor is locked); selecting, panning, zooming and inspecting
     * still work. `null`
     * removes the lock. Seeds `instance.lock`, which holds it afterwards
     * (`instance.lock.set(...)`); passing a different value later sets it
     * again, passing the same one does not. Unset, nothing changes.
     */
    lock?: EditorLock | null;
    /**
     * Called with the action's `id` when a person presses a button on the lock
     * banner. The host decides what it does; an "Edit" action is answered by
     * removing the lock.
     */
    onLockAction?: (id: string) => void;
    /**
     * Called when the Edit | Test mode changes after mount (the canvas toolbar switch,
     * the T shortcut, the run pill's "Open", `instance.editorMode.set`). Not called for the
     * initial value. A host uses it to keep its URL in step.
     * With `testWhenLocked`, it follows the screen: requests made while Test is the only mode
     * are not reported, and when a later `mode` or lock makes Test the only mode (or ends
     * that) while Edit was requested, it is called with `'test'` (or `'edit'`). Do not answer
     * it with `instance.editorMode.set`, which would replace that request; feeding it back
     * into the `editorMode` prop is fine. It is not called when Test becomes the only mode
     * because the workflow finished loading; `'edit'` is still reported when that ends.
     */
    onEditorModeChange?: (mode: EditorMode) => void;
    /**
     * How Test mode's Playground follows a run: `pollingInterval` (ms, default
     * 1500) and `shouldStopPolling` (default: stop on `idle` only). A backend
     * that leaves a session `completed` or `failed` after a turn sets
     * `shouldStopPolling` here. Unset, nothing changes.
     */
    playground?: EditorPlaygroundConfig;
    /** Pipeline ID for fetching node execution info */
    pipelineId?: string;
    /** Increments to force a refresh of pipeline node status from the server */
    refreshTrigger?: number;
    /** Custom navbar title */
    navbarTitle?: string;
    /** Heading level of the navbar title: 1 renders it as the page's H1 (default 2) */
    navbarTitleLevel?: 1 | 2;
    /** Custom navbar actions */
    navbarActions?: NavbarAction[];
    /** White-label logo for the navbar (replaces the FlowDrop wordmark) */
    branding?: NavbarBranding;
    /**
     * Host content at the navbar's trailing end, before the settings gear (the
     * navbar's `end` slot), e.g. a user menu. Only shown with the navbar.
     */
    navbarEnd?: Snippet;
    /** Show settings gear icon in navbar */
    showSettings?: boolean;
    /** Show the "Connected" status indicator in the navbar (default: true) */
    showStatus?: boolean;
    /** API base URL */
    apiBaseUrl?: string;
    /** Endpoint configuration */
    endpointConfig?: EndpointConfig;
    /** Authentication provider */
    authProvider?: AuthProvider;
    /**
     * Called before save — return false to cancel. Forwarded to the save
     * pipeline. (Flattened from the former `eventHandlers` object in 2.0.)
     */
    onBeforeSave?: FlowDropEventHandlers['onBeforeSave'];
    /** Called after a successful save. */
    onAfterSave?: FlowDropEventHandlers['onAfterSave'];
    /** Called after a refused save was saved as a copy; replaces following the copy's editor URL. */
    onSavedAsCopy?: FlowDropEventHandlers['onSavedAsCopy'];
    /**
     * Called when the unsaved edits are gone for good: just before the editor
     * follows a saved copy's editor URL (after the workflow is marked saved), or
     * after "Discard my changes" loaded the saved version. The mount API uses it
     * to drop the stored draft.
     */
    onDiscardDraft?: () => void;
    /**
     * Called once a save was written and its workflow is still the one in the
     * editor. The mount API uses it to keep the stored draft in step.
     */
    onSavedHere?: () => void;
    /** Called when a save fails. */
    onSaveError?: FlowDropEventHandlers['onSaveError'];
    /** Called on any API error — return true to suppress the default toast. */
    onApiError?: FlowDropEventHandlers['onApiError'];
    /** Called after a workflow is loaded/imported. */
    onWorkflowLoad?: FlowDropEventHandlers['onWorkflowLoad'];
    /** Called instead of opening a node's external edit link; resolve with the new config. */
    onExternalEdit?: FlowDropEventHandlers['onExternalEdit'];
    /** Called before a node's config panel opens; `false` keeps it closed. */
    onBeforeConfigOpen?: FlowDropEventHandlers['onBeforeConfigOpen'];
    /** Called before a node swap — return false to cancel. */
    onBeforeSwap?: FlowDropEventHandlers['onBeforeSwap'];
    /** Called after a node swap is applied. */
    onAfterSwap?: FlowDropEventHandlers['onAfterSwap'];
    /** Feature configuration */
    features?: FlowDropFeatures;
    /** Visual theme — named built-in ('graphite' | 'classic' | 'minimal' | 'drafter') or custom theme object */
    theme?: FlowDropTheme | FlowDropThemeName;
    /** Which settings tabs to show in the modal */
    settingsCategories?: SettingsCategory[];
    /** Show the "Sync to Cloud" button in the settings modal */
    showSettingsSyncButton?: boolean;
    /** Show the reset buttons in the settings modal */
    showSettingsResetButton?: boolean;
    /** Pluggable swap strategies — instance-scoped, checked in order */
    swapStrategies?: SwapStrategy[];
    /** Additional JSON Schema properties to show in the Workflow Settings panel. Values are persisted in workflow.config. */
    workflowSettingsSchema?: ConfigSchema;
    /**
     * Format ids this host supports (e.g. `['flowdrop']`). Filters the
     * "Workflow Format" options in the Workflow Settings panel; when one or
     * zero options remain the field is hidden entirely and the stored format
     * is left untouched. Omit to offer every registered format.
     */
    workflowFormats?: string[];
    /**
     * Override user-facing strings. Pass either a partial of the `Messages`
     * tree directly, or a callback that returns one. Missing keys fall through
     * to English defaults.
     *
     * For static overrides, a value is fine: `messages={{ common: { save: 'Apply' } }}`.
     * For reactive overrides driven by an i18n library (paraglide, etc.),
     * either form works — Svelte 5's prop reactivity propagates locale changes.
     * The callback form is useful when your translations live behind a
     * function call you'd rather not invoke unless the prop is actually read.
     */
    messages?: MessagesOverride | (() => MessagesOverride);
    /**
     * Customise the canvas context menu. `items` receives the built-in entries
     * and returns the final list. The menu only opens in `'edit'` mode.
     */
    contextMenu?: ContextMenuOptions;
    /** Per-instance state container (created by mount functions). Defaults to the page-default instance. */
    instance?: FlowDropInstance;
  }

  let {
    workflow: initialWorkflow,
    nodes: propNodes,
    height = '100vh',
    width = '100%',
    showNavbar = false,
    disableSidebar = false,
    showToolbox = true,
    configPlacement: configPlacementProp,
    consolePlacement: consolePlacementProp,
    mode = 'edit',
    lock: lockProp,
    onLockAction,
    editorMode: editorModeProp,
    testWhenLocked = false,
    onEditorModeChange,
    pipelineId,
    refreshTrigger = 0,
    navbarTitle,
    navbarTitleLevel = 2,
    navbarActions = [],
    branding,
    navbarEnd,
    showSettings = true,
    showStatus = true,
    apiBaseUrl,
    endpointConfig: propEndpointConfig,
    authProvider,
    onBeforeSave,
    onAfterSave,
    onSavedAsCopy,
    onDiscardDraft,
    onSavedHere,
    onSaveError,
    onApiError,
    onWorkflowLoad,
    onExternalEdit,
    onBeforeConfigOpen,
    onBeforeSwap,
    onAfterSwap,
    features: propFeatures,
    theme: themeProp,
    settingsCategories,
    showSettingsSyncButton,
    showSettingsResetButton,
    swapStrategies,
    workflowSettingsSchema,
    workflowFormats,
    messages: messagesOverride,
    contextMenu,
    playground,
    instance
  }: Props = $props();

  // Resolve (and provide to children) the per-instance state container.
  // Must run during component init — provideInstance reads/sets Svelte context.
  // The instance never changes for a mounted component, so capturing it once is correct.
  // svelte-ignore state_referenced_locally
  const fd = provideInstance(instance);

  // feature flags don't change at runtime
  // svelte-ignore state_referenced_locally
  const features = mergeFeatures(propFeatures);
  // Canvas, Console and agent tools read it from the instance. Only an explicit
  // `false` turns it off: a host may pass the key with `undefined`.
  onDestroy(fd.provideWorkflowInterface(() => features.workflowInterface !== false));

  // Test mode: the `editorMode` prop seeds the instance's store (the source of
  // truth from then on); a later change of the prop sets it again. Setting the
  // value it already holds changes nothing, so the first run is harmless.
  // svelte-ignore state_referenced_locally
  if (editorModeProp) fd.editorMode.set(editorModeProp);

  // The lock: `instance.lock` holds it. The `lock` prop seeds it and sets it
  // again only when the host passes a different value, so the prop and
  // `instance.lock.set(...)` take turns rather than fight: the last one wins.
  // `undefined` means "no opinion".
  // svelte-ignore state_referenced_locally
  let appliedLockProp = lockProp;
  // svelte-ignore state_referenced_locally
  if (lockProp !== undefined) fd.lock.set(lockProp);
  $effect.pre(() => {
    const requested = lockProp;
    if (requested === undefined || requested === appliedLockProp) return;
    appliedLockProp = requested;
    untrack(() => fd.lock.set(requested));
  });
  onMount(() => fd.lock.onAction((id) => onLockAction?.(id)));

  // `mode` is the public API; internally the canvas only cares whether editing
  // is disabled. 'readonly' and 'locked' both disable the same interactions
  // (see the `mode` prop JSDoc for the full matrix). A lock on the editor does
  // the same as `mode="locked"` while it lasts.
  const effectiveMode = $derived(fd.lock.isLocked ? 'locked' : mode);
  const canvasEditable = $derived(effectiveMode === 'edit');
  // The tool runtimes (WebMCP, the AI Assistant, commands) refuse edits while
  // the host's mode is not 'edit', as they do for a locked workflow.
  // Provided, not assigned: only this App withdraws it, so a second App on the
  // same instance keeps its own value when this one unmounts.
  onDestroy(fd.provideReadOnly(() => mode !== 'edit'));
  // `testWhenLocked` opens Test mode on a canvas the host keeps unchanged, so
  // the workflow store takes no edits either, not even from host code.
  const frozen = $derived(testWhenLocked && mode !== 'edit');
  // Taken and released in the effect body, not in its teardown, where state can
  // still read as it was before the change.
  let releaseEdits: (() => void) | null = null;
  $effect.pre(() => {
    const hold = frozen;
    untrack(() => {
      if (hold) releaseEdits ??= fd.holdEdits();
      else {
        releaseEdits?.();
        releaseEdits = null;
      }
    });
  });
  onDestroy(() => releaseEdits?.());
  // The `mode` the forms and Save follow. It trails the prop by this one effect,
  // so a field being typed in is saved while the forms still take it. The store
  // is not locked: host code still edits a read-only mount.
  // svelte-ignore state_referenced_locally
  let formMode = $state(mode);
  $effect.pre(() => {
    const next = mode;
    untrack(() => {
      if (next === formMode) return;
      if (formMode === 'edit' && !fd.workflow.locked && fd.workflow.current) {
        fd.lock.settleEdits();
        flushNodeConfigEdit();
      }
      formMode = next;
    });
  });
  // From this App's own `mode`, not `fd.readOnly`: an App embedded on the same
  // instance (a pipeline view) must not make this one's forms read-only.
  const modeReadOnly = $derived(formMode !== 'edit');
  /** A person cannot change the workflow here, in a form or with Save. */
  const personLocked = $derived(fd.workflow.locked || modeReadOnly);
  // Save's unsaved marker follows the host's mode, not the lock: edits made
  // before a lock arrived are still unsaved (the leave prompt and Run say so).
  const showUnsaved = $derived(mode === 'edit' && fd.workflow.isDirty);

  /**
   * Test mode can be entered: it is offered, the host's mode is `edit` (or
   * `testWhenLocked` is on), this is not a pipeline view, and the workflow is saved (the Playground runs the
   * saved workflow's id). A lock does not remove it: a locked workflow can still
   * be tested, the canvas just stays read-only.
   */
  const testModeBlockedBy = $derived(
    testModeBlocker({
      testModeFeature: !!features.testMode,
      editable: mode === 'edit' || testWhenLocked,
      isPipelineView: !!pipelineId,
      hasSavedWorkflow: !!fd.workflow.current?.id
    })
  );
  const testModeAvailable = $derived(testModeBlockedBy === null);
  // The store answers "which mode is in effect" for everyone: this component,
  // the Console's `mode` and WebMCP's `get_editor_mode`/`set_editor_mode`. The
  // reason is registered at init, not in an `$effect`, so the first render (and
  // SSR) already see it; it is withdrawn when the component is destroyed.
  const withdrawTestBlocker = provideTestBlocker(fd.editorMode, () => testModeBlockedBy);
  onDestroy(withdrawTestBlocker);
  /** Test mode is in effect: requested, and not held back. */
  const effectiveEditorMode = $derived<EditorMode>(fd.editorMode.effective);
  const testMode = $derived(effectiveEditorMode === 'test');

  /** Narrow screens: the Playground is a drawer over the canvas, not a column. */
  const narrowQuery = new MediaQuery('(max-width: 1199px)');
  const narrow = $derived(narrowQuery.current);
  /** Entering Test mode opens the Playground drawer; the person can still close it. */
  let drawerOpen = $derived(testMode);

  /** The node library popover of Test mode (N). */
  let libraryOpen = $state(false);
  let libraryEl = $state<HTMLElement | null>(null);
  $effect(() => {
    if (!testMode || !canvasEditable) libraryOpen = false;
  });
  $effect(() => {
    if (!libraryOpen) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (libraryEl && !libraryEl.contains(event.target as Node)) libraryOpen = false;
    };
    return on(window, 'pointerdown', closeOnOutside, { capture: true });
  });
  function toggleLibrary(): void {
    libraryOpen = !libraryOpen;
    if (libraryOpen) {
      void tick().then(() =>
        libraryEl?.querySelector<HTMLInputElement>('.flowdrop-sidebar__search input')?.focus()
      );
    }
  }

  // Badges follow a run while it is watched, and this effect is the one owner
  // of loading them (through the coalesced fd.runs.requestNodeStatuses): in
  // Test mode always (the shown run, live or finished), in Edit mode while a
  // run exists (live, or ended and still on the run bar, whose fade drops it).
  // They are dropped when neither holds, so Edit mode at rest has none.
  const followRun = $derived(
    !pipelineId && (testMode || fd.runs.activeRun !== null || fd.runs.isLive)
  );
  const EDIT_STATUS_REFRESH_MS = 1500;
  /**
   * Changes whenever the shown run's node statuses may have moved; null when no
   * run is followed. Built from the shown run, its status (a host run changes
   * nothing else) and every batch of new messages.
   */
  const runStatusKey = $derived(
    followRun
      ? [
          fd.playground.activeExecutionId,
          fd.playground.sessionStatus,
          fd.playground.pipelineRefreshTrigger,
          fd.runs.activeRun?.runId,
          fd.runs.activeRun?.status
        ].join('|')
      : null
  );
  $effect(() => {
    if (runStatusKey === null) return;
    untrack(() => fd.runs.requestNodeStatuses());
  });
  // Edit mode has no Playground poll to ride on (and a host run has none at
  // all), so while a run is live the badges are also asked for on a timer.
  $effect(() => {
    if (!followRun || testMode || !fd.runs.isLive) return;
    const timer = setInterval(() => fd.runs.requestNodeStatuses(), EDIT_STATUS_REFRESH_MS);
    return () => clearInterval(timer);
  });
  $effect(() => {
    if (!followRun) return;
    return () => fd.runs.clearNodeStatuses();
  });
  // `edited` marks: shown in Test mode only. The baseline is taken when a run
  // is first seen (live or opened), before any statuses load, so edits made
  // while its statuses are still loading count.
  $effect(() => {
    fd.editedNodes.setVisible(testMode);
  });
  $effect(() => {
    void fd.workflow.current?.id;
    const runId = fd.runs.activeRun?.runId ?? fd.playground.activeExecutionId ?? null;
    untrack(() => fd.editedNodes.track(pipelineId ? null : runId));
  });
  // Crossing between Edit and Test drops a run that has already ended, so the
  // bar does not come back stale. A live run keeps its state.
  $effect(() => {
    void testMode;
    untrack(() => {
      const run = fd.runs.activeRun;
      if (run && run.endedAt !== null) fd.runs.dismissRun();
    });
  });

  // Messages: merge consumer overrides over defaults; expose via context as a
  // getter so consumer-side reactivity (e.g. paraglide-js locale switches)
  // propagates into every child without a subscription. Accepts either a
  // value or a callback — normalize here so the rest of the component sees
  // the merged tree directly.
  // Without texts of its own it takes those it stands under: the canvas of a playground's
  // pipeline speaks as the playground does.
  const outerMessages = hasMessages() ? getMessages() : null;
  let mergedMessages = $derived(
    !messagesOverride && outerMessages
      ? outerMessages()
      : mergeMessages(
          defaultMessages,
          typeof messagesOverride === 'function' ? messagesOverride() : messagesOverride
        )
  );
  // setContext must run during component init (synchronously, not in $effect)
  // — Svelte enforces that. The context value is a getter that closes over
  // the live $derived, so child components always read the current tree.
  setMessages(() => mergedMessages);

  // With `testWhenLocked`, a canvas nobody here can make editable (the host's
  // mode, or a lock that offers no action) leaves Test as the only mode.
  const editBlockedBy = $derived(
    testWhenLocked && (mode !== 'edit' || fd.lock.current?.actions.length === 0)
      ? mergedMessages.navigation.editorMode.editUnavailable
      : null
  );
  onDestroy(provideEditBlocker(fd.editorMode, () => editBlockedBy));
  const testOnly = $derived(fd.editorMode.editBlocker !== null);
  // A later change of the `editorMode` prop sets the mode again. While Test is
  // the only mode, a 'test' coming back from the host (it follows the callback)
  // must not replace the request, so that ending the lock returns to Edit. Down
  // here because it needs the blockers above.
  $effect.pre(() => {
    const requested = editorModeProp;
    if (!requested) return;
    untrack(() => {
      if (requested === 'test' && fd.editorMode.editBlocker !== null) return;
      fd.editorMode.set(requested);
    });
  });

  // Tell the host when the mode on screen moves. `told` is the mode it last
  // knows, so nothing is reported twice and the starting value never is. A Test
  // that is held back is still reported as requested. The callback is read when
  // it fires, so a changed callback prop is the one used.
  let told: EditorMode;
  const reportable = (): EditorMode =>
    editBlockedBy !== null && testModeBlockedBy === null ? 'test' : fd.editorMode.current;
  function tell(mode: EditorMode): void {
    if (mode === told) return;
    told = mode;
    onEditorModeChange?.(mode);
  }
  onMount(() => {
    told = reportable();
    return fd.editorMode.onChange(() => untrack(() => tell(reportable())));
  });
  // A lock or `mode` that makes Test the only mode, or ends that, changes the
  // screen without moving the store. A change of availability alone (a workflow
  // that only now loaded) is no change of mode: it is noted, not reported.
  // svelte-ignore state_referenced_locally
  let wasEditBlocked = editBlockedBy !== null;
  $effect(() => {
    const blocked = editBlockedBy !== null;
    void testModeBlockedBy;
    untrack(() => {
      if (blocked === wasEditBlocked) told = reportable();
      else {
        wasEditBlocked = blocked;
        tell(reportable());
      }
    });
  });
  // Code outside the component tree (the impact dialog) reads the same tree from the instance.
  const words = getNodeWords(fd, () => mergedMessages);
  const releaseMessages = fd.provideMessages(
    () => mergedMessages,
    untrack(() => messagesOverride) ? 'editor' : 'fallback'
  );
  // Do not leave the instance holding a getter into this destroyed component.
  onDestroy(releaseMessages);

  // Default navbar primary actions — used when no `navbarActions` prop is supplied.
  // Derived so the labels track locale changes.
  const defaultPrimaryActions = $derived([
    {
      label: mergedMessages.navigation.save,
      href: '#save',
      icon: 'mdi:file-download-outline',
      variant: 'primary' as const,
      role: 'save' as const,
      disabled: personLocked,
      onclick: (e: Event) => {
        e.preventDefault();
        saveWorkflow();
      }
    },
    {
      label: mergedMessages.navigation.export,
      href: '#export',
      icon: 'mdi:download',
      variant: 'outline' as const,
      onclick: (e: Event) => {
        e.preventDefault();
        exportWorkflow();
      }
    },
    {
      label: mergedMessages.navigation.import,
      href: '#import',
      icon: 'mdi:upload',
      variant: 'outline' as const,
      disabled: !canvasEditable,
      onclick: (e: Event) => {
        e.preventDefault();
        fileInputRef?.click();
      }
    }
  ]);

  // Theme system — resolve named theme or custom object, inject CSS tokens from skin
  // Explicit prop wins; falls back to user's persisted theme preference from settings
  let resolvedTheme = $derived(resolveTheme(themeProp ?? getUiSettings().theme));
  let themeConfig = $derived(resolvedTheme.config);

  // Skin tokens are scoped to this instance (data-fd-scope on .flowdrop-root,
  // copied onto portalled overlays), so two editors with different skins do
  // not overwrite each other and the host page gets no --fd-* variables.
  // See themes/scopedSkinCss.ts. The colour scheme is `data-theme` on this scope element (use:themeScope),
  // not on <html>.
  // One cleaned value for the attribute, the skin rule and fd.skinScope.
  const rawScopeId = $props.id();
  const scopeId = toScopeId(rawScopeId);

  // Publish the scope on the instance so overlays mounted outside this tree
  // (the WebMCP approval dialog) can carry it. Cleared only if still ours.
  $effect(() => {
    fd.skinScope = scopeId;
    return () => {
      if (fd.skinScope === scopeId) fd.skinScope = null;
    };
  });

  $effect(() => {
    if (typeof document === 'undefined') return;
    // The user's Compact Mode hides node descriptions in every theme.
    const display = getUiSettings().compactMode
      ? { ...themeConfig?.display, nodeDetails: 'compact' as const }
      : themeConfig?.display;
    const css = buildScopedSkinCss(scopeId, resolvedTheme.skin, display);
    if (!css) return;

    const style = document.createElement('style');
    style.setAttribute('data-fd-skin', scopeId);
    style.textContent = css;
    document.head.appendChild(style);

    return () => style.remove();
  });

  // Create breadcrumb-style title - at top level to avoid store subscription issues
  let breadcrumbTitle = $derived.by(() => {
    // Use custom navbar title if provided
    if (navbarTitle) {
      return navbarTitle;
    }
    // Default workflow title logic
    const wfName = fd.workflow.name;
    if (!wfName || wfName === 'Untitled Workflow') {
      return 'Workflow / New Workflow';
    }
    return `Workflow / ${wfName}`;
  });

  let nodes = $state<NodeMetadata[]>([]);
  let nodeTypesLoading = $state<boolean>(true);

  // The instance carries the list this editor knows, so code outside the
  // component tree (the WebMCP adapter's list_types / add_node) reads what the
  // editor fetched instead of fetching again.
  $effect(() => {
    fd.nodeTypes.set(nodes);
  });
  // A notice about a saved workflow does not stay over another one, or
  // behind an editor that is gone.
  $effect(() => {
    void fd.workflow.current;
    untrack(() => {
      dismissStaleSaveWarnings(fd);
      fd.saveConflict.dismissStale();
    });
  });
  onDestroy(() => dismissSaveWarnings(fd));
  // Warnings of a "Save as a copy" that loaded this page: shown when the copy is here.
  const loadedWorkflowId = $derived(fd.workflow.current?.id);
  $effect(() => {
    const id = loadedWorkflowId;
    if (!id || !features.showToasts) return;
    untrack(() => showCarriedSaveWarnings(fd, String(id)));
  });

  // Remove workflow prop - use global store directly
  // let workflow = $derived($workflowStore || initialWorkflow);
  let error = $state<string | null>(null);
  let endpointConfig = $state<EndpointConfig | null>(null);

  /**
   * The Edit canvas offers a Run button: the host's mode is `edit`, saved, and
   * either the host supplies `onRun` or the backend has the `workflows.run`
   * endpoint. A lock does not remove it: a locked workflow can still be run (the
   * saved version; `startRun` says so when there are unsaved changes).
   */
  const runOffered = $derived(
    canOfferRun({
      runButton: features.runButton,
      canvasEditable: mode === 'edit',
      pipelineId,
      workflowId: fd.workflow.current?.id,
      hostCanRun: !!fd.host.current.onRun,
      backendCanRun: workflowLaunchService.isSupported(endpointConfig)
    })
  );
  let runStarting = $state(false);

  // The Run form: open while it asks for the inputs; the values stay per workflow id for the page.
  let runDialogOpen = $state(false);
  let runDialogValues = $state<Record<string, unknown>>({});
  let runDialogError = $state<string | null>(null);
  const runInputValues = new Map<string, Record<string, unknown>>();

  /** The inputs a person fills in before a run: the interface inputs the chat binding does not fill. */
  const runInputEntries = $derived.by(() => {
    const workflow = fd.workflow.current;
    if (!workflow) return [];
    // Every input the chat does not fill, also in the Playground's legacy mode (no turn ports, no
    // settings): the server refuses a run that leaves a required input out.
    return interfaceFormEntriesFor(workflow.interface, resolvePlaygroundChat(workflow));
  });

  /**
   * Start the run with these inputs through `host.onRun` or the `workflows.run` endpoint and show it
   * as the shown run. Returns the reason when the run did not start, `null` otherwise.
   */
  async function launchRun(inputs: Record<string, unknown>): Promise<string | null> {
    const workflow = fd.workflow.current;
    if (!workflow?.id) return null;
    try {
      const hostOnRun = fd.host.current.onRun;
      if (hostOnRun) {
        const envelope = await fd.runs.wrapHostHooks(fd.host.current).onRun!(inputs);
        if (envelope.ok && (envelope.data as { queued?: boolean } | undefined)?.queued) {
          showInfo(mergedMessages.runButton.queued);
        }
        return envelope.ok ? null : (envelope.message ?? mergedMessages.runButton.failed);
      }
      const result = await workflowLaunchService.launch(
        endpointConfig,
        workflow.id,
        { inputs, workflow, origin: 'editor' },
        authProvider
      );
      if (result.status === 'launched') {
        fd.runs.openRun(result.pipelineId, result.runStatus);
        if (result.queued) showInfo(mergedMessages.runButton.queued);
        return null;
      }
      if (result.status === 'unsupported') return null;
      return 'message' in result ? result.message : mergedMessages.runButton.failed;
    } catch (error) {
      return error instanceof Error ? error.message : mergedMessages.runButton.failed;
    }
  }

  /**
   * Run the workflow from the canvas: save unsaved changes first, then start the run. A workflow
   * with inputs opens the Run form; one without runs at once. A refusal shows the server's message.
   */
  async function startRun(): Promise<void> {
    if (runStarting) return;
    runStarting = true;
    try {
      if (fd.workflow.isDirty) {
        if (fd.workflow.locked) {
          // A locked editor cannot save: run the saved workflow and say so.
          showInfo(mergedMessages.runButton.lockedUnsaved);
        } else if (!(await saveWorkflow())) {
          // The save toast already explains a failed save.
          return;
        }
      }
      const workflow = fd.workflow.current;
      if (!workflow?.id) return;
      if (runInputEntries.length > 0) {
        runDialogValues = runInputValues.get(workflow.id) ?? {};
        runDialogError = null;
        runDialogOpen = true;
        return;
      }
      const refusal = await launchRun({});
      if (refusal) showError(refusal);
    } finally {
      runStarting = false;
    }
  }

  /** Run from the form: empty required inputs are refused here; a refusal from the server stays in the form. */
  async function submitRunInputs(): Promise<void> {
    const workflowId = fd.workflow.current?.id;
    if (runStarting || !workflowId) return;
    runInputValues.set(workflowId, runDialogValues);
    const collected = collectInterfaceInputs(runInputEntries, runDialogValues);
    if (!collected.ok) {
      const names = (list: { id: string }[]) => list.map((entry) => entry.id).join(', ');
      runDialogError = collected.missing.length
        ? mergedMessages.runInputsDialog.missing({ names: names(collected.missing) })
        : mergedMessages.runInputsDialog.invalid({ names: names(collected.invalid) });
      return;
    }
    runStarting = true;
    runDialogError = null;
    try {
      const refusal = await launchRun(collected.inputs);
      if (refusal) runDialogError = refusal;
      else runDialogOpen = false;
    } finally {
      runStarting = false;
    }
  }

  // ConfigSidebar state
  let isConfigSidebarOpen = $state(false);
  let selectedNodeId = $state<string | null>(null);

  // Workflow settings sidebar state
  let isWorkflowSettingsOpen = $state(false);
  // Inner tab within the workflow-settings surface — see Phase 3 of
  // `.claude/plans/workflow-interface.md`. Settings and the interface editor
  // are two tabs of one surface, not a field inside the settings form.
  let workflowSettingsTab = $state<'settings' | 'interface' | 'playground'>('settings');
  // The Playground tab exists only while the workflow carries Playground
  // settings; a workflow loaded without them shows Settings. Derived rather
  // than reset, so there is no frame with the Playground tab picked and
  // nothing shown, and the pick comes back with a workflow that has them.
  const activeWorkflowSettingsTab = $derived(
    workflowSettingsTab === 'playground' && fd.workflow.current?.playground === undefined
      ? 'settings'
      : workflowSettingsTab
  );

  // Which surface (`config` | `console` | `chat`) is focused in its host. A
  // single selector across hosts: each TabbedSurface highlights this id when it
  // hosts that surface, else falls back to its own first tab. Opening config
  // focuses it wherever it lives (sidebar/modal/below).
  let activeSurface = $state<string>(getUiSettings().bottomPanelTab);

  // Entering Test mode, or loading into it with `?mode=test`, starts with no
  // inspector: the canvas has the room, and a node opens its sheet. Whatever
  // surface was last focused (the persisted Console tab, say) is reset to the
  // config, and Edit mode's workflow tabs do not carry over. Later picks of
  // the Console stick.
  $effect.pre(() => {
    if (testMode)
      untrack(() => {
        activeSurface = 'config';
        isWorkflowSettingsOpen = false;
      });
  });

  // Edit mode's left slot: Nodes | Assistant. Both stay mounted, so the
  // conversation survives tab switches and a trip through Test mode.
  let leftTab = $state<'nodes' | 'assistant'>('nodes');

  // Node swap state
  let swapMode = $state<'idle' | 'picking' | 'mapping'>('idle');
  let swapInteractiveState = $state<InteractiveSwapState | null>(null);
  let swapError = $state<string | null>(null);

  // Built-in workflow settings field names — consumer schemas must not reuse these.
  // 'interface' is reserved too: it names `Workflow.interface`'s own tab, not a
  // workflowSettingsSchema field, but a consumer schema could still collide.
  const WORKFLOW_SETTINGS_RESERVED = new Set([
    'name',
    'description',
    'format',
    'interface',
    'playground'
  ]);

  // Registered formats this host offers — the mount-level `workflowFormats`
  // allowlist filters the registry (an unknown id filters to nothing rather
  // than erroring; the field simply hides).
  // The allowlist is published on the instance too, so the editing commands
  // (`workflow format`, from the Console, WebMCP or `app.run`) offer the same list.
  // Provided, not assigned: only this App withdraws it (the last App mounted wins).
  onDestroy(fd.provideFormatAllowlist(() => workflowFormats ?? null));
  let workflowFormatOptions = $derived(fd.allowedFormatOptions());

  // Workflow configuration schema (derived to pick up dynamic format options)
  let workflowConfigSchema: ConfigSchema = $derived.by(() => {
    const extraProps = Object.fromEntries(
      Object.entries(workflowSettingsSchema?.properties ?? {}).filter(([k]) => {
        if (WORKFLOW_SETTINGS_RESERVED.has(k)) {
          logger.warn(
            `workflowSettingsSchema: property "${k}" is reserved and will be ignored. Choose a different key.`
          );
          return false;
        }
        return true;
      })
    );
    const extraRequired = (workflowSettingsSchema?.required ?? []).filter(
      (k) => !WORKFLOW_SETTINGS_RESERVED.has(k)
    );
    return {
      type: 'object' as const,
      properties: {
        name: {
          type: 'string',
          title: 'Workflow Name',
          default: ''
        },
        description: {
          type: 'string',
          title: 'Description',
          format: 'multiline',
          default: ''
        },
        // A format choice is only real when the host supports more than one
        // format: with a single (or empty) filtered option set the field is
        // hidden, and the stored format is preserved on apply (see onChange).
        ...(workflowFormatOptions.length > 1 && {
          format: {
            type: 'string' as const,
            title: 'Workflow Format',
            description: 'The specification format for this workflow',
            oneOf: workflowFormatOptions,
            default: 'flowdrop'
          }
        }),
        ...extraProps
      },
      required: ['name', ...extraRequired]
    };
  });

  // Workflow configuration values
  let workflowConfigValues = $derived({
    name: fd.workflow.name || '',
    description: fd.workflow.current?.description || '',
    ...(workflowFormatOptions.length > 1 && {
      format: fd.workflow.current?.metadata?.format || 'flowdrop'
    }),
    ...(fd.workflow.current?.config ?? {})
  });

  // Get the current node from the workflow store
  let selectedNodeForConfig = $derived.by(() => {
    const wf = fd.workflow.current;
    if (!selectedNodeId || !wf) return null;
    return wf.nodes.find((node) => node.id === selectedNodeId) || null;
  });

  // WorkflowEditor reference for save functionality
  let workflowEditorRef: WorkflowEditor | null = null;

  /**
   * Fetch node types from the server
   *
   * If propNodes is provided, uses those instead of fetching from API.
   * Uses enhanced API client with authProvider support when available.
   */
  async function fetchNodeTypes(): Promise<void> {
    // If nodes were provided as props, use them directly (skip API fetch)
    if (propNodes && propNodes.length > 0) {
      // Merge format-provided nodes with prop nodes (deduplicate by ID, props take priority)
      const formatNodes = fd.formats.getAllFormatNodes();
      const existingIds = new Set(propNodes.map((n) => n.node_type_id));
      const uniqueFormatNodes = formatNodes.filter((n) => !existingIds.has(n.node_type_id));
      nodes = [...propNodes, ...uniqueFormatNodes];
      nodeTypesLoading = false;
      return;
    }

    // Show loading toast (if toasts are enabled)
    const loadingToast = features.showToasts
      ? apiToasts.loading(mergedMessages.library.loading)
      : null;
    try {
      error = null;

      // Fetch via this instance's API client (configured in initializeApiEndpoints).
      const fetchedNodes: NodeMetadata[] = await fd.api.client.getAvailableNodes();

      // Merge format-provided nodes with API nodes (deduplicate by ID, API takes priority)
      const formatNodes = fd.formats.getAllFormatNodes();
      const existingIds = new Set(fetchedNodes.map((n) => n.node_type_id));
      const uniqueFormatNodes = formatNodes.filter((n) => !existingIds.has(n.node_type_id));
      nodes = [...fetchedNodes, ...uniqueFormatNodes];
      error = null;
      nodeTypesLoading = false;

      // Dismiss loading toast
      if (loadingToast) {
        dismissToast(loadingToast);
      }
    } catch (err) {
      // Dismiss loading toast and show error toast
      if (loadingToast) {
        dismissToast(loadingToast);
      }

      const errorMessage = err instanceof Error ? err.message : 'Unknown error';

      // Notify parent via event handler
      if (onApiError) {
        const suppressToast = onApiError(
          err instanceof Error ? err : new Error(errorMessage),
          'fetchNodes'
        );
        if (suppressToast) {
          // Parent handled the error, keep nodes empty
          nodes = [];
          nodeTypesLoading = false;
          return;
        }
      }

      // Show error and set empty nodes array (no fallback to sample data)
      error = mergedMessages.library.unavailable({ error: errorMessage });
      if (features.showToasts) {
        apiToasts.error(mergedMessages.library.load, errorMessage);
      }

      // Set empty nodes array instead of fallback data
      nodes = [];
      nodeTypesLoading = false;
    }
  }

  /**
   * Retry loading node types
   */
  function retryLoad(): void {
    fetchNodeTypes();
  }

  /**
   * Test API connection
   */
  async function testApiConnection(): Promise<void> {
    try {
      const baseUrl = endpointConfig?.baseUrl || apiBaseUrl || '/api/flowdrop';
      const testUrl = `${baseUrl}/nodes`;

      const response = await authenticatedFetch(
        testUrl,
        { method: 'GET' },
        // The test URL is built from the host's own configuration.
        {
          config: endpointConfig ?? undefined,
          endpointKey: 'nodes.list',
          urlSource: 'host-configured',
          authProvider: fd.api.authProvider
        }
      );
      const data = await response.json();

      if (response.ok && data.success) {
        apiToasts.success('API connection test', 'Connection successful');
      } else {
        apiToasts.error('API connection test', 'Connection failed');
      }
    } catch (err) {
      apiToasts.error('API connection test', err instanceof Error ? err.message : 'Unknown error');
    }
  }

  /**
   * Initialize API endpoints and create enhanced client if authProvider is available
   * Priority: propEndpointConfig > existingConfig > apiBaseUrl > default
   */
  async function initializeApiEndpoints(): Promise<void> {
    // First priority: Use endpointConfig prop if provided (from mountFlowDropApp)
    if (propEndpointConfig) {
      configureApi(propEndpointConfig);
      return;
    }

    // Second priority: Reuse this instance's existing config (e.g. set by a
    // parent layout that already configured fd.api) when no override is given.
    const existingConfig = fd.api.config;
    if (existingConfig && !apiBaseUrl) {
      configureApi(existingConfig);
      return;
    }

    // Third priority: Use provided apiBaseUrl or default
    const baseUrl = apiBaseUrl || '/api/flowdrop';

    const config = createEndpointConfig(baseUrl, {
      timeout: 10000, // 10 second timeout
      retry: {
        enabled: true,
        maxAttempts: 2,
        delay: 1000,
        backoff: 'exponential'
      }
    });

    configureApi(config);
  }

  /**
   * Configure this instance's ApiContext and mirror its config/client into the
   * local state used by child components and the save service.
   */
  function configureApi(config: EndpointConfig): void {
    fd.api.configure(config, authProvider);
    endpointConfig = config;
  }

  let warnedOfPromise = false;

  /** Whether the host lets this node's config panel open (`onBeforeConfigOpen`, `configEdit.hidePanel`). */
  function mayOpenConfig(nodeId: string): boolean {
    const node = fd.workflow.current?.nodes.find((n) => n.id === nodeId);
    if (!node) return true;
    let answer: boolean | void = true;
    try {
      answer = onBeforeConfigOpen?.(node);
    } catch (err) {
      logger.error('onBeforeConfigOpen hook error:', err);
    }
    // The panel opens at once, so there is no waiting for an answer that comes later.
    if (
      !warnedOfPromise &&
      typeof (answer as unknown as PromiseLike<unknown> | undefined)?.then === 'function'
    ) {
      warnedOfPromise = true;
      // eslint-disable-next-line no-console -- a mistake of the host, which the logger would keep quiet
      console.warn(
        '[FlowDrop] onBeforeConfigOpen returned a promise, which is not waited for: the panel opens. Return false itself, not from an async function.'
      );
    }
    return answer !== false && !hidesPanel(node, fd.nodeTypes.current);
  }

  /**
   * Every way to a node's panel ends here. When the host keeps it closed, the
   * panel of another node goes too: it is no longer about the node in hand.
   * Returns whether the panel is open.
   */
  function openNodePanel(nodeId: string): boolean {
    if (!mayOpenConfig(nodeId)) {
      closeConfigSidebar();
      return false;
    }
    selectedNodeId = nodeId;
    isConfigSidebarOpen = true;
    isWorkflowSettingsOpen = false;
    activeSurface = 'config';
    // Reset swap state when switching nodes
    swapMode = 'idle';
    swapInteractiveState = null;
    return true;
  }

  /** Open the node's panel, or close it when it is the one that is open. False when the host refused. */
  function openConfigSidebar(node: Pick<WorkflowNode, 'id'>): boolean {
    if (isConfigSidebarOpen && selectedNodeId === node.id) {
      closeConfigSidebar();
      return true;
    }
    return openNodePanel(node.id);
  }

  /**
   * Test mode: a node was clicked (or double-clicked). Its sheet opens on Last
   * run, or, if another node's sheet is open, switches to this node. Unlike
   * `openConfigSidebar` it never toggles, so the double-click that follows a
   * click does not close what the click opened.
   */
  function showNodeSheet(node: Pick<WorkflowNode, 'id'>): void {
    if (isConfigSidebarOpen && selectedNodeId === node.id) return;
    openNodePanel(node.id);
  }

  function closeConfigSidebar(): void {
    isConfigSidebarOpen = false;
    selectedNodeId = null;
    // Reset swap state when closing
    swapMode = 'idle';
    swapInteractiveState = null;
  }

  // Which tab the open node shows. Picked when the node opens (Last run in Test
  // mode, else Config) and kept until another node opens, so a node that starts
  // running under the cursor does not change the tab by itself: the only
  // dependency is the selected node, the mode is read untracked. The person's pick is a plain assignment. Edit
  // mode always resolves to Config (`NodeInspector`).
  let nodeInspectorTab = $derived<NodeInspectorTab>(
    selectedNodeId ? untrack(() => openingNodeTab(effectiveEditorMode)) : 'config'
  );

  // Messages and canvas nodes light each other up through fd.highlight; the
  // open node is the "selected" one.
  $effect(() => {
    fd.highlight.setSelected(selectedNodeForConfig?.id ?? null);
    return () => fd.highlight.setSelected(null);
  });

  /**
   * A message's node link was clicked: select the node, open its Last run and
   * bring it into view. Only on request (this is the one place the view moves
   * for a run). False when this is not Test mode or the node is gone.
   */
  function revealNodeLastRun(nodeId: string): boolean {
    const node = fd.workflow.current?.nodes.find((n) => n.id === nodeId);
    if (!testMode || !node) return false;
    // Open first: assigning the node afterwards would recompute the tab.
    if (openNodePanel(nodeId)) nodeInspectorTab = 'lastRun';
    workflowEditorRef?.canvasFocusNode(nodeId);
    return true;
  }
  $effect(() => fd.highlight.setRevealHandler(revealNodeLastRun));

  /**
   * A problem's node name was clicked: select the node (its inspector opens)
   * and bring it into view. Unlike a toggle, repeating it keeps it open.
   */
  function focusProblemNode(nodeId: string): boolean {
    const node = fd.workflow.current?.nodes.find((n) => n.id === nodeId);
    if (!node) return false;
    openNodePanel(nodeId);
    workflowEditorRef?.canvasFocusNode(nodeId);
    return true;
  }
  $effect(() => fd.doctor.setFocusHandler(focusProblemNode));
  $effect(() => fd.doctor.setAutoApply(canvasEditable));

  // The Doctor diagnoses the draft a moment after each edit, and on load (and
  // once the workflow has an id). Reading the version and the id is the trigger.
  $effect(() => {
    void fd.workflow.editVersion;
    void fd.workflow.id;
    // The endpoints are configured after mount; their arrival is a trigger too.
    void endpointConfig;
    untrack(() => fd.doctor.schedule());
  });

  /**
   * Toggle workflow settings sidebar
   */
  function toggleWorkflowSettings(): void {
    isWorkflowSettingsOpen = !isWorkflowSettingsOpen;
    // Close config sidebar if opening workflow settings
    if (isWorkflowSettingsOpen) {
      closeConfigSidebar();
      activeSurface = 'config';
    }
  }

  /**
   * Show the workflow's Playground settings: the workflow tabs with the
   * Playground tab selected, as the workflow-settings surface (in Test mode,
   * the inspector sheet). The docked Playground links here.
   */
  function openPlaygroundSettings(): void {
    if (fd.workflow.current?.playground === undefined) return;
    workflowSettingsTab = 'playground';
    closeConfigSidebar();
    isWorkflowSettingsOpen = true;
    activeSurface = 'config';
  }

  /**
   * Start swap mode — transitions the right sidebar to the node picker
   */
  function startSwap(): void {
    panelOnlyForSwap = false;
    swapMode = 'picking';
    swapInteractiveState = null;
  }

  /** The panel is up for the swap picker alone: its config was not asked for. */
  let panelOnlyForSwap = false;

  /** Swap from the canvas context menu: open the node's panel in the picker. */
  function swapFromCanvas(nodeId: string): void {
    panelOnlyForSwap = !(isConfigSidebarOpen && selectedNodeId === nodeId);
    selectedNodeId = nodeId;
    isConfigSidebarOpen = true;
    activeSurface = 'config';
    swapMode = 'picking';
    swapInteractiveState = null;
  }

  /**
   * Handle selection of a target node type for swap
   */
  function handleSwapSelect(metadata: NodeMetadata): void {
    const node = selectedNodeForConfig;
    if (!node) return;

    const wf = fd.workflow.current;
    if (!wf) return;

    // Format compatibility guard — defence-in-depth behind picker's own filter
    const currentFormat = fd.workflow.format;
    if (metadata.formats?.length && !metadata.formats.includes(currentFormat)) {
      return;
    }

    // Port compatibility comes from this instance's checker.
    const interactive = computeInteractiveState(node, metadata, wf.edges, wf.nodes, {
      checker: fd.portCompatibility,
      strategies: swapStrategies
    });

    swapInteractiveState = interactive;
    swapError = null;
    swapMode = 'mapping';
  }

  /**
   * Execute the confirmed node swap
   */
  async function executeNodeSwap(finalState?: InteractiveSwapState): Promise<void> {
    const state = finalState ?? swapInteractiveState;
    if (!state) return;

    const wf = fd.workflow.current;
    if (!wf) return;

    const oldLabel = state.oldNode.data.label;
    const newLabel = state.newMetadata.name;

    // Convert interactive state to swap preview
    const preview = buildSwapPreviewFromState(state, wf.edges);

    // Execute the swap
    const result = executeSwap(state.oldNode, state.newMetadata, preview, wf.nodes, wf.edges);

    // Post-swap validation
    const validation = validateSwapResult(result, mergedMessages);
    if (!validation.valid) {
      logger.error('Swap validation failed:', validation.error);
      swapError = validation.error ?? '';
      return;
    }

    // onBeforeSwap hook — abort if returns false
    if (onBeforeSwap) {
      const swapEventCtx: SwapEventContext = {
        oldNode: state.oldNode,
        newMetadata: state.newMetadata,
        preview,
        portOverrides: [],
        configOverrides: []
      };
      const shouldProceed = await onBeforeSwap(swapEventCtx);
      if (shouldProceed === false) return;
    }

    // Apply as a single atomic swap with descriptive history entry
    fd.workflow.swapNode({
      nodes: result.updatedNodes,
      edges: result.updatedEdges,
      description: mergedMessages.swap.historyEntry({ from: oldLabel, to: newLabel }),
      oldNodeId: state.oldNode.id,
      newNodeId: state.newNodeId,
      portMappings: preview.portMappings
    });

    // onAfterSwap hook (fire-and-forget — swap is already applied)
    if (onAfterSwap) {
      try {
        onAfterSwap(result, state.oldNode, state.newNodeId);
      } catch (err) {
        logger.error('onAfterSwap hook error:', err);
      }
    }

    // Select the new node in the sidebar
    const newNodeId = state.newNodeId;
    selectedNodeId = newNodeId;
    // The panel now is about another node, so the host is asked about that one.
    if (!mayOpenConfig(newNodeId)) closeConfigSidebar();

    // Reset swap state
    swapMode = 'idle';
    swapInteractiveState = null;

    // Wait for SvelteFlow to process the new node before updating visual state
    await tick();

    // Refresh the editor visual state
    if (workflowEditorRef) {
      const newNode = result.updatedNodes.find((n) => n.id === newNodeId);
      if (newNode) {
        workflowEditorRef.updateNodeData(newNodeId, newNode.data);
        await workflowEditorRef.refreshEdgePositions(newNodeId);
      }
    }
  }

  /**
   * Cancel swap and return to normal config view
   */
  function cancelSwap(): void {
    swapMode = 'idle';
    swapInteractiveState = null;
    // Opened for the swap alone: a host that has a say over the panel gets it closed again,
    // unasked, since being asked may open a form of its own.
    const node = selectedNodeForConfig;
    if (
      panelOnlyForSwap &&
      node &&
      (onBeforeConfigOpen || hidesPanel(node, fd.nodeTypes.current))
    ) {
      closeConfigSidebar();
    }
    panelOnlyForSwap = false;
  }

  /**
   * Save workflow - thin wrapper that delegates to globalSaveWorkflow().
   *
   * All save logic (blur flush, metadata construction, API call, event hooks,
   * toast notifications) lives in globalSave.ts — the single source of truth.
   */
  // --- Node config live-edit sessions --------------------------------------
  // Config fields commit live (per change) into the store via
  // fd.workflow.updateNodeConfig(), which coalesces a field-editing session
  // into a single undo step and defers the external change event. We finalize
  // that session — commit the undo step, fire the deferred event, and refresh
  // edge geometry ONCE — on blur, panel close, node switch, and save. Edges are
  // refreshed only here, never per keystroke (that per-change recompute, plus a
  // full-workflow history clone per keystroke, was the original editor freeze).
  let pendingConfigNodeId: string | null = null;

  function flushNodeConfigEdit(): void {
    const nodeId = pendingConfigNodeId;
    pendingConfigNodeId = null;
    fd.workflow.finalizeNodeConfig();
    if (nodeId) {
      // Handle geometry can only have changed via config (e.g. gateway
      // branches); refresh once now that the session is done.
      void workflowEditorRef?.refreshEdgePositions(nodeId);
    }
  }

  // Finalize the previous field session when the open config node changes
  // (switching nodes, or closing the panel). Tracks the node id reactively;
  // the flush itself is untracked so it can't feed back into the effect.
  let lastConfigNodeId: string | null = null;
  $effect(() => {
    const id = activeConfig?.kind === 'node' ? activeConfig.node.id : null;
    if (id !== lastConfigNodeId) {
      lastConfigNodeId = id;
      untrack(() => flushNodeConfigEdit());
    }
  });

  /**
   * Hand a node's external edit link to the host (`onExternalEdit`) and write
   * the config it resolves with. Undefined when the host set no handler, so the
   * link opens as before.
   */
  // Nodes whose host form is open, kept here so reopening the inspector does
  // not open a second one.
  const externalEditPending = new Set<string>();
  const externalEditForConfig = $derived(
    onExternalEdit
      ? (node: WorkflowNode, link: ExternalEditLink) =>
          runExternalEdit({
            node,
            link,
            handler: (n, l) => onExternalEdit(n, l),
            store: fd.workflow,
            // Read when the host resolves: the editor may have been locked meanwhile.
            canWrite: () => canvasEditable,
            pending: externalEditPending,
            onWritten: (written) => {
              workflowEditorRef?.updateNodeData(written.id, written.data);
              void workflowEditorRef?.refreshEdgePositions(written.id);
            }
          })
      : undefined
  );

  async function saveWorkflow(options: { interactive?: boolean } = {}): Promise<boolean> {
    // A locked editor is refused inside globalSaveWorkflow, the one place that
    // decides it: quietly for autosave, with "nothing was saved" for a person.
    // Commit any in-flight config edit so the save and its history are
    // consistent (the value itself is already live in the store).
    flushNodeConfigEdit();
    return globalSaveWorkflow({
      eventHandlers: {
        onBeforeSave,
        onAfterSave,
        onSavedAsCopy,
        onSaveError,
        onApiError,
        onWorkflowLoad
      },
      features,
      instance: fd,
      interactive: options.interactive,
      onDiscardDraft,
      onSavedHere,
      onMarkAsSaved: (version) => fd.workflow.markAsSaved(version)
    });
  }

  /**
   * A person pressed Save where `mode` alone forbids it. `saveWorkflow` would
   * save: the store is not locked, because host code may still save.
   */
  function refuseSave(): void {
    if (!features.showToasts) return;
    showInfo(mergedMessages.lock.saveForbidden, {
      id: `flowdrop:save-locked:${fd.skinScope ?? ''}`
    });
  }

  /**
   * Export workflow - thin wrapper that delegates to globalExportWorkflow().
   *
   * All export logic (flush, metadata construction, file download) lives
   * in globalSave.ts — the single source of truth.
   */
  async function exportWorkflow(): Promise<boolean> {
    return globalExportWorkflow({ features, instance: fd });
  }

  /**
   * What the Console's `save` and `export` commands reach. The refusal comes
   * from `saveRefusal`, the rule `globalSaveWorkflow` itself applies.
   */
  const consoleEditorHost: ConsoleHost = {
    save: async () => {
      const refused = saveRefusal(fd);
      if (refused) return { ok: false, reason: refused };
      const saved = await saveWorkflow();
      return saved
        ? { ok: true }
        : {
            ok: false,
            reason:
              'The workflow was not saved. The editor shows the reason (a notification or the save dialog).'
          };
    },
    export: () => exportWorkflow()
  };

  /**
   * Import workflow from a JSON file
   *
   * Reads the selected file, validates its structure, and loads it into the workflow store.
   */
  function importWorkflow(file: File): void {
    // Import replaces the workflow: not while it is locked or read-only.
    if (!canvasEditable) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      // A lock or read-only mode may have arrived while the file was being read.
      if (!canvasEditable) return;
      try {
        const text = event.target?.result;
        if (typeof text !== 'string') {
          throw new Error('Could not read file contents.');
        }
        const data = JSON.parse(text);
        const validation = validateWorkflowData(data);
        if (!validation.valid) {
          if (features.showToasts) {
            apiToasts.error('Import workflow', validation.error ?? 'Invalid workflow JSON');
          }
          logger.warn('Workflow import validation failed:', validation.error);
          return;
        }
        fd.workflow.initialize(data as Workflow);
        if (features.showToasts) {
          apiToasts.success('Import workflow', 'Workflow imported successfully');
        }
        if (onWorkflowLoad) {
          onWorkflowLoad(data as Workflow);
        }
      } catch (error) {
        const errorObj = error instanceof Error ? error : new Error('Unknown error occurred');
        logger.error('Workflow import failed:', errorObj);
        if (features.showToasts) {
          apiToasts.error('Import workflow', errorObj);
        }
      }
    };
    reader.onerror = () => {
      const message = 'Failed to read the selected file.';
      logger.error(message);
      if (features.showToasts) {
        apiToasts.error('Import workflow', message);
      }
    };
    reader.readAsText(file);
  }

  /**
   * Handle file input change event for workflow import
   */
  function handleImportFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      importWorkflow(file);
    }
    // Reset input so same file can be re-imported
    input.value = '';
  }

  // Function to handle clicks outside the sidebar
  function handleCanvasClick(event: MouseEvent): void {
    // Check if the click is outside the right sidebar
    const rightSidebar = document.querySelector('.flowdrop-main-layout__sidebar--right');
    // Test mode's inspector sheet sits inside the canvas region: a click in it is not a pane click.
    if ((event.target as Element).closest?.('.inspector-sheet')) return;
    // In Test mode only a click on empty canvas closes the sheet (not a node, not a control).
    const target = event.target as Element;
    if (
      testMode
        ? !!target.closest?.('.svelte-flow__pane') && !target.closest('.svelte-flow__node')
        : rightSidebar && !rightSidebar.contains(event.target as Node)
    ) {
      // Close sidebar when clicking outside of it
      if (isConfigSidebarOpen) {
        closeConfigSidebar();
      }
    }
  }

  // Load node types on mount
  onMount(() => {
    // Apply the persisted theme preference to the document and wire its
    // reactivity. Idempotent — a no-op when mountFlowDropApp already
    // initialized it; load-bearing for hosts rendering <App> directly,
    // where nothing else applies data-theme (the persisted light/dark
    // choice was otherwise never restored on reload).
    initializeTheme();

    // Seed placement defaults from mount props without clobbering a returning
    // user's persisted choices (host default < user snapshot).
    seedUiDefaults({
      configPlacement: configPlacementProp,
      consolePlacement: consolePlacementProp
    });

    (async () => {
      try {
        await initializeApiEndpoints();

        // The instance's port compatibility checker is seeded with
        // DEFAULT_PORT_CONFIG at construction; mountFlowDropApp re-initializes
        // it from the backend's port config. SvelteKit routes that render
        // <App> directly keep the defaults (no separate fetch here).

        await fetchNodeTypes();

        // Initialize the workflow store
        if (initialWorkflow) {
          fd.workflow.initialize(initialWorkflow);

          // Emit onWorkflowLoad event
          if (onWorkflowLoad) {
            onWorkflowLoad(initialWorkflow);
          }
        } else {
          // Initialize with a default empty workflow so the editor is functional
          // (e.g., drag-and-drop requires a non-null workflow in the store)
          const defaultWorkflow: Workflow = {
            id: '',
            name: 'Untitled Workflow',
            nodes: [],
            edges: [],
            metadata: {
              schemaVersion: '1.0.0',
              format: DEFAULT_WORKFLOW_FORMAT,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            }
          };
          fd.workflow.initialize(defaultWorkflow);
        }
      } catch (error) {
        logger.error('Failed to initialize editor:', error);
      }
    })();

    // Listen for workflow settings toggle from main navbar
    const handleWorkflowSettingsToggle = () => {
      toggleWorkflowSettings();
    };

    window.addEventListener('workflow-settings-toggle', handleWorkflowSettingsToggle);

    // Initialize auto-save based on user settings
    const cleanupAutoSave = initAutoSave({
      isDirty: () => fd.workflow.isDirty,
      onSave: async () => {
        // A timer must not open a question: a save that needs an answer waits.
        await saveWorkflow({ interactive: false });
      },
      onError: (error) => {
        // Don't show toast for auto-save errors to avoid noise
        logger.warn('Auto-save failed:', error);
      },
      onSuccess: () => {
        logger.debug('Auto-saved workflow');
      }
    });

    return () => {
      window.removeEventListener('workflow-settings-toggle', handleWorkflowSettingsToggle);
      cleanupAutoSave();
    };
  });

  // =========================================================================
  // Surface placement — where the config panel and console/chat are hosted.
  // =========================================================================

  // Test mode shows the inspector as a sheet over the canvas, whatever
  // placement the person chose for Edit mode: no column, so the canvas keeps
  // the width. Workflow settings are a sheet in both modes: the person's
  // placement is for node settings.
  const configPlacement = $derived<SurfacePlacement | 'sheet'>(
    testMode || (!selectedNodeForConfig && isWorkflowSettingsOpen)
      ? 'sheet'
      : getUiSettings().configPlacement
  );

  /** The canvas region's width, for clamping the workflow sheet. */
  let regionWidth = $state(0);
  /** The canvas region, to measure how much of it a sheet covers. */
  let editorMainEl = $state<HTMLElement | null>(null);
  /** Width while the workflow sheet's left edge is being dragged; `null` otherwise. */
  let liveSheetWidth = $state<number | null>(null);
  const workflowSheetWidth = $derived(
    liveSheetWidth ?? resolveWorkflowSheetWidth(getUiSettings(), regionWidth)
  );
  const workflowSheetMax = $derived(sheetMaxWidth(regionWidth));
  let sheetDrag: { startX: number; startWidth: number } | null = null;

  function saveWorkflowSheetWidth(width: number): void {
    updateSettings({ ui: { sheetWidths: { workflow: clampSheetWidth(width, regionWidth) } } });
  }
  function onSheetResizeDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    sheetDrag = { startX: event.clientX, startWidth: workflowSheetWidth };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function onSheetResizeMove(event: PointerEvent): void {
    if (!sheetDrag) return;
    // The handle is on the left edge: dragging left makes the sheet wider.
    liveSheetWidth = clampSheetWidth(
      sheetDrag.startWidth + (sheetDrag.startX - event.clientX),
      regionWidth
    );
  }
  function onSheetResizeUp(): void {
    if (!sheetDrag) return;
    sheetDrag = null;
    if (liveSheetWidth !== null) saveWorkflowSheetWidth(liveSheetWidth);
    liveSheetWidth = null;
  }
  function onSheetResizeKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? SHEET_KEY_STEP * 3 : SHEET_KEY_STEP;
    let next: number | null = null;
    // Arrow left moves the left edge left, so the sheet grows.
    if (event.key === 'ArrowLeft') next = workflowSheetWidth + step;
    else if (event.key === 'ArrowRight') next = workflowSheetWidth - step;
    else if (event.key === 'Home') next = SHEET_MIN_WIDTH;
    else if (event.key === 'End') next = workflowSheetMax;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    saveWorkflowSheetWidth(next);
  }

  /** How much of the canvas's right side an open sheet covers, for fit view. */
  function fitInset(): number {
    const sheet = editorMainEl?.querySelector('.inspector-sheet');
    if (!editorMainEl || !sheet) return 0;
    return Math.max(
      0,
      editorMainEl.getBoundingClientRect().right - sheet.getBoundingClientRect().left
    );
  }
  // Test mode has no right column, so a Console placed in the sidebar uses the
  // bottom panel there; Edit mode keeps the person's placement.
  const consolePlacement = $derived<SurfacePlacement>(
    testMode && getUiSettings().consolePlacement === 'sidebar'
      ? 'below'
      : getUiSettings().consolePlacement
  );

  /** Config surface has something to show (node config or workflow settings). */
  const configActive = $derived(isWorkflowSettingsOpen || !!selectedNodeForConfig);
  /** The Command Console tab is offered by this mount. */
  const consoleTabOffered = features.console;
  /** The AI Assistant is offered: switched on, and a chat backend exists. */
  const chatTabOffered = $derived(
    features.assistant && endpointConfig?.endpoints?.chat !== undefined
  );
  /**
   * The Assistant lives in the left slot, as a tab beside Nodes (Edit mode).
   * A host that disabled the sidebar has no left slot, so the Assistant keeps
   * its old place in the console group for it (until 3.0). Test mode has no
   * Assistant at all: it is the Edit-mode helper.
   */
  const chatInConsoleGroup = $derived(chatTabOffered && disableSidebar && !testMode);
  /** The Assistant is a tab beside Nodes in the left slot. */
  const chatInLeftSlot = $derived(chatTabOffered && !chatInConsoleGroup);
  /** At least one surface of the console group is offered. */
  const consoleGroupOffered = $derived(consoleTabOffered || chatInConsoleGroup);
  /** Console group is available (offered, editable canvas, console toggled open). */
  const consoleActive = $derived(
    consoleGroupOffered && getUiSettings().consoleOpen && canvasEditable
  );

  /**
   * The console-group tabs this mount offers, for whichever host renders them:
   * the Console, plus the Assistant only where there is no left slot for it.
   * Snippets are passed in because they are declared in the template.
   */
  function consoleGroupTabs(consoleBody: Snippet, chatBody: Snippet): SurfaceTab[] {
    return [
      ...(consoleTabOffered
        ? [
            {
              id: 'console',
              label: mergedMessages.navigation.bottomPanel.console,
              content: consoleBody,
              display: 'contents' as const
            }
          ]
        : []),
      ...(chatInConsoleGroup
        ? [{ id: 'chat', label: mergedMessages.navigation.bottomPanel.chat, content: chatBody }]
        : [])
    ];
  }
  /** The Console's toggle strip is drawn: a console group is offered and the canvas is editable. */
  const consoleStripShown = $derived(consoleGroupOffered && canvasEditable);
  /** Id of the Console panel, for the strip's `aria-controls`. */
  const consolePanelId = `${scopeId}-console-panel`;
  const canvasRegionId = `${scopeId}-canvas`;
  /** Node-swap sub-flow occupies the right sidebar regardless of placement. */
  const swapActive = $derived(swapMode !== 'idle');

  const configHere = (loc: SurfacePlacement) => configActive && configPlacement === loc;
  const consoleHere = (loc: SurfacePlacement) => consoleActive && consolePlacement === loc;

  /** Any surface routed to a given host location is present there. */
  const anyHere = (loc: SurfacePlacement) => configHere(loc) || consoleHere(loc);

  /**
   * Metadata for the active config surface, independent of its host. The form
   * itself is rendered by the host via the `configBody` snippet.
   */
  const inspectorSurface = $derived(
    resolveInspectorSurface({
      hasNode: !!selectedNodeForConfig,
      workflowOpen: isWorkflowSettingsOpen
    })
  );
  /** The inspector can be closed. */
  const configClosable = $derived(closeTarget(inspectorSurface) !== null);

  const activeConfig = $derived.by(() => {
    if (inspectorSurface === 'workflow') {
      return {
        kind: 'workflow' as const,
        title: mergedMessages.navigation.workflowSettingsPanelTitle,
        id: fd.workflow.current?.id,
        description: undefined as string | undefined,
        details: [
          {
            label: mergedMessages.details.steps,
            value: String(words.stepsIn(fd.workflow.current?.nodes ?? []))
          },
          {
            label: mergedMessages.details.wires,
            value: String(fd.workflow.current?.edges?.length ?? 0)
          }
        ],
        configTitle: mergedMessages.navigation.workflowSettingsPanelSubtitle,
        marker: undefined
      };
    }
    const node = inspectorSurface === 'node' ? selectedNodeForConfig : null;
    if (node) {
      return {
        kind: 'node' as const,
        node,
        title: node.data.label,
        id: node.id,
        // No filler when the node type has no description: the meta line says enough.
        description: node.data.metadata?.description ?? '',
        details: [
          { label: 'Type', value: node.data.metadata?.type || node.type },
          {
            label: 'Category',
            value: fd.categories.getLabel(node.data.metadata?.category || 'general')
          }
        ],
        configTitle: undefined as string | undefined,
        // The type list is newer than the copy saved with the node.
        marker: currentType(node.data.metadata, nodes)?.marker
      };
    }
    return null;
  });

  /** Close whichever config surface is currently open. */
  function closeActiveConfig(): void {
    // A node closes first; the inspector then falls back to the workflow tabs
    // if they are open. Closing the workflow tabs closes the surface.
    const target = closeTarget(inspectorSurface);
    if (target === 'node') {
      closeConfigSidebar();
    } else if (target === 'workflow') {
      isWorkflowSettingsOpen = false;
    }
  }

  /** Select a surface tab; console/chat also persist as the last bottom tab. */
  function selectSurface(id: string): void {
    activeSurface = id;
    if (id === 'console' || id === 'chat') {
      updateSettings({ ui: { bottomPanelTab: id } });
    }
  }

  const showRightPanel = $derived(
    (!disableSidebar || testMode) && (swapActive || configHere('sidebar') || consoleHere('sidebar'))
  );

  /** Test mode's docked Playground column; resizable, and a drawer when narrow. */
  const TEST_DOCK_WIDTH = 360;
  const dockedInColumn = $derived(testMode && !narrow);

  /** Edit mode's left column keeps a width per tab (Nodes | Assistant). */
  const sidebarWidths = $derived(resolveSidebarWidths(getUiSettings()));

  /**
   * Calculate left sidebar width based on collapsed state
   * When collapsed, use 0; otherwise use user-configured width.
   * In Test mode the left slot holds the Playground: its own width, never collapsed.
   */
  const leftSidebarWidth = $derived(
    testMode
      ? dockedInColumn
        ? TEST_DOCK_WIDTH
        : 0
      : getUiSettings().sidebarCollapsed
        ? 0
        : sidebarWidths[leftTab]
  );

  /** The left column can be resized: the Test dock, or Edit mode's column while it is open. */
  const leftResizable = $derived(
    testMode ? dockedInColumn : !disableSidebar && !getUiSettings().sidebarCollapsed
  );

  /** A drag or arrow-key resize of the left column ended: remember it for the active tab. */
  function saveLeftWidth(width: number): void {
    if (testMode) return;
    updateSettings({
      ui: { sidebarWidths: { ...sidebarWidths, [leftTab]: clampSidebarWidth(width) } }
    });
  }

  /** A resize of the bottom panel ended: remember its height. */
  function saveConsoleHeight(height: number): void {
    updateSettings({ ui: { consoleHeight: Math.round(height) } });
  }

  /** Whether the sidebar is collapsed */
  const isSidebarCollapsed = $derived(getUiSettings().sidebarCollapsed);

  /** Toggle sidebar collapsed state */
  function toggleSidebar(): void {
    updateSettings({
      ui: { sidebarCollapsed: !getUiSettings().sidebarCollapsed }
    });
  }

  // File input reference for workflow import
  let fileInputRef = $state<HTMLInputElement | null>(null);

  /**
   * Handle global keyboard shortcut for console toggle.
   * Backtick (`) toggles the console open/closed unless user is typing in an input.
   */
  function handleGlobalKeydown(event: KeyboardEvent): void {
    // Dead key on international keyboards — do not intercept
    if (event.key === 'Dead') return;

    // N opens the node library in Test mode, where the sidebar is the Playground.
    const isLibraryKey = testMode && canvasEditable && (event.key === 'n' || event.key === 'N');
    // T toggles Edit | Test where Test mode is offered.
    const isModeKey = testModeAvailable && !testOnly && (event.key === 't' || event.key === 'T');
    // / focuses the node library's search in Edit mode.
    const isSearchKey = !testMode && !disableSidebar && event.key === '/';
    if (event.key !== '`' && !isLibraryKey && !isModeKey && !isSearchKey) return;
    if (
      (isLibraryKey || isModeKey || isSearchKey) &&
      (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat)
    ) {
      return;
    }

    // Don't intercept when user is typing in an input, textarea, contenteditable
    // or code editor (CodeMirror's content is contenteditable, the closest() is a backstop)
    const target = event.target as HTMLElement;
    const isInputElement =
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable ||
      !!target.closest?.('.cm-editor');

    if (isInputElement) return;
    if (isSearchKey) {
      event.preventDefault();
      if (isSidebarCollapsed) toggleSidebar();
      leftTab = 'nodes';
      void tick().then(() =>
        document.querySelector<HTMLInputElement>('input[data-fd-library-search]')?.focus()
      );
      return;
    }
    if (isModeKey) {
      event.preventDefault();
      fd.editorMode.set(testMode ? 'edit' : 'test');
      return;
    }
    if (isLibraryKey) {
      event.preventDefault();
      toggleLibrary();
      return;
    }
    if (!consoleGroupOffered) return;

    event.preventDefault();
    toggleConsole();
  }

  /** Returns false when the host kept the panel closed, so the command can say so. */
  function handleConsoleUIAction(action: UIAction): unknown {
    if (action.type === 'open_config') {
      const wf = fd.workflow.current;
      if (!wf) return;
      const node = wf.nodes.find((n) => n.id === action.nodeId);
      if (node) return openConfigSidebar(node);
    } else if (action.type === 'select_node') {
      // The panel shows the selected node, so this is a way to open it too.
      if (selectedNodeId !== action.nodeId && !mayOpenConfig(action.nodeId)) {
        closeConfigSidebar();
        return false;
      }
      selectedNodeId = action.nodeId;
    } else if (action.type === 'canvas_fit_view') {
      workflowEditorRef?.canvasFitView();
    } else if (action.type === 'canvas_zoom_in') {
      workflowEditorRef?.canvasZoomIn();
    } else if (action.type === 'canvas_zoom_out') {
      workflowEditorRef?.canvasZoomOut();
    } else if (action.type === 'canvas_zoom_to') {
      workflowEditorRef?.canvasZoomTo(action.level);
    } else if (action.type === 'canvas_pan_to') {
      workflowEditorRef?.canvasPanTo(action.position.x, action.position.y);
    } else if (action.type === 'canvas_reset_view') {
      workflowEditorRef?.canvasResetView();
    }
  }

  // Let the mount API's `runCommand` reach this handler for UI actions.
  $effect(() => provideUIActionTarget(fd, handleConsoleUIAction));

  /** Show the Assistant: its tab beside Nodes, or the console group where there is no left slot. */
  function openAssistant(): void {
    if (chatInConsoleGroup) {
      activeSurface = 'chat';
      updateSettings({ ui: { consoleOpen: true } });
      return;
    }
    leftTab = 'assistant';
    if (getUiSettings().sidebarCollapsed) updateSettings({ ui: { sidebarCollapsed: false } });
  }

  /**
   * "Ask the Assistant about this run": the Assistant is an Edit-mode helper,
   * so the editor goes back to Edit mode, opens the Assistant beside Nodes and
   * attaches the run.
   */
  function askAssistantAboutRun(runId: string): void {
    if (!chatTabOffered || !fd.attachedRun.attach(runId, { status: 'failed' })) return;
    fd.editorMode.set('edit');
    openAssistant();
  }
  /**
   * The ask-the-Assistant actions are offered when there is an Assistant to ask,
   * and not from a canvas opened for testing only: the Assistant builds.
   */
  const askAssistant = $derived(
    chatTabOffered && !frozen && !testOnly ? askAssistantAboutRun : undefined
  );

  function toggleConsole(): void {
    const currentOpen = getUiSettings().consoleOpen;
    updateSettings({ ui: { consoleOpen: !currentOpen } });

    // Focus management after DOM update
    tick().then(() => {
      if (currentOpen) {
        // Console was open, now closing — focus the canvas
        const canvas = document.querySelector<HTMLElement>('.flowdrop-editor-main');
        canvas?.focus();
      } else {
        // Console was closed, now opening — focus first focusable element inside console
        const consoleEl = document.querySelector<HTMLElement>('.command-console');
        const focusTarget = consoleEl?.querySelector<HTMLElement>('input, button, [tabindex]');
        focusTarget?.focus();
      }
    });
  }

  /** Close the console/chat group (used by the modal host's close button). */
  function closeConsole(): void {
    updateSettings({ ui: { consoleOpen: false } });
  }
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<svelte:head>
  <title>{branding?.name ?? m().navigation.appName} - {m().navigation.tagline}</title>
  <meta name="description" content="A modern drag-and-drop workflow editor for LLM applications" />
</svelte:head>

<!-- Hidden file input for workflow JSON import -->
<input
  bind:this={fileInputRef}
  type="file"
  accept=".json,application/json"
  style="display: none;"
  onchange={handleImportFileChange}
/>

<!--
  Surface content snippets — each rendered by exactly one host (a surface has a
  single placement), so the once-per-render Snippet constraint always holds.
-->

{#snippet nodeConfigFormEl(node: WorkflowNode)}
  <LockFence readOnly={modeReadOnly}>
    <ConfigForm
      {authProvider}
      {node}
      commitMode="live"
      workflowId={fd.workflow.current?.id}
      workflowNodes={fd.workflow.current?.nodes}
      workflowEdges={fd.workflow.current?.edges}
      onExternalEdit={externalEditForConfig}
      onChange={(updatedConfig, meta) => {
        // A locked or read-only editor takes no edits from its forms, and the canvas must not move.
        if (!node.id || personLocked) return;
        const updatedData = { ...node.data, config: updatedConfig };

        // Blur / end-of-session: commit the coalesced undo step + fire the
        // change event once, and refresh edges once.
        if (meta?.commit) {
          pendingConfigNodeId = node.id;
          flushNodeConfigEdit();
          return;
        }

        // Live edit (every change): update the store cheaply — no history clone,
        // no external event; both are deferred to the session flush above. Also
        // reflect the change on the canvas immediately (e.g. nodeType changes).
        // The canvas mirrors the store, so it follows only an edit the store took.
        pendingConfigNodeId = node.id;
        if (
          fd.workflow.updateNodeConfig(node.id, { data: updatedData }, { fieldKey: meta?.fieldKey })
        ) {
          workflowEditorRef?.updateNodeData(node.id, updatedData);
        }
      }}
    />
  </LockFence>
{/snippet}

<!-- Last run of a failed node: take the run to the Assistant -->
{#snippet askAboutRunAction()}
  {@const runId = fd.playground.nodeStatusScope?.pipelineId}
  {#if runId}
    <button
      type="button"
      class="ask-about-run"
      data-testid="last-run-ask-assistant"
      onclick={() => askAssistant?.(runId)}
    >
      {mergedMessages.nodeInspector.askAssistant}
    </button>
  {/if}
{/snippet}

{#snippet nodeInspectorEl(node: WorkflowNode)}
  <NodeInspector
    editorMode={effectiveEditorMode}
    tab={nodeInspectorTab}
    onTabChange={(tab) => (nodeInspectorTab = tab)}
    info={fd.playground.nodeStatusFor(node.id)}
    runShown={fd.playground.nodeStatusScope !== null}
    lastRunActions={askAssistant &&
    fd.playground.nodeStatusFor(node.id)?.status === 'failed' &&
    fd.playground.nodeStatusScope?.pipelineId
      ? askAboutRunAction
      : undefined}
  >
    {#snippet config()}
      {@render nodeConfigFormEl(node)}
    {/snippet}
  </NodeInspector>
{/snippet}

{#snippet workflowConfigFormEl()}
  <LockFence readOnly={modeReadOnly}>
    <ConfigForm
      {authProvider}
      schema={workflowConfigSchema}
      values={workflowConfigValues}
      commitMode="blur"
      onChange={(config) => {
        if (personLocked) return;
        // Sync workflow settings changes immediately on field blur
        const wf = fd.workflow.current;
        if (wf) {
          const currentFormat = wf.metadata?.format || DEFAULT_WORKFLOW_FORMAT;
          // Fall back to the CURRENT format, not the default: when the field is
          // hidden (host supports one format) config.format is absent, and
          // applying name/description must not silently rewrite the format.
          const newFormat = (config.format as string) || currentFormat;

          // Warn about incompatible nodes when format changes
          if (newFormat !== currentFormat) {
            const incompatibleNodes = wf.nodes?.filter((node) => {
              const formats = node.data?.metadata?.formats;
              return formats && formats.length > 0 && !formats.includes(newFormat);
            });
            if (incompatibleNodes && incompatibleNodes.length > 0) {
              logger.warn(
                `Format changed to '${newFormat}'. ${incompatibleNodes.length} node(s) are not compatible with this format and may not export correctly:`,
                incompatibleNodes.map((n) => n.data?.label || n.type)
              );
            }
          }

          // Extract built-in fields; everything else belongs in workflow.config
          const { name, description, customConfig } = splitWorkflowSettings(config);
          fd.workflow.batchUpdate({
            name,
            description,
            metadata: {
              ...wf.metadata,
              format: newFormat
            },
            ...(workflowSettingsSchema && { config: customConfig })
          });
        }
      }}
    />
  </LockFence>
{/snippet}

<!--
  The canonical Workflow.interface editor (Phase 3 of
  `.claude/plans/workflow-interface.md`). Edits route through
  `fd.workflow.batchUpdate`, so history covers them like any other workflow
  mutation.
-->
{#snippet workflowInterfaceEl()}
  <LockFence readOnly={modeReadOnly}>
    {#if fd.workflow.current}
      <WorkflowInterfaceEditor
        workflow={fd.workflow.current}
        dataTypes={fd.portCompatibility.getEnabledDataTypes()}
        checker={fd.portCompatibility}
        onChange={(next, edit) => {
          if (personLocked) return;
          fd.workflow.editInterface(next, edit);
        }}
        onOpenPlaygroundSettings={fd.workflow.current.playground !== undefined
          ? () => (workflowSettingsTab = 'playground')
          : undefined}
      />
    {/if}
  </LockFence>
{/snippet}

<!--
  The workflow's Playground settings (its chat binding). Only for a backend
  that sends them (`workflow.playground`, FlowDrop 2.7.0 on): an older one
  would drop the key on save. Edits go through the workflow store, so they
  mark the workflow dirty and are saved with it.
-->
{#snippet workflowPlaygroundEl()}
  <LockFence readOnly={modeReadOnly}>
    {#if fd.workflow.current}
      <WorkflowPlaygroundSettings
        workflow={fd.workflow.current}
        onChange={(next) => {
          if (personLocked) return;
          fd.workflow.batchUpdate({ playground: next });
        }}
        onMoveTurns={(chat) => {
          const current = fd.workflow.current;
          if (!current || personLocked) return;
          fd.workflow.batchUpdate({
            playground: withPlaygroundChat(current.playground, chat),
            interface: withoutInterfaceTurns(current.interface)
          });
        }}
      />
    {/if}
  </LockFence>
{/snippet}

<!--
  The workflow-settings surface: General | Interface | Playground as tabs in
  the panel header. A tab, not a field in the settings form — see Phase 3's
  rationale (`ConfigForm` cannot express a bindings list).
-->
{#snippet workflowSettingsTabs(onClose?: () => void)}
  <WorkflowSettingsPanel
    tab={activeWorkflowSettingsTab}
    onTabChange={(t) => (workflowSettingsTab = t)}
    workflowId={fd.workflow.current?.id}
    nodeCount={words.stepsIn(fd.workflow.current?.nodes ?? [])}
    connectionCount={fd.workflow.current?.edges?.length ?? 0}
    {onClose}
    general={workflowConfigFormEl}
    interfaceBody={fd.workflowInterface ? workflowInterfaceEl : undefined}
    playground={fd.workflow.current?.playground !== undefined ? workflowPlaygroundEl : undefined}
  />
{/snippet}

<!--
  Chromeless config body for tabbed/overlay hosts. `showHeader` draws a slim
  title + close bar when the host doesn't provide one (bottom / shared sidebar);
  the modal host supplies its own header, so it passes `false`.
-->
{#snippet configBody(showHeader: boolean)}
  {#if activeConfig}
    <div class="config-surface">
      {#if showHeader && activeConfig.kind === 'node'}
        <div class="config-surface__header">
          <h2 class="config-surface__title">{activeConfig.title}</h2>
          {#if configClosable}
            <button
              class="config-surface__close"
              onclick={closeActiveConfig}
              aria-label={mergedMessages.layout.closeConfigPanel}
            >
              ×
            </button>
          {/if}
        </div>
      {/if}
      {#if activeConfig.id && activeConfig.kind === 'node'}
        <div class="config-surface__details">
          <ReadOnlyDetails
            id={activeConfig.id}
            description={activeConfig.description}
            details={activeConfig.details}
            marker={activeConfig.marker}
          />
        </div>
      {/if}
      <div
        class="config-surface__content"
        class:config-surface__content--bare={activeConfig.kind === 'workflow'}
      >
        {#if activeConfig.kind === 'node'}
          <div class="config-surface__section">
            {#if activeConfig.configTitle}
              <h3 class="config-surface__section-title">{activeConfig.configTitle}</h3>
            {/if}
            {@render nodeInspectorEl(activeConfig.node)}
          </div>
        {:else}
          {@render workflowSettingsTabs(
            showHeader && configClosable ? closeActiveConfig : undefined
          )}
        {/if}
      </div>
    </div>
  {/if}
{/snippet}

{#snippet configTabContent()}
  {@render configBody(true)}
{/snippet}

{#snippet configBareContent()}
  {@render configBody(false)}
{/snippet}

{#snippet consoleSurfaceBody()}
  <CommandConsole
    nodeTypes={nodes}
    onUIAction={handleConsoleUIAction}
    id={consolePanelId}
    editorHost={consoleEditorHost}
  />
{/snippet}

<!-- The Console's toggle: a slim strip on the canvas's bottom edge; the panel's header once open -->
{#snippet consoleStrip()}
  <ConsoleStrip
    open={consoleActive}
    controls={consolePanelId}
    label={consoleTabOffered ? undefined : mergedMessages.navigation.bottomPanel.chat}
    onToggle={toggleConsole}
  />
{/snippet}

{#snippet nodesTabContent()}
  {#if !testMode}
    <NodeSidebar
      {nodes}
      loading={nodeTypesLoading}
      activeFormat={fd.workflow.format}
      categoriesDefaultOpen={themeConfig?.sidebar?.categoriesDefaultOpen ?? false}
      listStyle={themeConfig?.display?.sidebarList}
      onadd={(n) => workflowEditorRef?.addNodeFromPalette(n)}
    />
  {/if}
{/snippet}

{#snippet chatSurfaceBody()}
  <AIChatPanel
    nodeTypes={nodes}
    workflowId={fd.workflow.current?.id}
    onUIAction={handleConsoleUIAction}
    {endpointConfig}
  />
{/snippet}

<!--
  Console + chat tabs, shared by whichever host the console group is routed to.
-->
{#snippet consoleChatTabs()}
  {@const tabs = consoleGroupTabs(consoleSurfaceBody, chatSurfaceBody)}
  <TabbedSurface {tabs} activeId={activeSurface} onSelect={selectSurface} />
{/snippet}

<!--
  Rich config panel for the common case: config is the sole occupant of the
  right sidebar. Keeps ConfigPanel's full chrome (swap, ad-hoc pop-out, details)
  so the default experience is unchanged.
-->
{#snippet configPanelSidebar()}
  {#if activeConfig?.kind === 'workflow'}
    {@render workflowSettingsTabs(configClosable ? closeActiveConfig : undefined)}
  {:else if activeConfig}
    <ConfigPanel
      title={activeConfig.title}
      id={activeConfig.id}
      description={activeConfig.description}
      details={activeConfig.details}
      marker={activeConfig.marker}
      configTitle={activeConfig.configTitle}
      onClose={configClosable ? closeActiveConfig : undefined}
      onSwap={activeConfig.kind === 'node' && canvasEditable && !testMode && features.enableNodeSwap
        ? startSwap
        : undefined}
    >
      {@render nodeInspectorEl(activeConfig.node)}
    </ConfigPanel>
  {/if}
{/snippet}

<!-- Test mode's Playground, in the left slot or, on a narrow screen, a drawer -->
{#snippet dockedPlayground()}
  {#if fd.workflow.current}
    <DockedPlayground
      workflow={fd.workflow.current}
      config={playground}
      onSave={saveWorkflow}
      onOpenSettings={fd.workflow.current.playground !== undefined
        ? openPlaygroundSettings
        : undefined}
    />
  {/if}
{/snippet}

<!-- MainLayout wrapper for workflow editor -->
<div class="flowdrop-root" data-fd-scope={scopeId} use:themeScope={{ mirror: true }} use:pageFont>
  <a
    class="flowdrop-skip-link"
    href={`#${canvasRegionId}`}
    onclick={(e) => {
      e.preventDefault();
      document.getElementById(canvasRegionId)?.focus();
    }}>{mergedMessages.layout.skipToCanvas}</a
  >
  <MainLayout
    {height}
    {width}
    showHeader={showNavbar}
    showLeftSidebar={testMode ? dockedInColumn : !disableSidebar}
    showRightSidebar={showRightPanel}
    showBottomPanel={anyHere('below')}
    bottomPanelHeight={getUiSettings().consoleHeight}
    showFooter={false}
    headerHeight={48}
    {leftSidebarWidth}
    rightSidebarWidth={400}
    leftSidebarMinWidth={testMode ? 300 : getUiSettings().sidebarCollapsed ? 0 : SIDEBAR_MIN_WIDTH}
    leftSidebarMaxWidth={testMode ? 560 : getUiSettings().sidebarCollapsed ? 0 : SIDEBAR_MAX_WIDTH}
    leftSidebarMaxRatio={testMode ? undefined : SIDEBAR_MAX_RATIO}
    onLeftSidebarResize={saveLeftWidth}
    onBottomPanelResize={saveConsoleHeight}
    bottomStrip={consoleStripShown ? consoleStrip : undefined}
    bottomStripIsHeader={consoleHere('below')}
    rightSidebarMinWidth={320}
    rightSidebarMaxWidth={550}
    enableLeftSplitPane={leftResizable}
    enableRightSplitPane={true}
    class="flowdrop-app-layout"
  >
    <!-- Header: Navbar -->
    {#snippet header()}
      {#snippet doctorStatus()}
        <DoctorMenu canApply={canvasEditable} />
      {/snippet}
      <Navbar
        title={breadcrumbTitle}
        titleLevel={navbarTitleLevel}
        primaryActions={navbarActions.length > 0 ? navbarActions : defaultPrimaryActions}
        ownActions={navbarActions.length === 0}
        {showStatus}
        {showSettings}
        {branding}
        end={navbarEnd}
        saveShortcut
        onDisabledSave={() => {
          // `mode` forbids it, locked or not. In Edit mode Save is disabled by the
          // lock alone: saving says so ("nothing was saved").
          if (modeReadOnly) refuseSave();
          else if (fd.workflow.locked) void saveWorkflow();
        }}
        onRefusedSave={modeReadOnly ? refuseSave : undefined}
        dirty={showUnsaved}
        onWorkflowSettings={toggleWorkflowSettings}
        status={doctorStatus}
        workflowSettingsOpen={isWorkflowSettingsOpen}
        {settingsCategories}
        {showSettingsSyncButton}
        {showSettingsResetButton}
      />
    {/snippet}

    <!-- Left Sidebar: Node Components; in Test mode, the Playground -->
    {#snippet leftSidebar()}
      {#if testMode}
        {@render dockedPlayground()}
      {/if}
      {#if chatInLeftSlot || !testMode}
        <!-- Kept mounted (hidden) in Test mode, so the conversation survives the trip -->
        <div
          class="left-slot"
          data-testid="left-slot"
          style:display={testMode || isSidebarCollapsed ? 'none' : null}
        >
          <TabbedSurface
            tabs={[
              {
                id: 'nodes',
                label: mergedMessages.layout.nodesTab,
                content: nodesTabContent
              },
              ...(chatInLeftSlot
                ? [
                    {
                      id: 'assistant',
                      label: mergedMessages.navigation.bottomPanel.chat,
                      content: chatSurfaceBody
                    }
                  ]
                : [])
            ]}
            activeId={leftTab}
            onSelect={(id) => (leftTab = id === 'assistant' ? 'assistant' : 'nodes')}
            ariaLabel={mergedMessages.layout.componentsSidebar}
          >
            {#snippet headerActions()}
              {#if !disableSidebar}
                <IconButton
                  size="md"
                  ariaLabel={mergedMessages.layout.collapseSidebar}
                  title={mergedMessages.layout.collapseSidebar}
                  onclick={toggleSidebar}
                >
                  <MenuOpenIcon />
                </IconButton>
              {/if}
            {/snippet}
          </TabbedSurface>
        </div>
      {/if}
    {/snippet}

    <!--
      Right Sidebar. Node-swap sub-flow takes over when active. Otherwise the
      rail hosts whichever surfaces are placed `sidebar`: a lone config surface
      keeps the rich ConfigPanel; anything shared coexists as tabs.
    -->
    {#snippet rightSidebar()}
      {#if swapMode === 'mapping' && swapInteractiveState && selectedNodeForConfig}
        <SwapMappingEditor
          interactiveState={swapInteractiveState}
          error={swapError}
          onConfirm={executeNodeSwap}
          onCancel={cancelSwap}
          onBack={() => {
            swapMode = 'picking';
            swapInteractiveState = null;
          }}
        />
      {:else if swapMode === 'picking' && selectedNodeForConfig}
        <NodeSwapPicker
          currentNode={selectedNodeForConfig}
          availableNodes={nodes}
          activeFormat={fd.workflow.format}
          onSelect={handleSwapSelect}
          onCancel={cancelSwap}
        />
      {:else if configHere('sidebar') && !consoleHere('sidebar')}
        {@render configPanelSidebar()}
      {:else if configHere('sidebar') || consoleHere('sidebar')}
        {@const tabs = [
          ...(configHere('sidebar')
            ? [
                {
                  id: 'config',
                  label: activeConfig?.title ?? 'Configuration',
                  content: configTabContent
                }
              ]
            : []),
          ...(consoleHere('sidebar') ? consoleGroupTabs(consoleSurfaceBody, chatSurfaceBody) : [])
        ] as SurfaceTab[]}
        <TabbedSurface {tabs} activeId={activeSurface} onSelect={selectSurface} />
      {/if}
    {/snippet}

    <!--
      Bottom Panel. Hosts whichever surfaces are placed `below` — config,
      console, chat — as a single tab strip (hidden when only one is present).
    -->
    {#snippet bottomPanel()}
      {@const tabs = [
        ...(configHere('below')
          ? [
              {
                id: 'config',
                label: activeConfig?.title ?? 'Configuration',
                content: configTabContent
              }
            ]
          : []),
        ...(consoleHere('below') ? consoleGroupTabs(consoleSurfaceBody, chatSurfaceBody) : [])
      ] as SurfaceTab[]}
      <TabbedSurface {tabs} activeId={activeSurface} onSelect={selectSurface} />
    {/snippet}

    <!-- Main Content: Workflow Editor with Error Status -->
    {#if error}
      <EditorStatusBar
        {error}
        onRetry={retryLoad}
        onSetApiUrl={() => {
          const defaultUrl = '/api/flowdrop';
          const newUrl = prompt('Enter Backend API URL:', defaultUrl);
          if (newUrl) {
            configureApi(createEndpointConfig(newUrl));
            fetchNodeTypes();
          }
        }}
        onTestApi={testApiConnection}
        onDismiss={() => (error = null)}
      />
    {/if}

    <!-- Main Editor Area -->
    <!-- interactive workflow canvas region with keyboard support -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="flowdrop-editor-main"
      bind:this={editorMainEl}
      bind:clientWidth={regionWidth}
      class:pipeline-view={!!pipelineId}
      style="--fd-canvas-left-offset: {testMode || !disableSidebar
        ? leftSidebarWidth + 'px'
        : '0px'}; --fd-canvas-toolbar-inset: {testMode && narrow && drawerOpen
        ? 'var(--fd-test-drawer-width)'
        : !testMode && !disableSidebar && isSidebarCollapsed
          ? 'calc(var(--fd-canvas-control) + var(--fd-space-xs))'
          : '0px'}"
      onclick={handleCanvasClick}
      onkeydown={(e) => {
        if (e.key !== 'Escape') return;
        // The topmost transient surface first (the node library), then the selection.
        if (libraryOpen) libraryOpen = false;
        else if (configPlacement === 'sheet') {
          // The inspector sheet is inside this region: Esc in one of its fields is the field's.
          const target = e.target as HTMLElement;
          if (
            target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable
          )
            return;
          closeActiveConfig();
        } else closeConfigSidebar();
      }}
      id={canvasRegionId}
      tabindex="-1"
      role="region"
      aria-label={mergedMessages.layout.workflowCanvas}
    >
      <!--
        Floating sidebar toggle — always visible on the canvas top-left. In
        Test mode the sidebar is the Playground: a column that needs no
        toggle, or on a narrow screen a drawer that this button opens.
      -->
      {#if testMode ? narrow : !disableSidebar && isSidebarCollapsed}
        <CanvasIconButton
          class="flowdrop-sidebar-fab {testMode ? '' : 'flowdrop-sidebar-fab--edit'} {testMode &&
          drawerOpen
            ? 'flowdrop-sidebar-fab--beside-drawer'
            : ''}"
          label={testMode
            ? drawerOpen
              ? mergedMessages.layout.hidePlayground
              : mergedMessages.layout.showPlayground
            : isSidebarCollapsed
              ? mergedMessages.layout.expandSidebar
              : mergedMessages.layout.collapseSidebar}
          active={testMode ? drawerOpen : !isSidebarCollapsed}
          onclick={testMode ? () => (drawerOpen = !drawerOpen) : toggleSidebar}
        >
          {#snippet icon()}
            {#if testMode ? !drawerOpen : isSidebarCollapsed}
              <MenuIcon />
            {:else}
              <MenuOpenIcon />
            {/if}
          {/snippet}
        </CanvasIconButton>
      {/if}

      <!-- Test mode, narrow screen: the Playground as a drawer over the canvas -->
      {#if testMode && narrow}
        <div class="test-drawer" data-testid="test-drawer" hidden={!drawerOpen}>
          {@render dockedPlayground()}
        </div>
      {/if}

      <!--
        The open node (Test mode) or the workflow tabs (both modes) as a sheet over the
        canvas's right edge. The workflow sheet is wider and resizable from its left edge.
      -->
      {#if configPlacement === 'sheet' && activeConfig}
        <aside
          class="inspector-sheet"
          class:inspector-sheet--workflow={activeConfig.kind === 'workflow'}
          data-testid="inspector-sheet"
          data-kind={activeConfig.kind}
          aria-label={activeConfig.title}
          style={activeConfig.kind === 'workflow'
            ? `width: min(${workflowSheetWidth}px, 100%)`
            : undefined}
        >
          {#if activeConfig.kind === 'workflow'}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <div
              class="inspector-sheet__resizer"
              class:inspector-sheet__resizer--active={liveSheetWidth !== null}
              data-testid="inspector-sheet-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label={mergedMessages.layout.resizeWorkflowSheet}
              aria-valuenow={workflowSheetWidth}
              aria-valuemin={SHEET_MIN_WIDTH}
              aria-valuemax={workflowSheetMax}
              tabindex="0"
              onpointerdown={onSheetResizeDown}
              onpointermove={onSheetResizeMove}
              onpointerup={onSheetResizeUp}
              onpointercancel={onSheetResizeUp}
              onkeydown={onSheetResizeKey}
            ></div>
          {/if}
          {@render configPanelSidebar()}
        </aside>
      {/if}

      <!-- Test mode: the node library as a popover (N) -->
      {#if testMode && libraryOpen}
        <div
          class="node-library-popover"
          class:node-library-popover--beside-drawer={narrow && drawerOpen}
          data-testid="node-library-popover"
          role="dialog"
          aria-label={mergedMessages.layout.nodeLibrary}
          bind:this={libraryEl}
        >
          <NodeSidebar
            popover={true}
            {nodes}
            loading={nodeTypesLoading}
            activeFormat={fd.workflow.format}
            categoriesDefaultOpen={themeConfig?.sidebar?.categoriesDefaultOpen ?? false}
            listStyle={themeConfig?.display?.sidebarList}
            onadd={(n) => workflowEditorRef?.addNodeFromPalette(n)}
          />
        </div>
      {/if}

      <WorkflowEditor
        bind:this={workflowEditorRef}
        endpointConfig={endpointConfig ?? undefined}
        {authProvider}
        openConfigSidebar={testMode ? showNodeSheet : openConfigSidebar}
        onSwapNode={canvasEditable && !testMode && features.enableNodeSwap
          ? swapFromCanvas
          : undefined}
        onNodeClick={testMode ? showNodeSheet : undefined}
        {mode}
        {pipelineId}
        {refreshTrigger}
        builtinEditors={features.builtinEditors}
        {showToolbox}
        {contextMenu}
        gridVariant={themeConfig?.canvas?.grid ?? 'dots'}
        editorMode={effectiveEditorMode}
        {testWhenLocked}
        onEditorModeChange={testModeAvailable ? (next) => fd.editorMode.set(next) : undefined}
        editDisabledReason={fd.editorMode.editBlocker ?? undefined}
        onOpenTest={testModeAvailable ? () => fd.editorMode.set('test') : undefined}
        onRun={runOffered ? () => void startRun() : undefined}
        runBusy={runStarting}
        onAskAssistant={askAssistant}
        showRuns={testMode && features.runsList}
        adminLinks={features.adminLinks}
        {fitInset}
      />
    </div>
  </MainLayout>

  {#if runOffered}
    <RunInputsDialog
      open={runDialogOpen}
      workflowName={fd.workflow.current?.name ?? ''}
      entries={runInputEntries}
      values={runDialogValues}
      onChange={(values) => {
        runDialogValues = values;
        const id = fd.workflow.current?.id;
        if (id) runInputValues.set(id, values);
      }}
      onRun={() => void submitRunInputs()}
      runBusy={runStarting}
      error={runDialogError}
      onClose={() => (runDialogOpen = false)}
    />
  {/if}

  {#if fd.saveConflict.comparison}
    <WorkflowCompareDialog
      comparison={fd.saveConflict.comparison}
      onKeepMine={() => void fd.saveConflict.keepMine()}
      onLoadTheirs={() => fd.saveConflict.acceptTheirs()}
      onClose={() => fd.saveConflict.closeComparison()}
    />
  {/if}
</div>

<!--
  Modal host — floats surfaces routed to `modal` above the canvas. Portalled to
  <body> by SurfaceOverlay. When both config and console are modal they coexist
  as tabs inside one overlay.
-->
{#if configHere('modal') && consoleHere('modal')}
  <SurfaceOverlay
    title={activeConfig?.title ?? mergedMessages.navigation.workflowSettingsPanelTitle}
    closeLabel={mergedMessages.layout.closeConfigPanel}
    onClose={() => {
      closeActiveConfig();
      closeConsole();
    }}
  >
    {@const tabs = [
      { id: 'config', label: activeConfig?.title ?? 'Configuration', content: configBareContent },
      ...consoleGroupTabs(consoleSurfaceBody, chatSurfaceBody)
    ] as SurfaceTab[]}
    <TabbedSurface {tabs} activeId={activeSurface} onSelect={selectSurface} />
  </SurfaceOverlay>
{:else if configHere('modal')}
  <SurfaceOverlay
    title={activeConfig?.title ?? 'Configuration'}
    closeLabel={mergedMessages.layout.closeConfigPanel}
    onClose={closeActiveConfig}
  >
    {@render configBareContent()}
  </SurfaceOverlay>
{:else if consoleHere('modal')}
  <SurfaceOverlay
    title={(activeSurface === 'chat' && chatInConsoleGroup) || !consoleTabOffered
      ? mergedMessages.navigation.bottomPanel.chat
      : mergedMessages.navigation.bottomPanel.console}
    closeLabel={mergedMessages.layout.closeConfigPanel}
    onClose={closeConsole}
  >
    {@render consoleChatTabs()}
  </SurfaceOverlay>
{/if}

<style>
  /* Hidden until focused, then the first thing on screen. */
  .flowdrop-skip-link {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .flowdrop-skip-link:focus {
    position: fixed;
    top: var(--fd-space-xs);
    left: var(--fd-space-xs);
    z-index: 1000;
    width: auto;
    height: auto;
    overflow: visible;
    clip-path: none;
    padding: var(--fd-space-xs) var(--fd-space-md);
    background: var(--fd-background);
    color: var(--fd-foreground);
    border-radius: var(--fd-radius-md);
    box-shadow: var(--fd-shadow-lg);
    font-size: var(--fd-text-sm);
  }

  .flowdrop-root {
    display: contents;
  }

  /* Edit mode's left slot: the Nodes | Assistant tab strip fills it. */
  .left-slot {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: 100%;
    min-width: 0;
  }

  .left-slot :global(.tabbed-surface__panel) {
    min-width: 0;
  }

  .ask-about-run {
    align-self: flex-start;
    padding: var(--fd-space-xs) var(--fd-space-md);
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-radius-md, 0.5rem);
    background: var(--fd-background);
    color: var(--fd-primary);
    font: inherit;
    font-weight: 500;
    cursor: pointer;
  }

  .ask-about-run:hover {
    background: var(--fd-muted);
  }

  /* Floating sidebar toggle button — placement only; visuals live in CanvasIconButton */
  :global(.flowdrop-sidebar-fab) {
    /* Below the canvas toolbar, which holds the top-left corner (Test mode, narrow). */
    top: calc(2 * var(--fd-canvas-inset) + var(--fd-canvas-control));
    left: var(--fd-canvas-inset);
    z-index: 50;
  }

  /* Test mode on a narrow screen: the Playground over the canvas's left edge. */
  .test-drawer {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 55;
    width: var(--fd-test-drawer-width);
    background: var(--fd-background);
    border-right: 1px solid var(--fd-border);
    box-shadow: var(--fd-shadow-lg, 0 8px 24px rgba(0, 0, 0, 0.18));
  }

  /* Edit mode, sidebar collapsed: the expand control takes the toolbar row's start;
     the toolbar is inset by control + gap (App sets --fd-canvas-toolbar-inset). */
  :global(.flowdrop-sidebar-fab--edit) {
    top: var(--fd-canvas-inset);
  }

  :global(.flowdrop-sidebar-fab--beside-drawer) {
    left: calc(var(--fd-test-drawer-width) + var(--fd-canvas-inset)) !important;
  }

  /* Test mode's inspector: a sheet over the canvas's right edge; the canvas does not reflow. */
  .inspector-sheet {
    position: absolute;
    top: var(--fd-sheet-inset);
    right: var(--fd-sheet-inset);
    bottom: var(--fd-sheet-inset);
    z-index: 56;
    width: min(360px, 100%);
    overflow: hidden;
    background: var(--fd-panel-bg, var(--fd-background));
    border-style: solid;
    border-width: var(--fd-sheet-border-width);
    border-color: var(--fd-sheet-border);
    border-radius: var(--fd-sheet-radius);
    box-shadow: var(--fd-shadow-lg);
  }

  /* The workflow sheet's left edge: an 8px hit area inside the sheet, a ring line on hover/focus/drag. */
  .inspector-sheet__resizer {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 1;
    width: var(--fd-space-sm);
    cursor: col-resize;
    touch-action: none;
    outline: none;
  }
  .inspector-sheet__resizer::after {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: 2px;
    background: var(--fd-ring);
    opacity: 0;
    transition: opacity var(--fd-transition-fast);
  }
  .inspector-sheet__resizer:hover::after,
  .inspector-sheet__resizer:focus-visible::after,
  .inspector-sheet__resizer--active::after {
    opacity: 1;
  }

  /* Test mode's node library, over the canvas's top-left corner, below the canvas toolbar. */
  .node-library-popover {
    position: absolute;
    top: 56px;
    left: 12px;
    z-index: 60;
    width: 280px;
    max-height: calc(100% - 68px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--fd-panel-bg, var(--fd-background));
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-radius-lg, 8px);
    box-shadow: var(--fd-shadow-lg, 0 8px 24px rgba(0, 0, 0, 0.18));
  }

  .node-library-popover--beside-drawer {
    left: calc(var(--fd-test-drawer-width) + 60px);
  }

  /* Main editor area */
  .flowdrop-editor-main {
    /* Test mode's drawer width. */
    --fd-test-drawer-width: min(380px, 92%);
    flex: 1;
    position: relative;
    min-width: 0;
    height: 100%;
    overflow: hidden;
    background: var(--fd-layout-background);
  }

  /*
    Chromeless config surface (bottom / modal / shared-sidebar hosts). Mirrors
    ConfigPanel's inner layout; the host owns any outer chrome.
  */
  .config-surface {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background-color: var(--fd-panel-bg);
    backdrop-filter: var(--fd-panel-backdrop-filter);
  }

  .config-surface__header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.875rem 1rem;
    border-bottom: 1px solid var(--fd-border);
    background-color: var(--fd-card);
    flex-shrink: 0;
  }

  .config-surface__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--fd-foreground);
  }

  .config-surface__close {
    background: none;
    border: none;
    font-size: 1.25rem;
    line-height: 1;
    cursor: pointer;
    color: var(--fd-muted-foreground);
    padding: 0.25rem;
    border-radius: var(--fd-radius-sm);
    transition:
      color var(--fd-transition-fast),
      background-color var(--fd-transition-fast);
  }

  .config-surface__close:hover {
    color: var(--fd-foreground);
    background-color: var(--fd-subtle);
  }

  .config-surface__details {
    padding: 0.75rem 1rem 0;
    flex-shrink: 0;
  }

  .config-surface__content {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 1rem;
  }

  .config-surface__section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .config-surface__section-title {
    margin: 0;
    font-size: var(--fd-text-xs);
    font-weight: 600;
    color: var(--fd-muted-foreground);
  }

  /* The workflow settings panel owns its own scroll and padding. */
  .config-surface__content--bare {
    padding: 0;
    overflow: hidden;
  }
</style>
