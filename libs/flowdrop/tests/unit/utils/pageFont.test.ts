import { describe, it, expect, afterEach, vi } from 'vitest';
import { pageFont, readPageFont, NO_PAGE_FONT_ATTR } from '../../../src/lib/utils/pageFont.js';
import { portal } from '../../../src/lib/utils/portal.js';

/** An editor root on a page with this font. `initial` is the browser's default. */
function page(font: string) {
  const around = document.createElement('div');
  around.style.fontFamily = font;
  around.innerHTML = '<div data-fd-scope="p1"><div></div></div>';
  document.body.appendChild(around);
  return { around, root: around.firstElementChild as HTMLElement };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('pageFont', () => {
  it('marks the editor only when the page sets no font', () => {
    const plain = page('initial');
    pageFont(plain.root);
    expect(plain.root.hasAttribute(NO_PAGE_FONT_ATTR)).toBe(true);

    const chosen = page('Georgia');
    pageFont(chosen.root);
    expect(chosen.root.hasAttribute(NO_PAGE_FONT_ATTR)).toBe(false);
  });

  it('changes nothing in the page around it, and leaves nothing in the editor', async () => {
    const { around, root } = page('Georgia');
    const seen: MutationRecord[] = [];
    const observer = new MutationObserver((records) => seen.push(...records));
    observer.observe(around, { childList: true });
    expect(readPageFont(root)).toBe('Georgia');
    await Promise.resolve();
    observer.disconnect();
    expect(seen).toEqual([]);
    expect(root.children).toHaveLength(1);
  });

  it('waits for an editor that is not on the page yet, without asking every frame', () => {
    const frame = vi.spyOn(window, 'requestAnimationFrame');
    let resized = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect = disconnect;
      }
    );
    const { around, root } = page('Georgia');
    around.remove();
    const action = pageFont(root);
    expect(root.hasAttribute(NO_PAGE_FONT_ATTR)).toBe(false);
    around.style.fontFamily = 'initial';
    document.body.appendChild(around);
    resized();
    expect(root.hasAttribute(NO_PAGE_FONT_ATTR)).toBe(true);
    expect(disconnect).toHaveBeenCalled();
    expect(frame).not.toHaveBeenCalled();
    action?.destroy();
    vi.unstubAllGlobals();
    frame.mockRestore();
  });

  it('follows a stylesheet that loads later, until it is destroyed', () => {
    const { around, root } = page('initial');
    const action = pageFont(root);
    const link = document.createElement('link');
    document.head.appendChild(link);
    around.style.fontFamily = 'Georgia';
    link.dispatchEvent(new Event('load'));
    expect(root.hasAttribute(NO_PAGE_FONT_ATTR)).toBe(false);
    action?.destroy();
    around.style.fontFamily = 'initial';
    link.dispatchEvent(new Event('load'));
    expect(root.hasAttribute(NO_PAGE_FONT_ATTR)).toBe(false);
    link.remove();
  });

  it('is read again when an overlay opens, so the two agree', () => {
    const { around, root } = page('initial');
    readPageFont(root);
    around.style.fontFamily = 'Georgia';
    const overlay = root.firstElementChild as HTMLElement;
    const action = portal(overlay);
    expect(overlay.style.getPropertyValue('--fd-portal-font')).toBe('Georgia');
    expect(root.hasAttribute(NO_PAGE_FONT_ATTR)).toBe(false);
    action.destroy();
  });

  it('gives an overlay no serif to carry either', () => {
    const { root } = page('initial');
    const overlay = root.firstElementChild as HTMLElement;
    const action = portal(overlay);
    expect(overlay.style.getPropertyValue('--fd-portal-font')).toBe('');
    action.destroy();
  });
});
