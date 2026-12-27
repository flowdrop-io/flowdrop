<!--
  @component
  The part of the Playground where the user talks to the flow.
  The user sees it at the bottom of the Playground (on top for a form-first workflow). It holds the session switcher, the text box with Run and Stop, and the toolbar buttons (Pipeline, Refresh, Logs). It reuses `ChatInput` for typing.

  A workflow with inputs but no chat shows the inputs form (`InterfaceInputForm`) with its own Run button and no text box. With a chat as well, the inputs fold into one row above the text box that opens the same form.

  **Use it for** sending messages, starting runs and managing sessions in the Playground.
  **Not for** showing what the flow says back; use `ExecutionConsole` instead.
-->

<script lang="ts">
  import Icon from '../../icons/Icon.svelte';
  import Button from '../primitives/Button.svelte';
  import IconButton from '../primitives/IconButton.svelte';
  import PanelHeader from '../primitives/PanelHeader.svelte';
  import ChatInput from './ChatInput.svelte';
  import InterfaceInputForm from './InterfaceInputForm.svelte';
  import type { WorkflowInterfaceEntry } from '../../types/index.js';
  import { getInstance } from '../../stores/getInstance.svelte.js';
  import { m } from '$lib/messages/index.js';
  import { performRun } from '../../playground/runAction.js';
  import type { CommandOutcome } from '../../playground/commands/index.js';

  const fd = getInstance();

  interface Props {
    // Session management
    /** Called when the user asks for a new session. */
    onCreateSession: () => void;
    /** Called with the session id when the user picks a session. */
    onSelectSession: (id: string) => void;
    /** Called with the session id when the user deletes a session. */
    onDeleteSession: (id: string) => void;
    /** Called with the session id after a switch, so a host can update its URL. */
    onSessionNavigate?: (id: string) => void;
    // Orchestration
    /** Called with the text when the user sends a message. */
    onSendMessage: (content: string) => void;
    /** Called when the user presses Stop during a run. */
    onStopExecution: () => void;
    /** Start a run without posting a chat message. See ChatInput. */
    onRunWorkflow?: () => void;
    /** Whether a Run click waits for the backend's `enableRun`. See ChatInput. */
    awaitEnableRun?: boolean;
    /**
     * Enable the slash-command lane (default: false).
     *
     * Only safe when `onSendMessage` dispatches commands rather than forwarding
     * them to the backend as text — Playground opts in; a host wiring
     * ControlPanel to its own handler should not.
     */
    enableCommands?: boolean;
    // Slash-command feedback (transient; never a session message)
    /** The result of the last slash command, shown briefly. Default: none. */
    commandFeedback?: CommandOutcome | null;
    /** Called when the user closes the slash-command result. */
    onDismissCommandFeedback?: () => void;
    // Header actions
    /** Called when the user presses the Pipeline button. */
    onTogglePanel?: () => void;
    /** Whether the pipeline panel is open, so the button looks pressed. Default: false. */
    isPipelinePanelOpen?: boolean;
    /** Called when the user presses Refresh. */
    onRefresh: () => void;
    /** Show the Refresh button as busy. Default: false. */
    isRefreshing?: boolean;
    // Input config
    /** Show the text box. Default: true. */
    showChatInput?: boolean;
    /** Show the Run button. Default: true. */
    showRunButton?: boolean;
    /** Text to put in the text box before the user types. Default: none. */
    predefinedMessage?: string;
    /** Text shown in the empty text box. Default: the built-in message. */
    placeholder?: string;
    /**
     * Interface inputs to collect in a form above the composer (inputs
     * without a chat turn). Empty or absent renders no form.
     */
    formEntries?: WorkflowInterfaceEntry[];
    /**
     * @deprecated One friendly line above the form and composer. Still rendered, but the
     * Playground reports this through its own notice now. Removed in 3.0.
     */
    notice?: string;
    /** Show the form's values as JSON instead of the typed form. */
    formJson?: boolean;
    /** Current form values, keyed by entry id. */
    formValues?: Record<string, unknown>;
    /** Called with the complete form values on every change. */
    onFormChange?: (values: Record<string, unknown>) => void;
    // Session UI config
    /** Show the session header row. Default: true. */
    showSessionHeader?: boolean;
    /** Show the New session button in the header. Default: true. */
    showNewSessionButton?: boolean;
    /** Show the session list in the session menu. Default: true. */
    showSessionList?: boolean;
    /** The first send creates the session: see ChatInput's `sessionOptional`. */
    sessionOptional?: boolean;
    /** Runs before a send or Run goes out; `false` holds it back. See ChatInput. */
    beforeSend?: () => Promise<boolean>;
    /** Unsaved edits: the button reads "Save & send". See ChatInput. */
    saveFirst?: boolean;
    /** Inline CSS applied to the panel root. Default: none. */
    style?: string;
  }

  let {
    onCreateSession,
    onSelectSession,
    onDeleteSession,
    onSessionNavigate,
    onSendMessage,
    onStopExecution,
    onRunWorkflow,
    awaitEnableRun = true,
    enableCommands = false,
    commandFeedback = null,
    onDismissCommandFeedback,
    onTogglePanel,
    isPipelinePanelOpen = false,
    onRefresh,
    isRefreshing = false,
    showChatInput = true,
    showRunButton = true,
    predefinedMessage,
    placeholder,
    formEntries = [],
    notice,
    formJson = false,
    formValues = {},
    onFormChange,
    showSessionHeader = true,
    showNewSessionButton = true,
    showSessionList = true,
    sessionOptional = false,
    beforeSend,
    saveFirst = false,
    style
  }: Props = $props();

  const cp = $derived(m().playground.controlPanel);
  const inputForm = $derived(m().playground.inputForm);
  const actions = $derived(m().playground.actions);
  const chatLabels = $derived(m().playground.chat);

  /** The inputs are the panel: a form and Run, no composer. */
  const formFirst = $derived(formEntries.length > 0 && !showChatInput);
  /** Chat and inputs both: the inputs fold into a row above the composer. */
  const foldedInputs = $derived(formEntries.length > 0 && showChatInput);

  let inputsOpen = $state(false);
  /** `beforeSend` is running (a save before the run). */
  let preparing = $state(false);

  // A refused Run is named under the inputs, so open them for it.
  $effect(() => {
    if (foldedInputs && fd.playground.launchError) inputsOpen = true;
  });

  const filledCount = $derived(
    formEntries.filter((entry) => {
      const value = formValues[entry.id];
      return value !== undefined && value !== '';
    }).length
  );

  function runForm(): Promise<void> {
    return performRun({
      playground: fd.playground,
      preparing,
      beforeSend,
      setPreparing: (value) => (preparing = value),
      awaitEnableRun,
      onRunWorkflow,
      onSendMessage,
      predefinedMessage,
      defaultMessage: chatLabels.predefinedRun
    });
  }

  const runTitle = $derived(
    fd.playground.canRun
      ? saveFirst
        ? actions.saveAndRunTitle
        : actions.runTitle
      : actions.runWaitingTitle
  );

  const logsTitle = $derived(fd.playground.showLogs ? cp.hideLogs : cp.showLogs);

  let sessionDropdownOpen = $state(false);
  let chipWrapEl = $state<HTMLElement | null>(null);
  let sessionChipEl = $state<HTMLElement | null>(null);
  let sessionPopoverEl = $state<HTMLElement | null>(null);

  $effect(() => {
    if (sessionDropdownOpen && sessionPopoverEl) {
      sessionPopoverEl.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    }
  });

  // Close popover on outside click
  $effect(() => {
    if (!sessionDropdownOpen) return;
    function handleOutside(e: MouseEvent) {
      if (!chipWrapEl?.contains(e.target as Node)) {
        sessionDropdownOpen = false;
      }
    }
    document.addEventListener('click', handleOutside);
    return () => document.removeEventListener('click', handleOutside);
  });

  function handleSelect(sessionId: string): void {
    sessionDropdownOpen = false;
    if (onSessionNavigate) {
      onSessionNavigate(sessionId);
    } else {
      onSelectSession(sessionId);
    }
  }

  function handleCreate(): void {
    sessionDropdownOpen = false;
    onCreateSession();
  }

  function handleDelete(event: Event, sessionId: string): void {
    event.stopPropagation();
    sessionDropdownOpen = false;
    onDeleteSession(sessionId);
  }
