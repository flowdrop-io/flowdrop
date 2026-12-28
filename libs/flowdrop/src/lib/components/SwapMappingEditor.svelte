<!--
  SwapMappingEditor Component
  Interactive mapping editor for node swap with connections and config sections.
  Replaces the read-only SwapPreview component.
  Styled with BEM syntax.
-->

<script lang="ts">
  import type { InteractiveSwapState } from '../utils/nodeSwap.js';
  import { droppedDynamicPortKeys } from '../utils/nodeSwap.js';
  import { extractPortId } from '../utils/handleIds.js';
  import type { WorkflowEdge } from '../types/index.js';
  import Icon from '../icons/Icon.svelte';
  import { getNodeIcon } from '../utils/icons.js';
  import { getCategoryColorToken } from '../utils/colors.js';
  import PortMappingRow from './PortMappingRow.svelte';
  import ConfigMappingRow from './ConfigMappingRow.svelte';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { m } from '$lib/messages/index.js';

  const fd = getInstance();

  interface Props {
    interactiveState: InteractiveSwapState;
    onConfirm: (state: InteractiveSwapState) => void;
    onCancel: () => void;
    onBack: () => void;
    /** Why the last confirm was refused. */
    error?: string | null;
  }

  const { interactiveState, onConfirm, onCancel, onBack, error = null }: Props = $props();

  // Local editable copy of the interactive state.
  // JSON round-trip is intentional: structuredClone fails on Svelte 5 proxies.
  // Writable derived: reinitializes when interactiveState changes; local edits
  // reassign the whole object below. NOTE: the derived value is not a deep
  // $state proxy — update it only by reassignment, never by mutating in place.
  let localState = $derived<InteractiveSwapState>(JSON.parse(JSON.stringify(interactiveState)));

  // Derived counts
  let inputMappings = $derived(localState.portMappings.filter((m) => m.direction === 'input'));
  let outputMappings = $derived(localState.portMappings.filter((m) => m.direction === 'output'));
  let droppedCount = $derived(
    localState.portMappings.filter((m) => !m.selectedNewPortId).length + localState.lostEdges.length
  );
  let connectionCount = $derived(localState.portMappings.length);
  let hasDataLoss = $derived(droppedCount > 0);

  // Used port IDs per direction
  let usedInputPortIds = $derived.by(() => {
    const set = new Set<string>();
    for (const m of localState.portMappings) {
      if (m.direction === 'input' && m.selectedNewPortId) {
        set.add(m.selectedNewPortId);
      }
    }
    return set;
  });

  let usedOutputPortIds = $derived.by(() => {
    const set = new Set<string>();
    for (const m of localState.portMappings) {
      if (m.direction === 'output' && m.selectedNewPortId) {
        set.add(m.selectedNewPortId);
      }
    }
    return set;
  });

  // Dynamic inputs, outputs and branches never become rows; say so when the old node has any.
  let hasDroppedDynamicPorts = $derived(
    droppedDynamicPortKeys(localState.oldNode.data.config).length > 0
  );

  // Trivial swap: no connections and no config
  let isTrivial = $derived(
    connectionCount === 0 &&
      localState.lostEdges.length === 0 &&
      localState.configMappings.length === 0
  );

  /** The old node's port of an edge that has no row. */
  function lostPort(edge: WorkflowEdge): string {
    const own = edge.source === localState.oldNode.id ? edge.sourceHandle : edge.targetHandle;
    return extractPortId(own) ?? '';
  }

  function handlePortUpdate(index: number, newPortId: string | null): void {
    const mapping = localState.portMappings[index];
    if (!mapping) return;

    localState = {
      ...localState,
      portMappings: localState.portMappings.map((other, i) => {
        if (i === index) {
          return {
            ...other,
            selectedNewPortId: newPortId,
            matchQuality: newPortId ? ('manual' as const) : ('unmapped' as const),
            isOverridden: true
          };
        }
        // For input ports: if this port is already used by another mapping, unmap the other
        if (
          newPortId &&
          mapping.direction === 'input' &&
          other.direction === 'input' &&
          other.selectedNewPortId === newPortId
        ) {
          return {
            ...other,
            selectedNewPortId: null,
            matchQuality: 'unmapped' as const,
            isOverridden: true
          };
        }
        return other;
      })
    };
  }

  function handlePortReset(index: number): void {
    const mapping = localState.portMappings[index];
    if (!mapping) return;

    localState = {
      ...localState,
      portMappings: localState.portMappings.map((other, i) =>
        i === index
          ? {
              ...other,
              selectedNewPortId: other.autoSuggestedPortId,
              matchQuality: other.autoSuggestedPortId
                ? (interactiveState.portMappings[index]?.matchQuality ?? 'type')
                : 'unmapped',
              isOverridden: false
            }
          : other
      )
    };
  }

  function handleConfigToggle(key: string): void {
    const mapping = localState.configMappings.find((m) => m.key === key);
    if (!mapping || !mapping.isFlat) return;

    localState = {
      ...localState,
      configMappings: localState.configMappings.map((m) =>
        m.key === key ? { ...m, carryOver: !m.carryOver } : m
      )
    };
  }

  function handleConfirm(): void {
    onConfirm(localState);
  }
