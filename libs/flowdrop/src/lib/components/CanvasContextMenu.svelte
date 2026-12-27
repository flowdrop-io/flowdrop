<!--
  @component
  The right-click menu of the canvas (also Shift+F10). It draws entries that are already resolved
  (see `editor/contextMenu.ts`) as an ARIA menu at the pointer, kept inside the window.

  It is a manual popover, so it sits above everything and no parent can clip it. For that reason it uses
  window coordinates. It closes on a click elsewhere, wheel, window blur, Escape, and after an entry runs.

  **Use it for** actions on a node, a selection or the empty canvas.
  **Not for** menus that hang off a button (use the `Menu` primitive).
-->

<script lang="ts" module>
  import type { ContextMenuEntry } from '../editor/contextMenu.js';

  /** What the editor's own menus may add to an entry. */
  export type CanvasMenuEntry = ContextMenuEntry & {
    /** A separator's heading over the entries after it. */
    heading?: string;
    /** Muted second line. */
    hint?: string;
    /** What choosing the entry does, at its end: "Add", "Remove". */
    action?: string;
    /** Drawn quieter; still to be chosen. */
    dimmed?: boolean;
    /** One of a choice: whether it is the current one, which gets a tick. */
    checked?: boolean;
  };

  /** Do what a chosen entry that carries its own `run` says. */
  export function runEntry(entry: ContextMenuEntry): void {
    if ('run' in entry) (entry.run as () => void)();
  }
</script>

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { on } from 'svelte/events';
  import Icon from '../icons/Icon.svelte';
  import { m } from '$lib/messages/index.js';
  import { isSeparator } from '../editor/contextMenu.js';

  interface Props {
    /** Resolved entries (separators already cleaned). */
    entries: CanvasMenuEntry[];
    /** A heading that also names the menu, for a menu that asks something. */
    title?: string;
    /** What the menu is for, as its name, when there is no heading to give one. */
    label?: string;
    /** Left edge of the menu, in viewport (client) px. */
    x: number;
    /** Top edge of the menu, in viewport (client) px. */
    y: number;
    /** Run an entry. The menu closes afterwards. */
    onselect: (entry: ContextMenuEntry) => void;
    /** Close without running anything. */
    onclose: () => void;
    /** The button that opened the menu: a press on it is left to it, to close the menu again. */
    anchor?: Element;
  }

  const { entries, title, label, x, y, onselect, onclose, anchor }: Props = $props();

  /** The icon column exists only when some entry has an icon. */
  const hasIcons = $derived(
    entries.some((e) => !isSeparator(e) && (e.icon || e.checked !== undefined))
  );

  let menuEl: HTMLDivElement | undefined = $state();

  /** Element that had focus when the menu opened; focus returns there on keyboard close. */
  let previouslyFocused: HTMLElement | SVGElement | null = null;

  /** What the arrows reach: every entry to choose, and a refused one that says why. */
  const CHOOSABLE = '[role^="menuitem"]:not([aria-disabled="true"])';
  const REACHABLE = `${CHOOSABLE}, [data-reason]`;

  function items(): HTMLButtonElement[] {
    return Array.from(menuEl?.querySelectorAll<HTMLButtonElement>(REACHABLE) ?? []);
  }

  function restoreFocus(): void {
    if (previouslyFocused && previouslyFocused.isConnected) {
      previouslyFocused.focus({ preventScroll: true });
    }
  }

  function closeAndRestore(): void {
    onclose();
    restoreFocus();
  }

  function run(entry: ContextMenuEntry): void {
    if (isSeparator(entry) || entry.disabled) return;
    onselect(entry);
    restoreFocus();
  }

  /**
   * Opening, once per menu: remember the focus to return to, show the
   * popover, focus the first item and wire the dismissals a manual popover
   * does not do itself.
   */
  const open: Attachment<HTMLDivElement> = (el) => {
    // A wire on the canvas is an SVG element.
    const active = document.activeElement;
    previouslyFocused =
      active instanceof HTMLElement || active instanceof SVGElement ? active : null;
    // Optional: jsdom has no Popover API.
    el.showPopover?.();
    // With nothing to choose the menu itself takes the focus, so Escape still closes it.
    (
      el.querySelector<HTMLElement>(CHOOSABLE) ??
      el.querySelector<HTMLElement>('[data-reason]') ??
      el
    ).focus({ preventScroll: true });

    const removers = [
      on(
        window,
        'pointerdown',
        (event) => {
          const target = event.target;
          if (target instanceof Node && (el.contains(target) || anchor?.contains(target))) return;
          onclose();
        },
        { capture: true }
      ),
      // A long menu scrolls; a wheel anywhere else is a zoom or a pan.
      on(
        window,
        'wheel',
        (event) => {
          if (!(event.target instanceof Node && el.contains(event.target))) onclose();
        },
        { capture: true, passive: true }
      ),
      on(window, 'blur', () => onclose())
    ];
    return () => removers.forEach((remove) => remove());
  };

  /**
   * Placement, again whenever the requested position changes: slide back
   * inside the viewport rather than flipping. The popover is showing by now
   * (see `open`), so it can be measured. Written to the style directly: the
   * position is a measurement result, not state anything else reads.
   */
  const place: Attachment<HTMLDivElement> = (el) => {
    el.style.left = `${Math.max(0, Math.min(x, window.innerWidth - el.offsetWidth))}px`;
    el.style.top = `${Math.max(0, Math.min(y, window.innerHeight - el.offsetHeight))}px`;
  };

  function handleKeydown(event: KeyboardEvent): void {
    // A key still held from opening the menu chooses nothing.
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();

    const list = items();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        list[(index + 1) % list.length]?.focus();
        break;
      case 'ArrowUp':
        event.preventDefault();
        list[(index - 1 + list.length) % list.length]?.focus();
        break;
      case 'Home':
        event.preventDefault();
        list[0]?.focus();
        break;
      case 'End':
        event.preventDefault();
        list[list.length - 1]?.focus();
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closeAndRestore();
        break;
      case 'Tab':
        event.preventDefault();
        closeAndRestore();
        break;
      // Enter and Space activate the focused button natively (click).
      default:
        break;
    }
    // Keep menu keys away from the canvas (arrow keys would nudge the node, Backspace would delete it).
    event.stopPropagation();
  }