</script>

<section
  class="control-panel"
  class:control-panel--notice={!!notice}
  class:control-panel--form={formFirst}
  {style}
>
  {#if showSessionHeader}
    <PanelHeader class="control-panel__header">
      {#snippet leading()}
        <Icon icon="mdi:message-text-outline" class="control-panel__icon" />
        <span class="control-panel__label">{cp.sessionsLabel}</span>

        {#if showSessionList}
          <div class="control-panel__session-chip-wrap" bind:this={chipWrapEl}>
            <button
              type="button"
              class="control-panel__session-chip"
              class:control-panel__session-chip--open={sessionDropdownOpen}
              bind:this={sessionChipEl}
              aria-haspopup="menu"
              aria-expanded={sessionDropdownOpen}
              onclick={() => (sessionDropdownOpen = !sessionDropdownOpen)}
              onkeydown={(e) => {
                if (e.key === 'Escape') sessionDropdownOpen = false;
              }}
              title={cp.switchSession}
            >
              <span class="control-panel__session-chip-name">
                {fd.playground.currentSession?.name ?? cp.noSession}
              </span>
              <Icon
                icon={sessionDropdownOpen ? 'mdi:chevron-up' : 'mdi:chevron-down'}
                class="control-panel__session-chip-chevron"
              />
            </button>

            {#if sessionDropdownOpen}
              <div
                class="control-panel__session-popover"
                bind:this={sessionPopoverEl}
                role="menu"
                tabindex="-1"
                onkeydown={(e) => {
                  if (e.key === 'Escape') {
                    sessionDropdownOpen = false;
                    sessionChipEl?.focus();
                  }
                }}
              >
                {#if showNewSessionButton}
                  <button
                    type="button"
                    role="menuitem"
                    class="control-panel__session-popover-item control-panel__session-popover-item--new"
                    disabled={fd.playground.isLoading}
                    onclick={handleCreate}
                  >
                    <Icon icon="mdi:plus" />
                    <span>{cp.newSession}</span>
                  </button>
                {/if}
                {#if showSessionList && fd.playground.sessions.length > 0}
                  {#if showNewSessionButton}
                    <div class="control-panel__session-popover-divider"></div>
                  {/if}
                  <div class="control-panel__session-popover-list">
                    {#each fd.playground.sessions as session (session.id)}
                      {@const isActive = fd.playground.currentSession?.id === session.id}
                      <div class="control-panel__session-popover-row">
                        <button
                          type="button"
                          role="menuitem"
                          class="control-panel__session-popover-item"
                          class:control-panel__session-popover-item--active={isActive}
                          onclick={() => handleSelect(session.id)}
                        >
                          {#if isActive}
                            <Icon icon="mdi:check" class="control-panel__session-popover-check" />
                          {:else}
                            <Icon icon="mdi:message-outline" />
                          {/if}
                          <span>{session.name}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          class="control-panel__session-popover-delete"
                          onclick={(e) => handleDelete(e, session.id)}
                          title={cp.deleteSession}
                          aria-label={cp.deleteSession}
                        >
                          <Icon icon="mdi:delete-outline" />
                        </button>
                      </div>
                    {/each}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      {/snippet}
      {#snippet actions()}
        {#if onTogglePanel}
          {@const pipelineTitle = isPipelinePanelOpen ? cp.hidePipeline : cp.showPipeline}
          <IconButton
            size="sm"
            active={isPipelinePanelOpen}
            ariaLabel={pipelineTitle}
            title={pipelineTitle}
            onclick={onTogglePanel}
          >
            <Icon icon="mdi:source-branch" />
          </IconButton>
        {/if}
        {#if fd.playground.currentSession}
          <IconButton
            size="sm"
            class={isRefreshing ? 'control-panel__spinning' : ''}
            disabled={isRefreshing}
            ariaLabel={cp.refreshTitle}
            title={cp.refreshTitle}
            onclick={onRefresh}
          >
            <Icon icon="mdi:refresh" />
          </IconButton>
        {/if}
        <IconButton
          size="sm"
          active={fd.playground.showLogs}
          ariaLabel={logsTitle}
          title={logsTitle}
          onclick={() => fd.playground.toggleShowLogs()}
        >
          <Icon icon="mdi:console" />
        </IconButton>
      {/snippet}
    </PanelHeader>
  {/if}

  {#if notice}
    <p class="control-panel__notice" role="note">
      <Icon icon="mdi:information-outline" />
      <span>{notice}</span>
    </p>
  {/if}

  {#if formFirst}
    <InterfaceInputForm
      entries={formEntries}
      values={formValues}
      onChange={(values) => onFormChange?.(values)}
      json={formJson}
      disabled={fd.playground.isExecuting}
      onRun={showRunButton ? runForm : undefined}
      onStop={onStopExecution}
      running={fd.playground.isExecuting}
      runDisabled={!fd.playground.canRun}
      runBusy={preparing}
      runLabel={saveFirst ? actions.saveAndRun : actions.run}
      {runTitle}
      error={fd.playground.launchError}
      notice={commandFeedback?.message ?? null}
    />
  {:else if foldedInputs}
    <div class="control-panel__inputs">
      <Button
        variant="ghost"
        class="control-panel__inputs-row"
        aria-expanded={inputsOpen}
        title={inputsOpen ? inputForm.foldedHide : inputForm.foldedShow}
        onclick={() => (inputsOpen = !inputsOpen)}
      >
        <Icon icon={inputsOpen ? 'mdi:chevron-down' : 'mdi:chevron-right'} />
        <span class="control-panel__inputs-title">{inputForm.folded}</span>
        <span class="control-panel__inputs-count">
          {inputForm.foldedCount({ filled: filledCount, total: formEntries.length })}
        </span>
      </Button>
      {#if inputsOpen}
        <InterfaceInputForm
          entries={formEntries}
          values={formValues}
          onChange={(values) => onFormChange?.(values)}
          json={formJson}
          disabled={fd.playground.isExecuting}
        />
      {/if}
    </div>
  {/if}

  {#if !formFirst || !showRunButton}
    <ChatInput
      showTextarea={showChatInput}
      {showRunButton}
      {placeholder}
      {predefinedMessage}
      {onSendMessage}
      {onStopExecution}
      {onRunWorkflow}
      {awaitEnableRun}
      {enableCommands}
      {commandFeedback}
      {onDismissCommandFeedback}
      {sessionOptional}
      {beforeSend}
      {saveFirst}
    />
  {/if}
</section>

<style>
  .control-panel {
    display: flex;
    flex: none;
    flex-direction: column;
    min-height: 0;
    background-color: var(--fd-background);
    border-top: 1px solid var(--fd-border);
  }

  /* A notice is taller than the 140px the split gives the panel by default;
     without this it pushed the composer out of the panel in a narrow dock. */
  .control-panel--notice {
    min-height: min-content;
  }

  .control-panel__notice {
    display: flex;
    align-items: flex-start;
    gap: var(--fd-space-xs);
    margin: 0;
    padding: var(--fd-space-xs) var(--fd-space-md);
    border-bottom: 1px solid var(--fd-border);
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-xs);
    line-height: 1.5;
  }

  .control-panel__notice :global(svg) {
    flex: none;
    margin-top: 0.15em;
  }

  /* Form-first: the card sits on top of the conversation and scrolls itself
     when the inputs are many, leaving the output its share. */
  .control-panel--form {
    flex: 0 1 auto;
    max-height: 60%;
    overflow-y: auto;
    border-top: none;
    border-bottom: 1px solid var(--fd-border);
  }

  .control-panel__inputs {
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    max-height: 50vh;
  }

  .control-panel__inputs :global(.control-panel__inputs-row) {
    width: 100%;
    justify-content: flex-start;
    border-radius: 0;
    padding: 0 var(--fd-space-xl);
  }

  .control-panel__inputs :global(.control-panel__inputs-row .flowdrop-ui-button__label) {
    display: flex;
    align-items: center;
    gap: var(--fd-space-xs);
  }

  .control-panel__inputs-title {
    font-weight: 600;
  }

  .control-panel__inputs-count {
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-xs);
  }

  /* Shrinks with the header (the chip's name ellipsizes) so the actions
     stay inside a narrow dock instead of being clipped. */
  :global(.control-panel__icon) {
    flex-shrink: 0;
    color: var(--fd-muted-foreground);
  }

  .control-panel__label {
    flex-shrink: 0;
    font-size: var(--fd-text-sm);
    font-weight: 600;
  }

  .control-panel__session-chip-wrap {
    position: relative;
    flex: 0 1 auto;
    min-width: 0;
  }

  .control-panel__session-chip {
    display: inline-flex;
    align-items: center;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-3xs) var(--fd-space-sm) var(--fd-space-3xs) var(--fd-space-xs);
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-radius-md);
    background: var(--fd-background);
    color: var(--fd-foreground);
    font-size: var(--fd-text-sm);
    font-weight: 500;
    cursor: pointer;
    transition: all var(--fd-transition-fast);
    max-width: min(220px, 100%);
    line-height: 1;
  }

  .control-panel__session-chip :global(svg) {
    flex-shrink: 0;
    font-size: var(--fd-text-sm);
    color: var(--fd-muted-foreground);
  }

  .control-panel__session-chip:hover,
  .control-panel__session-chip--open {
    background-color: var(--fd-muted);
    border-color: var(--fd-border-strong);
  }

  .control-panel__session-chip-name {
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  :global(.control-panel__session-chip-chevron) {
    color: var(--fd-muted-foreground);
    flex-shrink: 0;
  }

  .control-panel__session-popover {
    position: absolute;
    bottom: calc(100% + var(--fd-space-xs));
    left: 0;
    z-index: 50;
    min-width: 220px;
    max-width: 300px;
    max-height: min(60vh, 420px);
    display: flex;
    flex-direction: column;
    padding: var(--fd-space-xs);
    background-color: var(--fd-background);
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-radius-lg);
    box-shadow: var(--fd-shadow-lg);
  }

  .control-panel__session-popover-divider {
    height: 1px;
    background-color: var(--fd-border-muted);
    margin: var(--fd-space-xs) 0;
    flex-shrink: 0;
  }

  .control-panel__session-popover-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
  }

  .control-panel__session-popover-row {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .control-panel__session-popover-item {
    display: flex;
    align-items: center;
    gap: var(--fd-space-sm);
    flex: 1;
    min-width: 0;
    padding: var(--fd-space-sm);
    border: none;
    border-radius: var(--fd-radius-sm);
    background: transparent;
    color: var(--fd-foreground);
    font-size: var(--fd-text-sm);
    text-align: left;
    cursor: pointer;
    transition: background-color var(--fd-transition-fast);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .control-panel__session-popover-item :global(svg) {
    flex-shrink: 0;
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-sm);
  }

  .control-panel__session-popover-item span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .control-panel__session-popover-item:hover {
    background-color: var(--fd-muted);
  }

  .control-panel__session-popover-item:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .control-panel__session-popover-item--new {
    color: var(--fd-primary);
    font-weight: 500;
    width: 100%;
    flex: 0 0 auto;
  }

  .control-panel__session-popover-item--new :global(svg) {
    color: var(--fd-primary);
  }

  .control-panel__session-popover-item--active {
    font-weight: 500;
  }

  :global(.control-panel__session-popover-check) {
    color: var(--fd-primary) !important;
  }

  .control-panel__session-popover-delete {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: var(--fd-size-icon-btn);
    height: var(--fd-size-icon-btn);
    border: none;
    border-radius: var(--fd-radius-sm);
    background: transparent;
    color: var(--fd-muted-foreground);
    cursor: pointer;
    opacity: 0;
    transition: all var(--fd-transition-fast);
  }

  .control-panel__session-popover-row:hover .control-panel__session-popover-delete,
  .control-panel__session-popover-row:focus-within .control-panel__session-popover-delete {
    opacity: 1;
  }

  .control-panel__session-popover-delete:hover {
    background-color: var(--fd-error-muted);
    color: var(--fd-error);
    opacity: 1;
  }

  :global(.control-panel__spinning svg) {
    animation: control-panel-spin 0.8s linear infinite;
  }

  @keyframes control-panel-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
</style>
