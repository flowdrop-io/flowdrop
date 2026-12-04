/**
 * canvas_pan_to centres a point and keeps the zoom. xyflow's setCenter
 * without a zoom jumps to maxZoom, so the current zoom is passed through.
 */
import { it, expect, vi } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';

const setCenter = vi.fn();
vi.mock('@xyflow/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xyflow/svelte')>();
  return {
    ...actual,
    useSvelteFlow: () => ({
      fitView: vi.fn(),
      fitBounds: vi.fn(),
      getNodes: () => [],
      getInternalNode: vi.fn(),
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      setZoom: vi.fn(),
      setCenter,
      setViewport: vi.fn(),
      getViewport: () => ({ x: 0, y: 0, zoom: 0.9 }),
      screenToFlowPosition: vi.fn(),
      deleteElements: vi.fn()
    }),
    useNodesInitialized: () => ({ current: false }),
    useStore: () => ({ width: 0, height: 0 })
  };
});
const { default: CanvasController } = await import('$lib/components/CanvasController.svelte');

it('pans without changing the zoom', () => {
  const target = document.createElement('div');
  const controller = mount(CanvasController, { target, props: { fitOnLoad: false } });
  flushSync();
  controller.canvasPanTo(10, 20);
  expect(setCenter).toHaveBeenCalledWith(10, 20, { zoom: 0.9, duration: 300 });
  unmount(controller);
});
