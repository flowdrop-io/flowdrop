/**
 * Svelte action that relocates an element to `document.body` (or another
 * target) for its lifetime, then removes it on destroy.
 *
 * Modals and overlays use `position: fixed` expecting the viewport as their
 * containing block. When any ancestor establishes a containing block — via
 * `transform`, `filter`, `backdrop-filter`, `will-change`, `contain`, etc. —
 * `fixed` resolves against that ancestor instead, causing clipping and
 * mis-centering. Portalling the node to `document.body` sidesteps this by
 * escaping those ancestors entirely.
 *
 * The node leaves `.flowdrop-root`, so it takes the editor's skin scope with
 * it: `data-fd-scope` is copied from the nearest scoped ancestor (read before
 * the move) and the node gets the `flowdrop-portal` class, which the base
 * stylesheet treats as a FlowDrop root. It also gets `data-theme` (the editor's
 * resolved colour scheme, via the `themeScope` action), since that no longer
 * sits on <html>.
 *
 * It keeps the font of the page around the editor, in `--fd-portal-font` (read by the base stylesheet).
 *
 * Outside an editor, inside a `.flowdrop-scope` element (a host page's wrapper
 * around the `ui` components, or a library component such as SettingsPanel),
 * the node gets the `flowdrop-scope` class, so skin rules keyed on that class
 * still match it. If the nearest such element that sets `data-theme` exists, the
 * node follows its `data-theme`; otherwise it follows the store.
 *
 * Usage: `<div use:portal>…</div>` or `<div use:portal={targetElement}>…</div>`.
 * No-op during SSR (no `document`).
 */
import { readPageFont } from './pageFont.js';
import { themeScope } from './themeScope.svelte.js';

/** Attribute that scopes one editor's skin (on `.flowdrop-root`, copied onto overlays). */
export const SCOPE_ATTR = 'data-fd-scope';
export const PORTAL_CLASS = 'flowdrop-portal';
/** The wrapper a host page puts around `ui` components (carries the skin and `data-theme`). */
const HOST_SCOPE_CLASS = 'flowdrop-scope';

/**
 * Give an overlay on <body> the font of the page around its editor. The skin's own font is not
 * copied: its rule reaches the overlay by the scope and wins, also when the theme changes later.
 * Without an editor, or on a page that sets no font, nothing is set, and the overlay has the
 * system font.
 */
export function carryFont(from: Element | null | undefined, overlay: HTMLElement): void {
  // Opened from an overlay, which is on <body> already: it has the font to pass on.
  const parent = from?.parentElement?.closest<HTMLElement>(`.${PORTAL_CLASS}`);
  const editor =
    from?.closest<HTMLElement>(`[${SCOPE_ATTR}]`) ??
    from?.closest<HTMLElement>('.flowdrop-workflow-editor') ??
    null;
  const font = parent
    ? parent.style.getPropertyValue('--fd-portal-font')
    : editor
      ? readPageFont(editor)
      : '';
  if (font) overlay.style.setProperty('--fd-portal-font', font);
}

export function portal(node: HTMLElement, target: HTMLElement | undefined = undefined) {
  // Read before the move, while the node still sits inside its ancestors.
  const editorScope = node.closest(`[${SCOPE_ATTR}]`);
  // Any `.flowdrop-scope` ancestor gives the overlay the class (and so the
  // host's skin). Only one that sets `data-theme` decides the colour scheme:
  // the library's own standalone components (SettingsPanel, SchemaForm,
  // PlaygroundSurface, …) carry the class without one and follow the store.
  const inHostScope = editorScope === null && node.closest(`.${HOST_SCOPE_CLASS}`) !== null;
  const hostScope = inHostScope
    ? node.closest<HTMLElement>(`.${HOST_SCOPE_CLASS}[data-theme]`)
    : null;

  carryFont(node, node);

  // The colour scheme is `data-theme` on the editor scope, not on <html>, so
  // an overlay on <body> gets its own (kept in step with the store). In a host
  // wrapper it is copied from the wrapper instead, and follows its changes.
  let theme: { destroy(): void };
  if (hostScope) {
    const copy = (): void => {
      const value = hostScope.getAttribute('data-theme');
      if (value === null) node.removeAttribute('data-theme');
      else node.setAttribute('data-theme', value);
    };
    copy();
    const observer = new MutationObserver(copy);
    observer.observe(hostScope, { attributes: true, attributeFilter: ['data-theme'] });
    theme = {
      destroy() {
        observer.disconnect();
        node.removeAttribute('data-theme');
      }
    };
  } else {
    theme = themeScope(node);
  }
  let host: HTMLElement | null = null;
  // Remembered across updates: after the first move the node no longer has the
  // editor as an ancestor to look the scope up on.
  let scope: string | null = null;

  function mount(to: HTMLElement | undefined) {
    if (typeof document === 'undefined') return;
    scope ??= editorScope?.getAttribute(SCOPE_ATTR) ?? null;
    host = to ?? document.body;
    host.appendChild(node);
    node.classList.add(PORTAL_CLASS);
    if (scope !== null) node.setAttribute(SCOPE_ATTR, scope);
    if (inHostScope) node.classList.add(HOST_SCOPE_CLASS);
  }

  mount(target);

  return {
    update(nextTarget: HTMLElement | undefined) {
      mount(nextTarget);
    },
    destroy() {
      theme.destroy();
      if (node.parentNode) {
        node.parentNode.removeChild(node);
      }
    }
  };
}
