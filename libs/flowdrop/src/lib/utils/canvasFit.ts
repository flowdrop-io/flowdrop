/**
 * Fit-view padding for the editor canvas.
 *
 * The canvas toolbar (Edit | Test, run pill) floats over the top-left and the
 * zoom control over the bottom-left, so a plain fraction lets fit view tuck the
 * first or last node underneath them. Pixels clear the overlays; the fraction
 * keeps the sides breathing as before.
 *
 * @internal
 */
import type { FitViewOptions } from '@xyflow/svelte';

export const CANVAS_FIT_PADDING: NonNullable<FitViewOptions['padding']> = {
  top: '72px',
  bottom: '64px',
  x: 0.1
};

/** A box in flow coordinates. */
export interface FitBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Breathing room between the fitted graph and an open sheet, in px. */
export const FIT_SHEET_GAP = 16;

/**
 * Bounds of the nodes plus the room their interface tags take beside them.
 *
 * A tag sits outside its node, to the left of an input and to the right of an
 * output; `reserve` (`interfaceTagReserve`) says how far each node's tags
 * reach. Without this a fit view clips the outermost tags at the viewport
 * edge. Returns `null` when there are no boxes.
 */
export function boundsWithTags(
  boxes: ReadonlyArray<FitBox & { id: string }>,
  reserve?: ReadonlyMap<string, { left: number; right: number }>
): FitBox | null {
  if (boxes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    const extra = reserve?.get(box.id);
    minX = Math.min(minX, box.x - (extra?.left ?? 0));
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width + (extra?.right ?? 0));
    maxY = Math.max(maxY, box.y + box.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Breathing room between the toolbox and the fitted graph, in px. */
export const FIT_TOOLBOX_GAP = 12;

/**
 * Fit padding that also keeps clear of what covers the canvas's sides.
 * `rightInset` is how much of the right side an open sheet covers (px),
 * `leftInset` how far the toolbox reaches in from the left edge (px) on a
 * canvas `width` px wide. With neither, the plain `CANVAS_FIT_PADDING`.
 */
export function fitPadding(
  rightInset = 0,
  leftInset = 0,
  width = 0
): NonNullable<FitViewOptions['padding']> {
  const right = Number.isFinite(rightInset) && rightInset > 0;
  const left = Number.isFinite(leftInset) && leftInset > 0;
  if (!right && !left) return CANVAS_FIT_PADDING;
  // What xyflow makes of the side padding `x: 0.1`, so a wide canvas fits as before.
  const usual = Math.floor((width - width / 1.1) / 2);
  return {
    ...(CANVAS_FIT_PADDING as object),
    ...(right && { right: `${Math.round(rightInset + FIT_SHEET_GAP)}px` }),
    ...(left && { left: `${Math.max(usual, Math.round(leftInset + FIT_TOOLBOX_GAP))}px` })
  };
}

/**
 * A viewport animation's length: none when the person prefers reduced motion.
 * A missing `matchMedia`, or one that answers nothing, is "no preference".
 */
export function motionDuration(ms: number): number {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return ms;
  return window.matchMedia('(prefers-reduced-motion: reduce)')?.matches ? 0 : ms;
}
