<!--
  Logs Sidebar Component
  Right-side sliding sidebar for real-time execution logs
  Similar to ConfigSidebar but for logs display
  Styled with BEM syntax
-->

<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import type { WorkflowNode as WorkflowNodeType } from '../types/index.js';
  import { getMessages, m } from '$lib/messages/index.js';

  interface LogEntry {
    timestamp: string;
    level: string;
    message: string;
    nodeId?: string;
  }

  interface Props {
    isOpen: boolean;
    logs: LogEntry[];
    selectedNode?: WorkflowNodeType | null;
    onClose?: () => void;
    onClear?: () => void;
  }

  let props: Props = $props();
  // For the handlers: `m()` works only while the component is set up.
  const getMsgs = getMessages();

  let sidebarRef: HTMLElement | undefined = $state();

  // Focus management and body scroll control
  // The teardown restores the body's own overflow when the sidebar closes or
  // unmounts while open, so the host page is never left unscrollable.
  $effect(() => {
    if (!props.isOpen) return;
    // Focus management - focus the sidebar when it opens
    const focusTimer = setTimeout(() => {
      sidebarRef?.focus();
    }, 100);

    // Prevent body scroll
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
    };
  });

  /**
   * Handle close action
   */
  function handleClose(): void {
    props.onClose?.();
  }

  /**
   * Handle keyboard shortcuts
   */
  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      handleClose();
    }
  }

  /**
   * Get log level color
   * Returns CSS variable references for theme consistency
   */
  function getLogLevelColor(level: string): string {
    switch (level) {
      case 'error':
        return 'var(--fd-error)';
      case 'warning':
        return 'var(--fd-warning)';
      case 'success':
        return 'var(--fd-success)';
      case 'info':
        return 'var(--fd-info)';
      default:
        return 'var(--fd-muted-foreground)';
    }
  }

  /**
   * Get log level icon
   */
  function getLogLevelIcon(level: string): string {
    switch (level) {
      case 'error':
        return 'mdi:alert-circle';
      case 'warning':
        return 'mdi:alert';
      case 'success':
        return 'mdi:check-circle';
      case 'info':
        return 'mdi:information';
      default:
        return 'mdi:circle';
    }
  }

  /**
   * Format timestamp for display
   */
  function formatTimestamp(timestamp: string): string {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3
    });
  }

  /**
   * Filter logs by selected node
   */
  let filteredLogs = $derived.by(() => {
    if (props.selectedNode) {
      return props.logs.filter((log) => log.nodeId === props.selectedNode?.id);
    }
    return props.logs;
  });

  /**
   * Clear logs
   */
  function clearLogs(): void {
    props.onClear?.();
  }

  /**
   * Export logs
   */
  function exportLogs(): void {
    const logText = filteredLogs
      .map(
        (log) =>
          `[${formatTimestamp(log.timestamp)}] ${log.level.toUpperCase()}: ${log.message}${log.nodeId ? ` ${getMsgs().logs.ofNodeId({ id: log.nodeId })}` : ''}`
      )
      .join('\n');

    const blob = new Blob([logText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pipeline-logs-${new Date().toISOString().split('T')[0]}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  // Auto-scroll to bottom when new logs arrive
  let logsContainer = $state<HTMLElement>();
  $effect(() => {
    if (logsContainer && props.logs.length > 0) {
      logsContainer.scrollTop = logsContainer.scrollHeight;
    }
  });
</script>

<!-- Sidebar -->
<div
  bind:this={sidebarRef}
  class="logs-sidebar"
  class:logs-sidebar--open={props.isOpen}
  role="dialog"
  aria-label={m().layout.executionLogs}
  aria-modal="true"
  tabindex="-1"
  onkeydown={handleKeydown}
>
  <!-- Header -->
  <div class="logs-sidebar__header">
    <div class="logs-sidebar__title-section">
      <h2 class="logs-sidebar__title">
        {#if props.selectedNode}
          {m().logs.titleOf({ label: props.selectedNode.data.label })}
        {:else}
          {m().logs.title}
        {/if}
      </h2>
      {#if props.logs.length > 0}
        <div class="logs-sidebar__count" title={m().logs.total}>
          <Icon icon="mdi:file-document-outline" />
          {props.logs.length}
        </div>
      {/if}
    </div>
    <button
      class="logs-sidebar__close-btn"
      onclick={handleClose}
      title={m().logs.closeHint}
      aria-label={m().layout.closeLogsSidebar}
    >
      <Icon icon="mdi:close" />
    </button>
  </div>

  <!-- Content -->
  <div class="logs-sidebar__content">
    <!-- Logs List -->
    {#if filteredLogs.length > 0}
      <div class="logs-sidebar__logs" bind:this={logsContainer}>
        {#each filteredLogs as log, index (index)}
          <div
            class="logs-sidebar__log-entry"
            class:logs-sidebar__log-entry--error={log.level === 'error'}
            class:logs-sidebar__log-entry--warning={log.level === 'warning'}
            class:logs-sidebar__log-entry--success={log.level === 'success'}
            class:logs-sidebar__log-entry--info={log.level === 'info'}
          >
            <div class="logs-sidebar__log-header">
              <div class="logs-sidebar__log-level">
                <Icon
                  icon={getLogLevelIcon(log.level)}
                  style="color: {getLogLevelColor(log.level)}"
                />
                <span class="logs-sidebar__log-level-text">{log.level.toUpperCase()}</span>
              </div>
              <div class="logs-sidebar__log-timestamp">
                {formatTimestamp(log.timestamp)}
              </div>
            </div>
            <div class="logs-sidebar__log-message">
              {log.message}
            </div>
            {#if log.nodeId}
              <div class="logs-sidebar__log-node">
                <Icon icon="mdi:graph" />
                {m().logs.columnStep}: {log.nodeId}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <div class="logs-sidebar__empty">
        <Icon icon="mdi:file-document-outline" class="logs-sidebar__empty-icon" />
        <p class="logs-sidebar__empty-text">
          {#if props.selectedNode}
            {m().logs.emptyForStep}
          {:else}
            {m().logs.empty}
          {/if}
        </p>
      </div>
    {/if}
  </div>

  <!-- Footer -->
  <div class="logs-sidebar__footer">
    <div class="logs-sidebar__actions">
      <button
        type="button"
        class="logs-sidebar__btn logs-sidebar__btn--secondary"
        onclick={clearLogs}
        disabled={props.logs.length === 0}
      >
        <Icon icon="mdi:delete" />
        {m().logs.clear}
      </button>
      <button
        type="button"
        class="logs-sidebar__btn logs-sidebar__btn--outline"
        onclick={exportLogs}
        disabled={props.logs.length === 0}
      >
        <Icon icon="mdi:download" />
        {m().logs.export}
      </button>
    </div>

    {#if props.logs.length > 0}
      <p class="logs-sidebar__info-text">
        {m().logs.shown({ n: filteredLogs.length, total: props.logs.length })}
      </p>
    {/if}
  </div>
</div>

<style>
  .logs-sidebar {
    position: fixed;
    top: var(--fd-navbar-height); /* Start below navbar */
    right: 0;
    width: 400px;
    height: calc(100vh - var(--fd-navbar-height)); /* Account for navbar height */
    background-color: var(--fd-panel-bg);
    border-left: 1px solid var(--fd-border);
    box-shadow: var(--fd-shadow-xl);
    transform: translateX(100%);
    transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    z-index: -1;
    display: flex;
    flex-direction: column;
    pointer-events: none;
  }

  /* Mobile responsive */
  @media (max-width: 768px) {
    .logs-sidebar {
      width: 100vw;
      border-left: none;
    }
  }

  @media (max-width: 480px) {
    .logs-sidebar {
      width: 100vw;
    }
  }

  .logs-sidebar--open {
    transform: translateX(0);
    z-index: 999;
    pointer-events: auto;
  }

  /* Prevent body scroll when sidebar is open */
  :global(body:has(.logs-sidebar--open)) {
    overflow: hidden;
  }

  .logs-sidebar__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1rem 1.5rem;
    border-bottom: 1px solid var(--fd-border);
    background-color: var(--fd-muted);
    flex-shrink: 0;
  }

  .logs-sidebar__title-section {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .logs-sidebar__title {
    font-size: var(--fd-text-md);
    font-weight: 600;
    color: var(--fd-foreground);
    margin: 0;
  }

  .logs-sidebar__count {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
    background-color: var(--fd-subtle);
    padding: 0.25rem 0.5rem;
    border-radius: var(--fd-radius-md);
  }

  .logs-sidebar__close-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border: none;
    background: transparent;
    color: var(--fd-muted-foreground);
    cursor: pointer;
    border-radius: var(--fd-radius-md);
    transition: all 0.2s ease-in-out;
  }

  .logs-sidebar__close-btn:hover {
    background-color: var(--fd-subtle);
    color: var(--fd-foreground);
  }

  .logs-sidebar__content {
    flex: 1;
    overflow-y: auto;
    padding: 1.5rem;
  }

  .logs-sidebar__logs {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .logs-sidebar__log-entry {
    background-color: var(--fd-muted);
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-radius-lg);
    padding: 0.75rem;
    transition: all var(--fd-transition-fast);
  }

  .logs-sidebar__log-entry--error {
    border-left: 4px solid var(--fd-error);
    background-color: var(--fd-error-muted);
  }

  .logs-sidebar__log-entry--warning {
    border-left: 4px solid var(--fd-warning);
    background-color: var(--fd-warning-muted);
  }

  .logs-sidebar__log-entry--success {
    border-left: 4px solid var(--fd-success);
    background-color: var(--fd-success-muted);
  }

  .logs-sidebar__log-entry--info {
    border-left: 4px solid var(--fd-info);
    background-color: var(--fd-info-muted);
  }

  .logs-sidebar__log-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.5rem;
  }

  .logs-sidebar__log-level {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    font-size: var(--fd-text-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .logs-sidebar__log-level-text {
    font-size: var(--fd-text-xs);
    font-weight: 600;
  }

  .logs-sidebar__log-timestamp {
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
  }

  .logs-sidebar__log-message {
    font-size: var(--fd-text-sm);
    color: var(--fd-foreground);
    line-height: 1.5;
    margin-bottom: 0.5rem;
    word-break: break-word;
  }

  .logs-sidebar__log-node {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
    background-color: var(--fd-error-foreground);
    padding: 0.25rem 0.5rem;
    border-radius: var(--fd-radius-sm);
    border: 1px solid var(--fd-border);
    width: fit-content;
  }

  .logs-sidebar__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem 1rem;
    text-align: center;
    color: var(--fd-muted-foreground);
  }

  :global(.logs-sidebar__empty-icon) {
    font-size: 3rem;
    margin-bottom: 1rem;
    opacity: 0.5;
  }

  .logs-sidebar__empty-text {
    font-size: var(--fd-text-sm);
    margin: 0;
  }

  .logs-sidebar__footer {
    padding: 1rem 1.5rem;
    border-top: 1px solid var(--fd-border);
    background-color: var(--fd-muted);
    flex-shrink: 0;
  }

  .logs-sidebar__actions {
    display: flex;
    gap: 0.75rem;
    margin-bottom: 0.5rem;
  }

  .logs-sidebar__btn {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 1rem;
    border: 1px solid;
    border-radius: var(--fd-radius-md);
    font-size: var(--fd-text-sm);
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease-in-out;
    flex: 1;
    justify-content: center;
  }

  .logs-sidebar__btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .logs-sidebar__btn--secondary {
    background-color: var(--fd-error);
    border-color: var(--fd-error);
    color: var(--fd-error-foreground);
  }

  .logs-sidebar__btn--secondary:hover:not(:disabled) {
    background-color: var(--fd-error-hover);
    border-color: var(--fd-error-hover);
  }

  .logs-sidebar__btn--outline {
    background-color: transparent;
    border-color: var(--fd-border);
    color: var(--fd-foreground);
  }

  .logs-sidebar__btn--outline:hover:not(:disabled) {
    background-color: var(--fd-subtle);
    border-color: var(--fd-border-strong);
  }

  .logs-sidebar__info-text {
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
    margin: 0;
    text-align: center;
  }

  /* Responsive design */
  @media (max-width: 640px) {
    .logs-sidebar {
      width: 100vw;
    }
  }

  @media (max-width: 480px) {
    .logs-sidebar__header,
    .logs-sidebar__content,
    .logs-sidebar__footer {
      padding-left: 1rem;
      padding-right: 1rem;
    }
  }
</style>
