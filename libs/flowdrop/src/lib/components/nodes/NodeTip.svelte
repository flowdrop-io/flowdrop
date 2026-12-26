<!--
  @component
  The tooltip and popover of a node card: a port's name, type and help, or the full title and
  description of the node.

  It is portalled to `<body>` and placed from the anchor's screen rectangle, so it keeps its
  size at any canvas zoom and is never clipped by the node or the canvas transform.

  `tip` is an inverted chip for short port help. `pop` is a surface with a rule, for the node
  description. `hint` is a `tip` for words that follow the pointer: it stays on one line and
  goes to the other side of the pointer near an edge of the window. Its anchor is where the
  words start, `POINTER_GAP` right of the pointer.

  **Use it for** help that must stay readable while the canvas is scaled.
  **Not for** ordinary controls; use the primitives' own tooltips.
-->

<script lang="ts">
  import { portal } from '../../utils/portal.js';

  interface Props {
    /** The anchor's rectangle on screen. */
    anchor: DOMRect;
    /** Which end of the anchor the tip lines up with. */
    align?: 'start' | 'end';
    variant?: 'tip' | 'pop' | 'hint';
    title: string;
    /** Mono text next to the title (a type, or "kind · id"). */
    code?: string;
    body?: string;
    note?: string;
  }

  let { anchor, align = 'start', variant = 'tip', title, code, body, note }: Props = $props();

  /** How far right of the pointer a hint's anchor is, and the air it keeps to an edge. */
  const POINTER_GAP = 14;
  const EDGE = 8;

  let width = $state(0);
  let height = $state(0);

  const hint = $derived(variant === 'hint');
  const flipped = $derived(
    hint && anchor.left + width > document.documentElement.clientWidth - EDGE
  );
  const raised = $derived(
    hint && anchor.bottom + EDGE + height > document.documentElement.clientHeight - EDGE
  );

  // End-aligned tips are placed from the right edge: `left` plus a -100%
  // translate let the box shrink to the space right of the anchor first.
  const left = $derived(
    align !== 'start' ? undefined : flipped ? anchor.left - 2 * POINTER_GAP - width : anchor.left
  );
  const right = $derived(
    align === 'end' ? document.documentElement.clientWidth - anchor.right : undefined
  );
</script>

<div
  use:portal
  class="fd-node-tip fd-node-tip--{variant}"
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  style:left={left === undefined ? undefined : `${left}px`}
  style:right={right === undefined ? undefined : `${right}px`}
  style:top="{raised ? anchor.top - 2 * EDGE - height : anchor.bottom + EDGE}px"
  role="tooltip"
>
  <div class="fd-node-tip__head">
    <b>{title}</b>
    {#if code}<code>{code}</code>{/if}
  </div>
  {#if body}<div class="fd-node-tip__body">{body}</div>{/if}
  {#if note}<small>{note}</small>{/if}
</div>

<style>
  .fd-node-tip {
    position: fixed;
    z-index: 1000;
    max-width: 260px;
    padding: var(--fd-space-xs) var(--fd-space-md);
    border-radius: var(--fd-radius-md);
    box-shadow: var(--fd-shadow-lg);
    font-size: var(--fd-text-meta);
    line-height: 1.45;
    pointer-events: none;
    background: var(--fd-foreground);
    color: var(--fd-background);
  }

  .fd-node-tip--hint {
    /* Over the card's own tip, which may open under the pointer during a drag. */
    z-index: 1001;
    max-width: min(420px, calc(100vw - 16px));
    white-space: nowrap;
  }

  .fd-node-tip--hint .fd-node-tip__head {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fd-node-tip--pop {
    max-width: 300px;
    padding: var(--fd-space-md);
    background: var(--fd-card);
    color: var(--fd-foreground);
    border: 1px solid var(--fd-border);
  }

  .fd-node-tip b {
    font-weight: 600;
  }

  .fd-node-tip code {
    margin-left: var(--fd-space-xs);
    font-family: var(--fd-font-mono);
    font-size: var(--fd-text-meta);
    opacity: 0.7;
  }

  .fd-node-tip--pop code {
    display: block;
    margin: 0;
  }

  .fd-node-tip__body {
    margin-top: var(--fd-space-3xs, 2px);
  }

  .fd-node-tip small {
    display: block;
    margin-top: var(--fd-space-2xs);
    font-size: var(--fd-text-meta);
    opacity: 0.7;
  }
</style>