</script>

<div
  bind:this={menuEl}
  popover="manual"
  class="canvas-context-menu nodrag nopan nowheel"
  role="menu"
  tabindex="-1"
  aria-label={title ?? label ?? m().contextMenu.menuLabel}
  onkeydown={handleKeydown}
  {@attach open}
  {@attach place}
  oncontextmenu={(event) => event.preventDefault()}
>
  {#if title}
    <div class="canvas-context-menu__heading" role="presentation">{title}</div>
  {/if}
  {#each entries as entry (entry.id)}
    {#if isSeparator(entry)}
      <div class="canvas-context-menu__separator" role="separator"></div>
      {#if entry.heading}
        <div class="canvas-context-menu__heading" role="presentation">{entry.heading}</div>
      {/if}
    {:else}
      <button
        type="button"
        class="canvas-context-menu__item"
        class:canvas-context-menu__item--danger={entry.danger}
        class:canvas-context-menu__item--dimmed={entry.dimmed}
        role={entry.checked === undefined ? 'menuitem' : 'menuitemradio'}
        aria-checked={entry.checked}
        tabindex="-1"
        aria-disabled={entry.disabled ? 'true' : undefined}
        data-reason={entry.disabled && entry.hint ? true : undefined}
        onclick={() => run(entry)}
      >
        {#if hasIcons}
          <span class="canvas-context-menu__icon" aria-hidden="true">
            {#if entry.checked}
              <Icon icon="mdi:check" />
            {:else if entry.icon}
              <Icon icon={entry.icon} />
            {/if}
          </span>
        {/if}
        <span class="canvas-context-menu__label">
          {entry.label}
          {#if entry.hint}
            <span class="canvas-context-menu__hint">{entry.hint}</span>
          {/if}
        </span>
        {#if entry.action}
          <span class="canvas-context-menu__action">{entry.action}</span>
        {/if}
        {#if entry.shortcut}
          <kbd class="canvas-context-menu__shortcut" aria-hidden="true">{entry.shortcut}</kbd>
        {/if}
      </button>
    {/if}
  {/each}
</div>

<style>
  .canvas-context-menu {
    /* Reset the popover user-agent styles: it is placed by the script, in the viewport. */
    position: fixed;
    inset: auto;
    margin: 0;
    min-width: 11rem;
    max-width: 18rem;
    max-height: min(70vh, 30rem);
    overflow-y: auto;
    padding: 0.25rem;
    background-color: var(--fd-background);
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-menu-radius);
    box-shadow: var(--fd-menu-shadow);
    color: var(--fd-foreground);
    font-size: var(--fd-text-sm);
    outline: none;
  }

  .canvas-context-menu__item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.375rem 0.5rem;
    min-height: var(--fd-menu-item-height);
    border: none;
    border-radius: var(--fd-menu-item-radius);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--fd-transition-fast);
  }

  .canvas-context-menu__item:hover,
  .canvas-context-menu__item:focus-visible {
    background-color: var(--fd-subtle);
    outline: none;
  }

  .canvas-context-menu__item[aria-disabled='true'] {
    color: var(--fd-muted-foreground);
    cursor: not-allowed;
    opacity: 0.6;
  }

  .canvas-context-menu__item[aria-disabled='true']:hover {
    background: none;
  }

  .canvas-context-menu__icon {
    display: inline-flex;
    width: 1rem;
    flex-shrink: 0;
    color: var(--fd-muted-foreground);
  }

  .canvas-context-menu__label {
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* A key glyph (⌫ ↵), not a word and not a chip. */
  .canvas-context-menu__shortcut {
    margin-left: var(--fd-space-md);
    color: var(--fd-muted-foreground);
    font-family: inherit;
    font-size: var(--fd-text-xs);
    line-height: 1;
  }

  /* Destructive entry: danger tone on the label and icon, a faint danger fill on hover. */
  .canvas-context-menu__item--danger,
  .canvas-context-menu__item--danger .canvas-context-menu__icon {
    color: var(--fd-error);
  }

  .canvas-context-menu__item--danger:hover,
  .canvas-context-menu__item--danger:focus-visible {
    background-color: var(--fd-error-muted);
  }

  /* A reason is read whole, so it wraps. */
  .canvas-context-menu__hint {
    display: block;
    white-space: normal;
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-xs);
  }

  .canvas-context-menu__action {
    flex-shrink: 0;
    margin-left: var(--fd-space-md);
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-xs);
  }

  .canvas-context-menu__item--dimmed .canvas-context-menu__label {
    color: var(--fd-muted-foreground);
  }

  .canvas-context-menu__heading {
    padding: var(--fd-space-2xs) 0.5rem;
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-xs);
    font-weight: 600;
  }

  .canvas-context-menu__separator {
    height: 1px;
    margin: 0.25rem 0.25rem;
    background-color: var(--fd-border-muted);
  }

  /* Backgrounds are dropped there, so the focused entry needs a line around it. */
  @media (forced-colors: active) {
    .canvas-context-menu__item:focus-visible {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }

    .canvas-context-menu__item[aria-disabled='true'] {
      color: GrayText;
    }
  }
</style>
