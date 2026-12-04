/**
 * Viewport changes (fit, focus, zoom, pan, reset) are instant when the person
 * prefers reduced motion, and animate otherwise.
 */
import { it, expect, vi } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';

const flow = {
  fitView: vi.fn(),
  fitBounds: vi.fn(),
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  setZoom: vi.fn(),
  setCenter: vi.fn(),
  setViewport: vi.fn()
};
const node = {
  id: 'a',
  measured: { width: 200, height: 100 },
  internals: { positionAbsolute: { x: 0, y: 0 } }
};
vi.mock('@xyflow/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xyflow/svelte')>();
  return {
    ...actual,
    useSvelteFlow: () => ({
      ...flow,
      getNodes: () => [{ id: 'a' }],
      getInternalNode: () => node,
      getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
      screenToFlowPosition: vi.fn(),
      deleteElements: vi.fn()
    }),
    useNodesInitialized: () => ({ current: false }),
    useStore: () => ({ width: 0, height: 0 })
  };
});
const { default: CanvasController } = await import('$lib/components/CanvasController.svelte');

function durations(reduce: boolean): unknown[] {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    () => ({ matches: reduce }) as unknown as MediaQueryList
  );
  const controller = mount(CanvasController, { target: document.createElement('div') });
  flushSync();
  controller.canvasFitView();
  controller.canvasFocusNode('a');
  controller.canvasZoomIn();
  controller.canvasZoomOut();
  controller.canvasZoomTo(1.5);
  controller.canvasPanTo(10, 20);
  controller.canvasResetView();
  unmount(controller);
  return [
    flow.fitBounds.mock.lastCall?.[1]?.duration,
    flow.fitView.mock.lastCall?.[0]?.duration,
    flow.zoomIn.mock.lastCall?.[0]?.duration,
    flow.zoomOut.mock.lastCall?.[0]?.duration,
    flow.setZoom.mock.lastCall?.[1]?.duration,
    flow.setCenter.mock.lastCall?.[2]?.duration,
    flow.setViewport.mock.lastCall?.[1]?.duration
  ];
}

it('animates viewport changes with no reduced-motion preference', () => {
  expect(durations(false)).toEqual([300, 300, 300, 300, 300, 300, 300]);
});

it('makes viewport changes instant under reduced motion', () => {
  expect(durations(true)).toEqual([0, 0, 0, 0, 0, 0, 0]);
});
