/**
 * What the drawn bus's components share about the canvas in the page: whose a
 * key press is, giving the canvas the keyboard, and keeping a spot on screen.
 *
 * @module helpers/busDom
 */

import type { Viewport } from '@xyflow/svelte';
import type { BusPoint } from '../types/index.js';
import { viewShift } from '../utils/bus/keyboard.js';

/** The focusable region around the flow. */
function region(flowRoot: Element): HTMLElement | null {
  return flowRoot.closest<HTMLElement>('[tabindex]');
}

/** Whether nothing in particular has the keyboard: the page, or the canvas itself. */
export function isCanvasItself(
  target: EventTarget | null,
  flowRoot: Element | null | undefined
): boolean {
  return (
    target === document.body || (!!flowRoot && (target === flowRoot || target === region(flowRoot)))
  );
}

/**
 * Whether a key pressed on `target` is for this editor's bus handlers: nothing
 * has the focus, or something of this canvas or its toolbox does. Never a
 * field's or a menu's key, and never one from elsewhere on the host's page.
 */
export function isCanvasKey(
  target: EventTarget | null,
  flowRoot: Element | null | undefined
): boolean {
  if (target === document.body) return true;
  const element = target as Element;
  if (element.closest?.('input, textarea, select, [contenteditable], [role="menu"]')) return false;
  const canvas = flowRoot?.closest('.flowdrop-canvas') ?? flowRoot;
  return !!canvas?.contains(element) || isCanvasItself(target, flowRoot);
}

/** Give the keyboard to the canvas region. */
export function focusCanvas(flowRoot: Element | null | undefined): void {
  if (flowRoot) region(flowRoot)?.focus({ preventScroll: true });
}

/**
 * Put a drawing surface over the canvas and give it the keyboard. It goes
 * inside xyflow's zoom element: beside the pane, so no press reaches the pane
 * or a card, and inside what listens for wheel and pinch. Returns the undoing.
 */
export function coverCanvas(element: HTMLElement): () => void {
  element.closest('.svelte-flow')?.querySelector('.svelte-flow__zoom')?.append(element);
  element.focus({ preventScroll: true });
  // One finger must not move the view; two go through, to zoom.
  const keep = (event: TouchEvent) => {
    if (event.touches.length === 1) event.stopPropagation();
  };
  element.addEventListener('touchmove', keep);
  return () => {
    element.removeEventListener('touchmove', keep);
    element.remove();
  };
}

/** Move the view so that a point of the canvas is on screen. */
export function keepInView(
  flowRoot: HTMLElement | null | undefined,
  view: Viewport,
  setViewport: (viewport: Viewport) => unknown,
  [x, y]: BusPoint
): void {
  if (!flowRoot) return;
  // Focusing something off screen scrolls xyflow's clipped box; undo that.
  flowRoot.scrollLeft = flowRoot.scrollTop = 0;
  const shift = viewShift(
    { x: x * view.zoom + view.x, y: y * view.zoom + view.y },
    flowRoot.getBoundingClientRect()
  );
  if (shift.x || shift.y) void setViewport({ ...view, x: view.x + shift.x, y: view.y + shift.y });
}