</script>

<div class="swap-editor">
  <!-- Header -->
  <div class="swap-editor__header">
    <button class="swap-editor__back" onclick={onBack} aria-label={m().layout.backToNodeSelection}>
      <Icon icon="heroicons:arrow-left" />
    </button>
    <h2 class="swap-editor__title">{m().swap.title}</h2>
  </div>

  <!-- Summary bar -->
  <div class="swap-editor__summary">
    <div class="swap-editor__node-info">
      <span class="swap-editor__label">{m().swap.from}</span>
      <span class="swap-editor__node-name">{localState.oldNode.data.label}</span>
    </div>
    <Icon icon="heroicons:arrow-right" />
    <div class="swap-editor__node-info">
      <span class="swap-editor__label">{m().swap.to}</span>
      <div class="swap-editor__node-target">
        <span
          class="swap-editor__node-icon"
          style="--_icon-color: {getCategoryColorToken(
            fd.categories,
            localState.newMetadata.category
          )}"
        >
          <Icon
            replaceable
            icon={getNodeIcon(
              fd.categories,
              localState.newMetadata.icon,
              localState.newMetadata.category
            )}
          />
        </span>
        <span class="swap-editor__node-name">{localState.newMetadata.name}</span>
      </div>
    </div>
  </div>

  {#snippet dynamicPortNote()}
    {#if hasDroppedDynamicPorts}
      <div class="swap-editor__info-row">
        {m().swap.dynamicPortsDropped}
      </div>
    {/if}
  {/snippet}

  {#if isTrivial}
    <div class="swap-editor__trivial">
      <p>{m().swap.nothingToMap}</p>
      {@render dynamicPortNote()}
    </div>
  {:else}
    <div class="swap-editor__content">
      <!-- Connections section -->
      {#if connectionCount > 0}
        <div class="swap-editor__section-heading">
          <Icon icon="heroicons:arrows-right-left" />
          {m().swap.wiresHeading}
        </div>

        {#if inputMappings.length > 0}
          <div class="swap-editor__section-label">{m().swap.inputs}</div>
          {#each inputMappings as mapping (mapping.edge.id)}
            {@const globalIndex = localState.portMappings.indexOf(mapping)}
            <PortMappingRow
              {mapping}
              availablePorts={localState.availableNewInputs}
              usedPortIds={usedInputPortIds}
              onUpdate={(newPortId) => handlePortUpdate(globalIndex, newPortId)}
              onReset={() => handlePortReset(globalIndex)}
            />
          {/each}
        {/if}

        {#if outputMappings.length > 0}
          <div class="swap-editor__section-label">{m().swap.outputs}</div>
          {#each outputMappings as mapping (mapping.edge.id)}
            {@const globalIndex = localState.portMappings.indexOf(mapping)}
            <PortMappingRow
              {mapping}
              availablePorts={localState.availableNewOutputs}
              usedPortIds={usedOutputPortIds}
              onUpdate={(newPortId) => handlePortUpdate(globalIndex, newPortId)}
              onReset={() => handlePortReset(globalIndex)}
            />
          {/each}
        {/if}
      {/if}

      {#if localState.lostEdges.length > 0}
        <div class="swap-editor__section-label">{m().layout.swapLost}</div>
        {#each localState.lostEdges as edge (edge.id)}
          <div class="swap-editor__info-row">{lostPort(edge)}</div>
        {/each}
      {/if}

      <!-- Config section -->
      {#if localState.configMappings.length > 0}
        <div
          class="swap-editor__section-heading"
          class:swap-editor__section-heading--spaced={connectionCount > 0}
        >
          <Icon icon="heroicons:cog-6-tooth" />
          {m().swap.configHeading}
        </div>
        <p class="swap-editor__help">
          <strong>{m().swap.carryOver}</strong>
          {m().swap.carryOverHelp}
          <strong>{m().swap.useDefault}</strong>
          {m().swap.useDefaultHelp}
        </p>

        {#each localState.configMappings as mapping (mapping.key)}
          <ConfigMappingRow {mapping} onToggle={handleConfigToggle} />
        {/each}
      {/if}

      {@render dynamicPortNote()}
    </div>
  {/if}

  <!-- Warning banner -->
  {#if hasDataLoss}
    <div class="swap-editor__warning" role="alert">
      <Icon icon="heroicons:exclamation-triangle" />
      <span>{m().swap.lost({ n: droppedCount })}</span>
    </div>
  {/if}

  {#if error}
    <div class="swap-editor__warning" role="alert">
      <Icon icon="heroicons:exclamation-triangle" />
      <span>{m().layout.swapRefused({ error })}</span>
    </div>
  {/if}

  <!-- Actions -->
  <div class="swap-editor__actions">
    <button class="swap-editor__btn swap-editor__btn--cancel" onclick={onCancel} type="button">
      {m().swap.cancel}
    </button>
    <button
      class="swap-editor__btn swap-editor__btn--confirm"
      class:swap-editor__btn--danger={hasDataLoss}
      onclick={handleConfirm}
      type="button"
      aria-label={hasDataLoss ? m().swap.swapAnyway({ n: droppedCount }) : m().swap.confirm}
    >
      {hasDataLoss ? m().swap.confirmWithLoss : m().swap.confirm}
    </button>
  </div>
</div>

<style>
  .swap-editor {
    height: 100%;
    display: flex;
    flex-direction: column;
    background-color: var(--fd-background);
  }

  .swap-editor__header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.875rem 1rem;
    border-bottom: 1px solid var(--fd-border);
    background-color: var(--fd-muted);
    flex-shrink: 0;
  }

  .swap-editor__back {
    background: none;
    border: none;
    cursor: pointer;
    color: var(--fd-muted-foreground);
    padding: 0.25rem;
    border-radius: var(--fd-radius-sm);
    display: flex;
    align-items: center;
    transition:
      color var(--fd-transition-fast),
      background-color var(--fd-transition-fast);
  }

  .swap-editor__back:hover {
    color: var(--fd-foreground);
    background-color: var(--fd-subtle);
  }

  .swap-editor__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--fd-foreground);
  }

  .swap-editor__summary {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--fd-border);
    background-color: var(--fd-muted);
    flex-shrink: 0;
    color: var(--fd-muted-foreground);
  }

  .swap-editor__node-info {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }

  .swap-editor__label {
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    font-weight: 600;
  }

  .swap-editor__node-name {
    font-size: var(--fd-text-sm);
    font-weight: 500;
    color: var(--fd-foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .swap-editor__node-target {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }

  .swap-editor__node-icon {
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 0.25rem;
    background: color-mix(
      in srgb,
      var(--_icon-color) var(--fd-node-icon-bg-opacity, 15%),
      transparent
    );
    color: var(--fd-node-icon);
    font-size: 0.5rem;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .swap-editor__content {
    flex: 1;
    overflow-y: auto;
    padding: var(--fd-space-md);
    scrollbar-width: thin;
    scrollbar-color: var(--fd-scrollbar-thumb) var(--fd-scrollbar-track);
  }

  .swap-editor__section-heading {
    display: flex;
    align-items: center;
    gap: var(--fd-space-xs);
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--fd-foreground);
    padding: var(--fd-space-xs) 0;
    border-bottom: 1px solid var(--fd-border);
    margin-bottom: var(--fd-space-xs);
  }

  .swap-editor__section-heading :global(svg) {
    width: 1rem;
    height: 1rem;
    color: var(--fd-muted-foreground);
  }

  .swap-editor__section-heading--spaced {
    margin-top: var(--fd-space-md);
    padding-top: var(--fd-space-md);
    border-top: 1px solid var(--fd-border-muted);
  }

  .swap-editor__help {
    margin: 0 0 var(--fd-space-xs);
    font-size: var(--fd-text-xs);
    line-height: 1.5;
    color: var(--fd-muted-foreground);
  }

  .swap-editor__help strong {
    color: var(--fd-foreground);
    font-weight: 600;
  }

  .swap-editor__section-label {
    font-size: var(--fd-text-xs);
    font-weight: 600;
    color: var(--fd-muted-foreground);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: var(--fd-space-xs) 0 var(--fd-space-3xs);
    margin-bottom: var(--fd-space-3xs);
  }

  .swap-editor__section-label:first-child {
    padding-top: 0;
  }

  .swap-editor__info-row {
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
    font-style: italic;
    padding: var(--fd-space-xs) 0;
    border-top: 1px solid var(--fd-border-muted);
    margin-top: var(--fd-space-xs);
  }

  .swap-editor__trivial {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--fd-space-3xs);
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-sm);
    padding: var(--fd-space-2xl);
  }

  .swap-editor__trivial p {
    margin: 0;
  }

  .swap-editor__warning {
    display: flex;
    align-items: center;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-xs) var(--fd-space-md);
    background-color: color-mix(in srgb, var(--fd-warning) 8%, transparent);
    border-top: 1px solid color-mix(in srgb, var(--fd-warning) 25%, transparent);
    color: var(--fd-warning);
    font-size: var(--fd-text-xs);
    font-weight: 500;
    flex-shrink: 0;
  }

  .swap-editor__actions {
    display: flex;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-md);
    border-top: 1px solid var(--fd-border-muted);
    flex-shrink: 0;
  }

  .swap-editor__btn {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.625rem var(--fd-space-md);
    border-radius: var(--fd-radius-lg);
    font-size: var(--fd-text-sm);
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    border: 1px solid transparent;
    transition: all var(--fd-transition-normal);
  }

  .swap-editor__btn--cancel {
    background-color: var(--fd-background);
    border-color: var(--fd-border);
    color: var(--fd-foreground);
    box-shadow: var(--fd-shadow-sm);
  }

  .swap-editor__btn--cancel:hover {
    background-color: var(--fd-muted);
    border-color: var(--fd-border-strong);
  }

  .swap-editor__btn--confirm {
    background: linear-gradient(135deg, var(--fd-primary) 0%, var(--fd-primary-hover) 100%);
    color: var(--fd-primary-foreground);
    box-shadow:
      0 2px 8px rgba(59, 130, 246, 0.25),
      inset 0 1px 0 rgba(255, 255, 255, 0.1);
  }

  .swap-editor__btn--confirm:hover {
    background: linear-gradient(135deg, var(--fd-primary-hover) 0%, var(--fd-primary) 100%);
    box-shadow:
      0 4px 12px rgba(59, 130, 246, 0.35),
      inset 0 1px 0 rgba(255, 255, 255, 0.15);
    transform: translateY(-1px);
  }

  .swap-editor__btn--confirm:active {
    transform: translateY(0);
  }

  .swap-editor__btn--danger {
    background: linear-gradient(
      135deg,
      var(--fd-error) 0%,
      var(--fd-error-hover, var(--fd-error)) 100%
    );
    color: var(--fd-error-foreground);
    box-shadow:
      0 2px 8px color-mix(in srgb, var(--fd-error) 30%, transparent),
      inset 0 1px 0 rgba(255, 255, 255, 0.1);
  }

  .swap-editor__btn--danger:hover {
    box-shadow:
      0 4px 12px color-mix(in srgb, var(--fd-error) 40%, transparent),
      inset 0 1px 0 rgba(255, 255, 255, 0.15);
    transform: translateY(-1px);
  }

  .swap-editor__btn--danger:active {
    transform: translateY(0);
  }
</style>
