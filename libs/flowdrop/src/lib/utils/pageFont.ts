/**
 * The font of the page around an editor, for themes that name none.
 *
 * A page that sets no font at all has the browser's default, a serif, which nobody chose. CSS
 * cannot tell that from a chosen font, so it is compared here, and the editor then has
 * `--fd-font-sans` instead (base.css).
 */

/** On an editor's root when the page around it sets no font. Read by base.css. */
export const NO_PAGE_FONT_ATTR = 'data-fd-no-page-font';

/**
 * Marks an editor's root when the page around it sets no font, and answers the page's font
 * (`''` when it sets none). A page that chose the very font of the browser's default counts as none.
 */
export function readPageFont(root: HTMLElement): string {
  const node = root.getRootNode();
  const page = root.parentElement ?? (node instanceof ShadowRoot ? node.host : null);
  if (!page || !root.isConnected) return '';
  // In our own root, so that nothing in the host's page changes.
  const probe = document.createElement('span');
  probe.style.cssText = 'font-family: initial; display: none';
  root.appendChild(probe);
  const browserDefault = getComputedStyle(probe).fontFamily;
  probe.remove();
  const font = getComputedStyle(page).fontFamily;
  const chosen = font === browserDefault ? '' : font;
  root.toggleAttribute(NO_PAGE_FONT_ATTR, chosen === '');
  return chosen;
}

/**
 * Svelte action for an editor's root. The font is read again when a stylesheet or the page has
 * loaded, and whenever an overlay opens (`carryFont`).
 */
export function pageFont(root: HTMLElement): { destroy(): void } | void {
  // Inside another editor root, that one has the font.
  if (root.parentElement?.closest('.flowdrop-root')) return;
  const read = (): void => void readPageFont(root);
  const loaded = (event: Event): void => {
    if (event.target instanceof HTMLLinkElement) read();
  };
  read();
  // A host may build the editor before it puts it on the page: this hears when it gets a size.
  let arrival: ResizeObserver | undefined;
  if (!root.isConnected) {
    arrival = new ResizeObserver(() => {
      if (!root.isConnected) return;
      arrival?.disconnect();
      read();
    });
    arrival.observe(root);
  }
  window.addEventListener('load', read);
  // The one of a stylesheet does not bubble and never reaches window: caught on the way down.
  document.addEventListener('load', loaded, true);
  return {
    destroy() {
      arrival?.disconnect();
      window.removeEventListener('load', read);
      document.removeEventListener('load', loaded, true);
    }
  };
}
