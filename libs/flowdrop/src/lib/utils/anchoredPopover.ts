/**
 * Hang a popup off a control, in the browser's top layer.
 *
 * The popup element carries `popover="manual"` and `position: fixed`, so no parent
 * can clip it and a modal `<dialog>` cannot cover it. This shows it and keeps it at
 * its control: below when it fits there, else on the side with more room, never past
 * the window's edges. Its CSS `margin-top` is the distance to the control, and its
 * CSS `max-height` stays the most it grows to.
 *
 * It does not close the popup on a click outside or on Escape; the owner does.
 */
import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

export interface AnchoredPopoverOptions {
  /** The control the popup belongs to. Read when the popup opens. */
  anchor: () => Element | null | undefined;
  /** Which edge of the control the popup lines up with. @default 'start' */
  align?: () => 'start' | 'end';
  /** Make the popup as wide as the control. */
  matchWidth?: boolean;
  /** The control was scrolled out of sight: close the popup, or it floats over nothing. */
  onAnchorHidden?: () => void;
}

export interface AnchoredBox {
  /** Distance from the window's left edge. */
  left: number;
  /** Set when the popup opens below its control. */
  top?: number;
  /** Set when it opens above: distance from the window's bottom edge. */
  bottom?: number;
  maxHeight: number;
}

/** Smallest distance to the window's edges, in px. */
const EDGE = 8;

/** Where a popup of this size goes. Pure, so it can be tested without a layout. */
export function placeAnchored(
  anchor: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>,
  popup: { width: number; height: number },
  view: { width: number; height: number },
  options: { align?: 'start' | 'end'; gap?: number } = {}
): AnchoredBox {
  const gap = options.gap ?? 0;
  const below = view.height - anchor.bottom - gap - EDGE;
  const above = anchor.top - gap - EDGE;
  const up = popup.height > below && above > below;
  const wanted = options.align === 'end' ? anchor.right - popup.width : anchor.left;
  const left = Math.max(EDGE, Math.min(wanted, view.width - popup.width - EDGE));
  // The gap is the popup's own margin, so it is not part of the coordinates.
  return up
    ? { left, bottom: view.height - anchor.top, maxHeight: Math.max(0, above) }
    : { left, top: anchor.bottom, maxHeight: Math.max(0, below) };
}

export function anchoredPopover(options: AnchoredPopoverOptions): Attachment<HTMLElement> {
  return (el) => {
    const anchor = options.anchor();
    // Optional: jsdom has no Popover API.
    el.showPopover?.();
    if (!anchor) return;

    const place = () => {
      // A host may scale the page part it mounts in with CSS `zoom`. The browser gives window
      // pixels and scales what is written to the style, so everything is counted in the latter.
      const zoom = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
      const seen = anchor.getBoundingClientRect();
      const rect = {
        top: seen.top / zoom,
        bottom: seen.bottom / zoom,
        left: seen.left / zoom,
        right: seen.right / zoom,
        width: seen.width / zoom
      };
      if (options.matchWidth) el.style.width = `${rect.width}px`;
      // Measure at its own height, up to the limit its CSS sets. That takes back how far the
      // popup, or a list in it, was scrolled: put it back after.
      const scrolled = [el, ...el.querySelectorAll('*')].flatMap((part) =>
        part.scrollTop > 0 ? [[part, part.scrollTop] as const] : []
      );
      el.style.maxHeight = '';
      const style = getComputedStyle(el);
      const cssMax = parseFloat(style.maxHeight);
      const box = placeAnchored(
        rect,
        { width: el.offsetWidth, height: el.offsetHeight },
        { width: document.documentElement.clientWidth / zoom, height: window.innerHeight / zoom },
        { align: options.align?.(), gap: parseFloat(style.marginTop) || 0 }
      );
      el.style.left = `${box.left}px`;
      el.style.top = box.top === undefined ? 'auto' : `${box.top}px`;
      el.style.bottom = box.bottom === undefined ? 'auto' : `${box.bottom}px`;
      el.style.maxHeight = `${Number.isNaN(cssMax) ? box.maxHeight : Math.min(cssMax, box.maxHeight)}px`;
      for (const [part, top] of scrolled) part.scrollTop = top;
    };
    place();

    const removers = [
      // Scrolling inside the popup does not move its control.
      on(
        window,
        'scroll',
        (event) => {
          if (!(event.target instanceof Node && el.contains(event.target))) place();
        },
        { capture: true, passive: true }
      ),
      on(window, 'resize', place)
    ];

    if (typeof IntersectionObserver !== 'undefined' && options.onAnchorHidden) {
      let seen = false;
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) seen = true;
        else if (seen) options.onAnchorHidden?.();
      });
      observer.observe(anchor);
      removers.push(() => observer.disconnect());
    }
    return () => removers.forEach((remove) => remove());
  };
}
