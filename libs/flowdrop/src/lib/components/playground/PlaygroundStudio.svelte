<!--
  @component
  **Legacy.** The standalone Playground page: the chat (`Playground`) beside a resizable `PipelinePanel`. Deprecated in favour of the editor's Test mode and removed in 3.0. It warns once per page when mounted.
  The user sees the conversation on one side and the run's pipeline on the other. The panel width and open state are remembered.

  **Use it for** existing standalone Playground pages and `PlaygroundApp`.
  **Not for** new work; use the editor's Test mode (`DockedPlayground`) instead.
-->

<script lang="ts">
  import { warnStandalonePlaygroundDeprecated } from '../../utils/deprecation.js';
  import { onMount, untrack } from 'svelte';
  import Icon from '../../icons/Icon.svelte';
  import Playground from './Playground.svelte';
  import PipelinePanel from './PipelinePanel.svelte';
  import { provideInstance } from '../../stores/getInstance.svelte.js';
  import type { FlowDropInstance } from '../../stores/instanceContainer.svelte.js';
  import { logger } from '../../utils/logger.js';
  import type { Workflow, PipelineViewDef } from '../../types/index.js';
  import type { EndpointConfig } from '../../config/endpoints.js';
  import type { AuthProvider } from '../../types/auth.js';
  import type { PlaygroundConfig, PlaygroundMode } from '../../types/playground.js';

  warnStandalonePlaygroundDeprecated();

  interface Props {
    /** Target workflow ID */
    workflowId: string;
    /** Pre-loaded workflow — skips internal fetch when provided */
    workflow?: Workflow;
    /** API endpoint configuration */
    endpointConfig?: EndpointConfig;
    /** Auth provider applied to this instance's API requests. */
    authProvider?: AuthProvider;
    /** Display mode (default: standalone) */
    mode?: PlaygroundMode;
    /** Session ID to activate on mount. Changing this prop remounts the Playground. */
    initialSessionId?: string;
    /** Playground configuration options */
    config?: PlaygroundConfig;
    /** Whether the pipeline panel starts open. When omitted the stored preference is used. */
    initialPipelineOpen?: boolean;
    /** Minimum chat panel width in px (default: 760) */
    minChatWidth?: number;
    /** Initial pipeline panel width in px (default: 500) */
    initialPipelineWidth?: number;
    /** Called when session navigation is requested — use for URL-based routing */
    onSessionNavigate?: (sessionId: string) => void;
    /** Called when the playground is closed (embedded / modal mode) */
    onClose?: () => void;
    /** Additional pipeline views injected by the consumer */
    extraPipelineViews?: PipelineViewDef[];
    /** Explicit FlowDrop instance; defaults to context or the page-default instance. */
    instance?: FlowDropInstance;
  }

  let {
    workflowId,
    workflow: workflowProp,
    endpointConfig,
    authProvider,
    mode = 'standalone',
    initialSessionId,
    config = {},
    initialPipelineOpen,
    minChatWidth = 760,
    initialPipelineWidth = 500,
    onSessionNavigate,
    onClose,
    extraPipelineViews = [],
    instance
  }: Props = $props();

  // Resolve/provide once at init; the instance prop is a fixed mount-time choice.
  // svelte-ignore state_referenced_locally
  const fd = provideInstance(instance);

  // Pre-bound toggle for detached callback props (onclick / onTogglePanel).
  const togglePipeline = () => fd.pipelinePanel.toggle();

  // seed mutable state from the prop's initial value; workflow may load asynchronously below
  // svelte-ignore state_referenced_locally
  let resolvedWorkflow = $state<Workflow | null>(workflowProp ?? null);
  // initial loading flag derived from whether a workflow was provided up front
  // svelte-ignore state_referenced_locally
  let workflowLoading = $state(workflowProp === undefined);
  let workflowError = $state<string | null>(null);

  let splitEl = $state<HTMLElement | null>(null);
  // seed mutable width from the initial prop; it changes as the user drags the resizer
  // svelte-ignore state_referenced_locally
  let pipelineWidth = $state(initialPipelineWidth);
  let isResizing = $state(false);
  let containerWidth = $state(0);
  let dragContainerLeft = 0;

  $effect(() => {
    if (!splitEl) return;
    const observer = new ResizeObserver(([entry]) => {
      containerWidth = entry.contentRect.width;
    });
    observer.observe(splitEl);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (containerWidth > 0) {
      pipelineWidth = clampPipelineWidth(untrack(() => pipelineWidth));
    }
  });

  onMount(() => {
    fd.pipelinePanel.init();
    if (initialPipelineOpen !== undefined) {
      fd.pipelinePanel.setOpen(initialPipelineOpen);
    }
    if (endpointConfig) {
      fd.api.configure(endpointConfig, authProvider);
    }
    if (!workflowProp) {
      void loadWorkflow();
    }
  });

  async function loadWorkflow(): Promise<void> {
    if (!endpointConfig) {
      workflowError =
        'Provide a workflow prop or an endpointConfig so the workflow can be fetched.';
      workflowLoading = false;
      return;
    }

    try {
      workflowLoading = true;
      workflowError = null;
      resolvedWorkflow = await fd.api.client.loadWorkflow(workflowId);
    } catch (err) {
      workflowError = err instanceof Error ? err.message : 'Failed to load workflow';
      logger.error('[PlaygroundStudio] Workflow load failed:', err);
    } finally {
      workflowLoading = false;
    }
  }

  function clampPipelineWidth(w: number): number {
    if (!containerWidth) return Math.max(w, 0);
    return Math.min(Math.max(w, containerWidth - minChatWidth), containerWidth * 0.75);
  }

  function handleResizerPointerDown(e: PointerEvent) {
    if (splitEl) dragContainerLeft = splitEl.getBoundingClientRect().left;
    isResizing = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function handleResizerPointerMove(e: PointerEvent) {
    if (!isResizing) return;
    pipelineWidth = clampPipelineWidth(e.clientX - dragContainerLeft);
  }

  function handleResizerPointerUp() {
    isResizing = false;
  }

  function handleResizerKeyDown(e: KeyboardEvent) {
    const step = e.shiftKey ? 50 : 20;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      pipelineWidth = clampPipelineWidth(pipelineWidth - step);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      pipelineWidth = clampPipelineWidth(pipelineWidth + step);
    }
  }
