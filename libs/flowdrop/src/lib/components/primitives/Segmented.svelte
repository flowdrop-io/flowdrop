<!--
  @component
  Segmented: a switch that picks one option, for example Edit | Test.

  `role="radiogroup"` with `role="radio"` items. Tab enters on the selected option; Left/Right
  (or Up/Down) move and select; Home/End jump to the ends. A disabled option takes focus,
  so its name and title are read out, but is not selected.

  **Segmented, Tabs or Toolbar?** Use Segmented to switch a MODE (Edit | Test). Use `Tabs` to
  switch a VIEW of the same content (Form | JSON | Steps). Use `Toolbar` to group several
  different controls so arrow keys move between them.

  `float` draws the switch as its own floating control, as in the canvas toolbar.

  Exported from `@flowdrop/flowdrop/ui`.
-->

<script lang="ts">
  import Icon from '../../icons/ControlIcon.svelte';

  export interface SegmentedOption {
    /** Value written to `value` when chosen */
    value: string;
    /** Visible label */
    label: string;
    /** Optional Iconify icon name, e.g. `mdi:pencil` */
    icon?: string;
    /** Tooltip text */
    title?: string;
    /** Cannot be chosen; `title` should say why */
    disabled?: boolean;
  }

  interface Props {
    /** Options, in order */
    options: SegmentedOption[];
    /** Selected option value (bindable) */
    value?: string;
    /** Called with the new value after the user changes the selection */
    onchange?: (value: string) => void;
    /** Height: `sm` = 24, `md` = 28 */
    size?: 'sm' | 'md';
    /** Accessible name of the group */
    ariaLabel: string;
    /**
     * Float: the switch is itself a floating control (surface, rule and float
     * elevation), as in the canvas toolbar. Look comes from `--fd-toolbar-segmented-*`.
     */
    float?: boolean;
    /** Extra classes appended to the root */
    class?: string;
  }

  let {
    options,
    value = $bindable(),
    onchange,
    size = 'md',
    ariaLabel,
    float = false,
    class: className = ''
  }: Props = $props();

  let buttons: HTMLButtonElement[] = $state([]);

  // The tab stop: the selected option, or the first when nothing is selected.
  const tabStop = $derived(
    options.some((o) => o.value === value) ? value : (options[0]?.value ?? undefined)
  );

  function select(index: number, focus: boolean): void {
    const next = options[index];
    if (!next || next.disabled) return;
    if (next.value !== value) {
      value = next.value;
      onchange?.(next.value);
    }
    if (focus) buttons[index]?.focus();
  }

  function onkeydown(event: KeyboardEvent, index: number): void {
    const last = options.length - 1;
    let target: number | null = null;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        target = index === last ? 0 : index + 1;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        target = index === 0 ? last : index - 1;
        break;
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = last;
        break;
    }
    if (target === null) return;
    event.preventDefault();
    // Focus only on a disabled option: a screen reader then reads why it is.
    if (options[target]?.disabled) buttons[target]?.focus();
    else select(target, true);
  }
</script>

<div
  class="flowdrop-ui-segmented flowdrop-ui-segmented--{size} {className}"
  class:flowdrop-ui-segmented--float={float}
  role="radiogroup"
  aria-label={ariaLabel}
>
  {#each options as option, index (option.value)}
    <button
      bind:this={buttons[index]}
      type="button"
      role="radio"
      class="flowdrop-ui-segmented__item"
      class:flowdrop-ui-segmented__item--selected={option.value === value}
      aria-checked={option.value === value}
      tabindex={option.value === tabStop ? 0 : -1}
      title={option.title}
      aria-disabled={option.disabled ? 'true' : undefined}
      onclick={() => select(index, false)}
      onkeydown={(e) => onkeydown(e, index)}
    >
      {#if option.icon}
        <Icon icon={option.icon} aria-hidden="true" />
      {/if}
      <span>{option.label}</span>
    </button>
  {/each}
</div>

<style>
  .flowdrop-ui-segmented {
    display: inline-flex;
    align-items: stretch;
    box-sizing: border-box;
    padding: var(--fd-space-3xs);
    gap: var(--fd-space-3xs);
    background-color: var(--fd-muted);
    border: 1px solid var(--fd-border-muted);
    border-radius: var(--fd-control-radius);
  }

  .flowdrop-ui-segmented__item {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--fd-space-2xs);
    border: 0;
    border-radius: var(--fd-radius-md);
    background: transparent;
    color: var(--fd-muted-foreground);
    font-family: inherit;
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color var(--fd-transition-fast),
      color var(--fd-transition-fast);
  }

  .flowdrop-ui-segmented--md .flowdrop-ui-segmented__item {
    /* Control height minus the container padding and border */
    height: calc(var(--fd-control-md) - var(--fd-space-2xs) - 2px);
    padding: 0 var(--fd-space-md);
    font-size: var(--fd-text-sm);
  }

  .flowdrop-ui-segmented--sm .flowdrop-ui-segmented__item {
    height: calc(var(--fd-control-sm) - var(--fd-space-2xs) - 2px);
    padding: 0 var(--fd-space-xs);
    font-size: var(--fd-text-xs);
  }

  /* Floating switch: a surface of its own over the canvas. */
  .flowdrop-ui-segmented--float {
    padding: 2px;
    gap: 2px;
    background-color: var(--fd-toolbar-segmented-bg);
    border-color: var(--fd-toolbar-segmented-border);
    border-radius: var(--fd-toolbar-segmented-radius);
    box-shadow: var(--fd-elevation-float);
  }
  .flowdrop-ui-segmented--float .flowdrop-ui-segmented__item {
    border-radius: var(--fd-toolbar-segment-radius);
  }
  .flowdrop-ui-segmented--float.flowdrop-ui-segmented--md .flowdrop-ui-segmented__item {
    /* The switch is one canvas control tall: 2px padding and a 1px border each side */
    height: calc(var(--fd-canvas-control) - 6px);
  }

  .flowdrop-ui-segmented__item:hover:not(
      .flowdrop-ui-segmented__item--selected,
      [aria-disabled='true']
    ) {
    color: var(--fd-foreground);
  }

  .flowdrop-ui-segmented__item[aria-disabled='true'] {
    cursor: default;
    opacity: 0.5;
  }

  .flowdrop-ui-segmented__item--selected {
    background-color: var(--fd-background);
    color: var(--fd-foreground);
    box-shadow: var(--fd-shadow-sm);
  }
  .flowdrop-ui-segmented--float .flowdrop-ui-segmented__item--selected {
    background-color: var(--fd-toolbar-segmented-selected-bg);
    color: var(--fd-toolbar-segmented-selected-fg);
    box-shadow: var(--fd-toolbar-segmented-selected-shadow);
  }
</style>
