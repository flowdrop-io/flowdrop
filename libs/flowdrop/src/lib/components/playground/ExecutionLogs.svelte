<!--
  @component
  **Legacy.** A collapsible log panel that no Playground surface renders any more; `StepsSummary` replaced it.
  It shows log lines with a level filter and an export button. It stays exported for existing consumers and is removed in 3.0.

  **Use it for** nothing new. The conversation now folds each turn's steps into one row.
  **Not for** current Playground work; use `StepsSummary` (inside `MessageStream`) instead.
-->

<script lang="ts">
  import Icon from '../../icons/Icon.svelte';
  import { slide } from 'svelte/transition';
  import { isHiddenMessage, type PlaygroundMessageLevel } from '../../types/playground.js';
  import { getMessages, m } from '../../messages/index.js';
  import { getInstance } from '../../stores/getInstance.svelte.js';

  const fd = getInstance();
  // For the handlers: `m()` works only while the component is set up.
  const getMsgs = getMessages();

  /**
   * Component props
   */
  interface Props {
    /** Whether the logs panel is expanded */
    isExpanded?: boolean;
    /** Maximum height of the logs panel */
    maxHeight?: string;
    /** Callback when expansion state changes */
    onToggle?: (expanded: boolean) => void;
  }

  let { isExpanded = $bindable(false), maxHeight = '300px', onToggle }: Props = $props();

  /** Current log level filter */
  let levelFilter = $state<PlaygroundMessageLevel | 'all'>('all');

  /** Reference to logs container for auto-scroll */
  let logsContainer = $state<HTMLDivElement>();

  /** Log rows to render: `display: 'hidden'` rows are noise, not shown. */
  const visibleLogs = $derived(fd.playground.logMessages.filter((log) => !isHiddenMessage(log)));

  /**
   * Filter logs based on selected level
   */
  const filteredLogs = $derived(
    levelFilter === 'all'
      ? visibleLogs
      : visibleLogs.filter((log) => log.metadata?.level === levelFilter)
  );

  /**
   * Count of logs by level
   */
  const logCounts = $derived({
    all: visibleLogs.length,
    info: visibleLogs.filter((l) => l.metadata?.level === 'info').length,
    warning: visibleLogs.filter((l) => l.metadata?.level === 'warning').length,
    error: visibleLogs.filter((l) => l.metadata?.level === 'error').length,
    debug: visibleLogs.filter((l) => l.metadata?.level === 'debug').length
  });

  /**
   * Toggle expansion
   */
  function toggleExpanded(): void {
    isExpanded = !isExpanded;
    onToggle?.(isExpanded);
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
   * Get icon for log level
   */
  function getLevelIcon(level: PlaygroundMessageLevel | undefined): string {
    switch (level) {
      case 'error':
        return 'mdi:alert-circle';
      case 'warning':
        return 'mdi:alert';
      case 'debug':
        return 'mdi:bug';
      default:
        return 'mdi:information';
    }
  }

  /** " (Step: Fetch, http.1)" behind an exported line, or nothing for a line of the run itself. */
  function ofStep(log: (typeof filteredLogs)[number]): string {
    if (!log.nodeId) return '';
    const label = log.metadata?.nodeLabel;
    const { ofNode, ofNodeId } = getMsgs().logs;
    return ` ${label ? ofNode({ label, id: log.nodeId }) : ofNodeId({ id: log.nodeId })}`;
  }

  /**
   * Export logs to file
   */
  function exportLogs(): void {
    const logText = filteredLogs
      .map(
        (log) =>
          `[${formatTimestamp(log.timestamp)}] [${(log.metadata?.level ?? 'info').toUpperCase()}] ${log.content}${ofStep(log)}`
      )
      .join('\n');

    const blob = new Blob([logText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `playground-logs-${new Date().toISOString().split('T')[0]}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Auto-scroll to bottom when new logs arrive
   */
  $effect(() => {
    if (isExpanded && logsContainer && filteredLogs.length > 0) {
      logsContainer.scrollTop = logsContainer.scrollHeight;
    }
  });
</script>

<div class="execution-logs" class:execution-logs--expanded={isExpanded}>
  <!-- Header -->
  <button
    type="button"
    class="execution-logs__header"
    onclick={toggleExpanded}
    aria-expanded={isExpanded}
  >
    <div class="execution-logs__title">
      <Icon icon="mdi:console" />
      <span>{m().logs.title}</span>
      {#if logCounts.all > 0}
        <span class="execution-logs__badge">{logCounts.all}</span>
      {/if}
      {#if logCounts.error > 0}
        <span class="execution-logs__badge execution-logs__badge--error">{logCounts.error}</span>
      {/if}
      {#if logCounts.warning > 0}
        <span class="execution-logs__badge execution-logs__badge--warning">{logCounts.warning}</span
        >
      {/if}
    </div>
    <Icon
      icon="mdi:chevron-down"
      class="execution-logs__chevron {isExpanded ? 'execution-logs__chevron--expanded' : ''}"
    />
  </button>

  <!-- Content -->
  {#if isExpanded}
    <div class="execution-logs__content" transition:slide={{ duration: 200 }}>
      <!-- Toolbar -->
      <div class="execution-logs__toolbar">
        <div class="execution-logs__filters">
          <button
            type="button"
            class="execution-logs__filter"
            class:execution-logs__filter--active={levelFilter === 'all'}
            onclick={() => (levelFilter = 'all')}
          >
            {m().logs.filterAll({ n: logCounts.all })}
          </button>
          <button
            type="button"
            class="execution-logs__filter execution-logs__filter--info"
            class:execution-logs__filter--active={levelFilter === 'info'}
            onclick={() => (levelFilter = 'info')}
          >
            {m().logs.filterInfo({ n: logCounts.info })}
          </button>
          <button
            type="button"
            class="execution-logs__filter execution-logs__filter--warning"
            class:execution-logs__filter--active={levelFilter === 'warning'}
            onclick={() => (levelFilter = 'warning')}
          >
            {m().logs.filterWarning({ n: logCounts.warning })}
          </button>
          <button
            type="button"
            class="execution-logs__filter execution-logs__filter--error"
            class:execution-logs__filter--active={levelFilter === 'error'}
            onclick={() => (levelFilter = 'error')}
          >
            {m().logs.filterError({ n: logCounts.error })}
          </button>
        </div>
        <button
          type="button"
          class="execution-logs__export"
          onclick={exportLogs}
          disabled={filteredLogs.length === 0}
          title={m().logs.exportHint}
        >
          <Icon icon="mdi:download" />
        </button>
      </div>

      <!-- Logs List -->
      <div class="execution-logs__list" bind:this={logsContainer} style="max-height: {maxHeight}">
        {#if filteredLogs.length === 0}
          <div class="execution-logs__empty">
            <Icon icon="mdi:file-document-outline" />
            <span>{m().logs.noneShown}</span>
          </div>
        {:else}
          {#each filteredLogs as log (log.id)}
            <div
              class="execution-logs__entry"
              class:execution-logs__entry--error={log.metadata?.level === 'error'}
              class:execution-logs__entry--warning={log.metadata?.level === 'warning'}
              class:execution-logs__entry--debug={log.metadata?.level === 'debug'}
            >
              <span class="execution-logs__entry-time">
                {formatTimestamp(log.timestamp)}
              </span>
              <span class="execution-logs__entry-level">
                <Icon icon={getLevelIcon(log.metadata?.level)} />
              </span>
              <span class="execution-logs__entry-content">
                {log.content}
              </span>
              {#if log.nodeId}
                <span
                  class="execution-logs__entry-node"
                  title="{m().logs.columnStep}: {log.nodeId}"
                >
                  {log.metadata?.nodeLabel ?? log.nodeId}
                </span>
              {/if}
            </div>
          {/each}
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .execution-logs {
    border-top: 1px solid var(--fd-border);
    background-color: var(--fd-muted);
  }

  /* Header */
  .execution-logs__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: var(--fd-space-md) var(--fd-space-xl);
    border: none;
    background: transparent;
    cursor: pointer;
    transition: background-color var(--fd-transition-normal);
  }

  .execution-logs__header:hover {
    background-color: var(--fd-secondary);
  }

  .execution-logs__title {
    display: flex;
    align-items: center;
    gap: var(--fd-space-xs);
    font-size: var(--fd-text-sm);
    font-weight: 500;
    color: var(--fd-foreground);
  }

  .execution-logs__badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.25rem;
    height: 1.25rem;
    padding: 0 var(--fd-space-3xs);
    border-radius: var(--fd-radius-full);
    font-size: var(--fd-text-xs);
    font-weight: 600;
    background-color: var(--fd-secondary);
    color: var(--fd-secondary-foreground);
  }

  .execution-logs__badge--error {
    background-color: var(--fd-error-muted);
    color: var(--fd-error);
  }

  .execution-logs__badge--warning {
    background-color: var(--fd-warning-muted);
    color: var(--fd-warning);
  }

  :global(.execution-logs__chevron) {
    transition: transform var(--fd-transition-normal);
    color: var(--fd-muted-foreground);
  }

  :global(.execution-logs__chevron--expanded) {
    transform: rotate(180deg);
  }

  /* Content */
  .execution-logs__content {
    border-top: 1px solid var(--fd-border);
  }

  /* Toolbar */
  .execution-logs__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--fd-space-xs) var(--fd-space-xl);
    background-color: var(--fd-background);
    border-bottom: 1px solid var(--fd-border);
  }

  .execution-logs__filters {
    display: flex;
    gap: var(--fd-space-3xs);
  }

  .execution-logs__filter {
    padding: var(--fd-space-3xs) var(--fd-space-xs);
    border: 1px solid transparent;
    border-radius: var(--fd-radius-md);
    background: transparent;
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
    cursor: pointer;
    transition: all var(--fd-transition-normal);
  }

  .execution-logs__filter:hover {
    background-color: var(--fd-muted);
  }

  .execution-logs__filter--active {
    background-color: var(--fd-secondary);
    color: var(--fd-foreground);
    font-weight: 500;
  }

  .execution-logs__filter--info.execution-logs__filter--active {
    background-color: var(--fd-info-muted);
    color: var(--fd-info);
  }

  .execution-logs__filter--warning.execution-logs__filter--active {
    background-color: var(--fd-warning-muted);
    color: var(--fd-warning);
  }

  .execution-logs__filter--error.execution-logs__filter--active {
    background-color: var(--fd-error-muted);
    color: var(--fd-error);
  }

  .execution-logs__export {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--fd-playground-icon-btn-size);
    height: var(--fd-playground-icon-btn-size);
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-radius-md);
    background: var(--fd-background);
    color: var(--fd-muted-foreground);
    cursor: pointer;
    transition: all var(--fd-transition-normal);
  }

  .execution-logs__export:hover:not(:disabled) {
    background-color: var(--fd-muted);
    color: var(--fd-foreground);
  }

  .execution-logs__export:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* Logs List */
  .execution-logs__list {
    overflow-y: auto;
    font-family: var(--fd-font-mono);
    font-size: var(--fd-text-xs);
    line-height: var(--fd-leading-normal);
  }

  .execution-logs__empty {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-4xl);
    color: var(--fd-muted-foreground);
  }

  .execution-logs__entry {
    display: flex;
    align-items: flex-start;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-3xs) var(--fd-space-xl);
    border-bottom: 1px solid var(--fd-border-muted);
    background-color: var(--fd-background);
  }

  .execution-logs__entry:hover {
    background-color: var(--fd-muted);
  }

  .execution-logs__entry--error {
    background-color: var(--fd-error-muted);
  }

  .execution-logs__entry--error:hover {
    background-color: var(--fd-error-muted);
    opacity: 0.9;
  }

  .execution-logs__entry--warning {
    background-color: var(--fd-warning-muted);
  }

  .execution-logs__entry--warning:hover {
    background-color: var(--fd-warning-muted);
    opacity: 0.9;
  }

  .execution-logs__entry--debug {
    color: var(--fd-accent);
  }

  .execution-logs__entry-time {
    flex-shrink: 0;
    color: var(--fd-muted-foreground);
  }

  .execution-logs__entry-level {
    flex-shrink: 0;
    display: flex;
    align-items: center;
  }

  .execution-logs__entry--error .execution-logs__entry-level {
    color: var(--fd-error);
  }

  .execution-logs__entry--warning .execution-logs__entry-level {
    color: var(--fd-warning);
  }

  .execution-logs__entry--debug .execution-logs__entry-level {
    color: var(--fd-accent);
  }

  .execution-logs__entry-content {
    flex: 1;
    min-width: 0;
    word-break: break-word;
    color: var(--fd-foreground);
  }

  .execution-logs__entry-node {
    flex-shrink: 0;
    padding: 0.125rem var(--fd-space-3xs);
    background-color: var(--fd-secondary);
    border-radius: var(--fd-radius-sm);
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-xs);
  }

  /* Responsive */
  @media (max-width: 640px) {
    .execution-logs__filters {
      flex-wrap: wrap;
    }

    .execution-logs__entry {
      flex-wrap: wrap;
    }

    .execution-logs__entry-node {
      margin-left: auto;
    }
  }
</style>
