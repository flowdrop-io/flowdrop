<!--
  @component
  ActionLink: an action that may act or go somewhere, with the same look either way.

  With an `onclick` it is a real `<button type="button">`: the handler runs first, then the
  browser is sent to `href` unless the handler called `preventDefault()` (for the button, `''`
  and `'#'` go nowhere). Without an `onclick` it is a plain `<a href>` and the browser follows
  `href` itself, whatever it is. `external` opens `href` in a
  new tab with `noopener noreferrer`, as a link (`target="_blank"`) or from the button.
  `disabled` is announced with `aria-disabled` and never uses the `disabled` attribute, so the
  element stays focusable; a disabled one runs nothing and follows nothing.

  The primitive owns only the button reset and the disabled look. Colours, sizes and spacing
  come from the caller's `class`, so the button and the link look identical.

  **Use it for** a toolbar or navbar action where the host decides per action whether it acts
  or navigates (Save, Export, Open dashboard).
  **Not for** a plain labelled action; use `Button`. For a link inside text use `<a>`.

  Exported from `@flowdrop/flowdrop/ui`.
-->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props
    extends Omit<
      HTMLAttributes<HTMLElement>,
      | 'children'
      | 'class'
      | 'title'
      | 'onclick'
      | 'aria-label'
      | 'aria-disabled'
      | 'href'
      | 'target'
      | 'rel'
      | 'type'
    > {
    /** Destination. A button follows it after its handler, unless prevented (`''` and `'#'` go nowhere); a link is followed by the browser */
    href: string;
    /** Click handler; its presence makes the element a button */
    onclick?: (event: MouseEvent) => void;
    /** Shown but unusable: `aria-disabled`, dimmed, runs nothing, follows nothing */
    disabled?: boolean;
    /** Open `href` in a new tab with `noopener noreferrer` */
    external?: boolean;
    /** Classes that style the element (colours, size, spacing) */
    class?: string;
    /** Accessible name; it should start with the visible label */
    ariaLabel?: string;
    /** Tooltip text */
    title?: string;
    /** The visible content */
    children: Snippet;
  }

  let {
    href,
    onclick,
    disabled = false,
    external = false,
    class: className = '',
    ariaLabel,
    title,
    children,
    ...rest
  }: Props = $props();

  function handleClick(event: MouseEvent): void {
    if (disabled) {
      event.preventDefault();
      return;
    }
    onclick?.(event);
    if (!onclick || event.defaultPrevented || !href || href === '#') return;
    if (external) window.open(href, '_blank', 'noopener,noreferrer');
    else window.location.assign(href);
  }
</script>

{#if onclick}
  <button
    {...rest}
    type="button"
    class="flowdrop-ui-action-link {className}"
    {title}
    aria-label={ariaLabel}
    aria-disabled={disabled ? 'true' : undefined}
    onclick={handleClick}
  >
    {@render children()}
  </button>
{:else}
  <a
    {...rest}
    {href}
    class="flowdrop-ui-action-link {className}"
    {title}
    aria-label={ariaLabel}
    aria-disabled={disabled ? 'true' : undefined}
    target={external ? '_blank' : undefined}
    rel={external ? 'noopener noreferrer' : undefined}
    onclick={handleClick}
  >
    {@render children()}
  </a>
{/if}

<style>
  button.flowdrop-ui-action-link {
    appearance: none;
    margin: 0;
    font-family: inherit;
    line-height: inherit;
    text-align: inherit;
    cursor: pointer;
  }

  .flowdrop-ui-action-link[aria-disabled='true'] {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