</script>

<div
  class="flowdrop-scope playground-studio"
  class:playground-studio--resizing={isResizing}
  style="--playground-studio-min-chat-width: {minChatWidth}px"
>
  <div class="playground-studio__panes" bind:this={splitEl}>
    {#if fd.pipelinePanel.isOpen && resolvedWorkflow && endpointConfig}
      {@const activeId = fd.playground.activeExecutionId}
      {@const executions = fd.playground.selectableExecutions}

      <div class="playground-studio__pipeline" style="width: {pipelineWidth}px;">
        <button
          type="button"
          class="playground-studio__back-to-chat"
          aria-label="Back to chat"
          onclick={togglePipeline}
        >
          <Icon icon="mdi:arrow-left" aria-hidden="true" />
          <span>Back to chat</span>
        </button>
        <PipelinePanel
          pipelineId={activeId}
          workflow={resolvedWorkflow}
          {endpointConfig}
          {authProvider}
          isPinned={fd.playground.pinnedExecutionId !== null}
          {executions}
          latestExecutionId={fd.playground.latestExecutionId}
          onSelectExecution={(id) => fd.playground.pinExecution(id)}
          refreshTrigger={fd.playground.pipelineRefreshTrigger}
          extraViews={extraPipelineViews}
        />
      </div>

      <!-- Focusable ARIA splitter: keyboard/pointer handlers drive the resize 
  @deprecated The standalone Playground is deprecated in favour of the editor's
  Test mode and removed in 3.0. It warns once per page when mounted.
-->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="playground-studio__resizer"
        class:playground-studio__resizer--active={isResizing}
        role="separator"
        aria-orientation="vertical"
        aria-valuenow={Math.round(pipelineWidth)}
        aria-valuemin={0}
        aria-valuemax={Math.round(containerWidth * 0.75)}
        aria-label="Resize pipeline panel"
        tabindex="0"
        onpointerdown={handleResizerPointerDown}
        onpointermove={handleResizerPointerMove}
        onpointerup={handleResizerPointerUp}
        onpointercancel={handleResizerPointerUp}
        onkeydown={handleResizerKeyDown}
      ></div>
    {/if}

    <div
      class="playground-studio__chat"
      class:playground-studio__chat--solo={!fd.pipelinePanel.isOpen}
    >
      {#if workflowLoading}
        <div class="playground-studio__loading">
          <Icon icon="mdi:loading" class="playground-studio__loading-icon" />
          <p>Loading workflow...</p>
        </div>
      {:else if workflowError}
        <div class="playground-studio__error">
          <Icon icon="mdi:alert-circle" class="playground-studio__error-icon" />
          <p class="playground-studio__error-text">{workflowError}</p>
          <button type="button" class="playground-studio__retry-btn" onclick={loadWorkflow}>
            <Icon icon="mdi:refresh" />
            Retry
          </button>
        </div>
      {:else if resolvedWorkflow}
        {#key initialSessionId}
          <Playground
            {workflowId}
            workflow={resolvedWorkflow}
            {endpointConfig}
            {authProvider}
            {mode}
            {initialSessionId}
            {config}
            {onClose}
            {onSessionNavigate}
            onTogglePanel={togglePipeline}
            isPipelinePanelOpen={fd.pipelinePanel.isOpen}
          />
        {/key}
      {/if}
    </div>
  </div>
</div>

<style>
  .playground-studio {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background-color: var(--fd-background);
  }

  .playground-studio--resizing {
    cursor: col-resize;
    user-select: none;
  }

  .playground-studio__panes {
    display: flex;
    flex-direction: row;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  /* Pipeline pane — explicit width driven by JS; clamping keeps it in bounds */
  .playground-studio__pipeline {
    overflow: hidden;
    flex-shrink: 0;
    position: relative;
  }

  /* Mobile-only "back to chat" affordance. Hidden on wider viewports where
     the ControlPanel's pipeline toggle remains reachable. */
  .playground-studio__back-to-chat {
    display: none;
  }

  /* Divider between the two panes: a 1px rule with an 8px invisible hit area
     and a 2px accent line on hover, drag and keyboard focus. */
  .playground-studio__resizer {
    position: relative;
    width: 1px;
    flex-shrink: 0;
    cursor: col-resize;
    background-color: var(--fd-border);
    touch-action: none;
    z-index: 1;
    outline: none;
  }

  .playground-studio__resizer::before {
    content: '';
    position: absolute;
    inset: 0 -4px;
  }

  .playground-studio__resizer::after {
    content: '';
    position: absolute;
    inset: 0 -1px;
    background-color: var(--fd-ring);
    opacity: 0;
    transition: opacity var(--fd-transition-fast);
    pointer-events: none;
  }

  .playground-studio__resizer:hover::after,
  .playground-studio__resizer:focus-visible::after,
  .playground-studio__resizer--active::after {
    opacity: 1;
  }

  /* Chat pane — fills remaining space */
  .playground-studio__chat {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .playground-studio__chat--solo {
    border-left: 1px solid var(--fd-border);
    border-right: 1px solid var(--fd-border);
  }

  /* Loading state */
  .playground-studio__loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    color: var(--fd-muted-foreground);
    gap: var(--fd-space-md);
  }

  :global(.playground-studio__loading-icon) {
    font-size: var(--fd-space-6xl);
    animation: studio-spin 1s linear infinite;
  }

  @keyframes studio-spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* Error state */
  .playground-studio__error {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: var(--fd-space-4xl);
    text-align: center;
    gap: var(--fd-space-md);
  }

  :global(.playground-studio__error-icon) {
    font-size: var(--fd-space-7xl);
    color: var(--fd-error);
  }

  .playground-studio__error-text {
    font-size: var(--fd-text-base);
    color: var(--fd-muted-foreground);
    margin: 0;
    max-width: 400px;
  }

  .playground-studio__retry-btn {
    display: inline-flex;
    align-items: center;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-md) var(--fd-space-3xl);
    border: none;
    border-radius: var(--fd-radius-lg);
    background-color: var(--fd-primary);
    color: var(--fd-primary-foreground);
    font-size: var(--fd-text-base);
    font-weight: 500;
    cursor: pointer;
    transition: background-color var(--fd-transition-normal);
  }

  .playground-studio__retry-btn:hover {
    background-color: var(--fd-primary-hover);
  }

  /* ============================================================
     Mobile layout (< 768px)
     Switch from side-by-side panes to one-at-a-time fullscreen.
     The pipeline panel, when open, covers the chat. Users toggle
     between them via the pipeline panel button. The resizer is
     hidden — at this width there's nothing to resize.
     ============================================================ */
  @media (max-width: 768px) {
    .playground-studio__pipeline {
      /* Override the JS-driven width — take the whole row */
      width: 100% !important;
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
    }

    .playground-studio__resizer {
      display: none;
    }

    /* When pipeline is open (chat is NOT solo), hide chat to give the
       pipeline the full viewport. When pipeline closes, chat goes back
       to full-width via the existing --solo class. */
    .playground-studio__chat:not(.playground-studio__chat--solo) {
      display: none;
    }

    .playground-studio__back-to-chat {
      display: inline-flex;
      align-items: center;
      gap: var(--fd-space-2xs);
      align-self: flex-start;
      margin: var(--fd-space-xs);
      padding: var(--fd-space-2xs) var(--fd-space-md);
      min-height: 2.5rem;
      font-size: var(--fd-text-sm);
      font-weight: 500;
      font-family: inherit;
      color: var(--fd-foreground);
      background-color: var(--fd-card);
      border: 1px solid var(--fd-border);
      border-radius: var(--fd-radius-md);
      cursor: pointer;
      transition: background-color var(--fd-transition-fast);
    }

    .playground-studio__back-to-chat:hover {
      background-color: var(--fd-muted);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .playground-studio__back-to-chat {
      transition: none;
    }
  }
</style>
