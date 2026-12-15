/**
 * canvas_pan_to centres a point and keeps the zoom. xyflow's setCenter
 * without a zoom jumps to maxZoom, so the current zoom is passed through.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';

const setCenter = vi.fn();
const setZoom = vi.fn();
const fitView = vi.fn();
const zoomIn = vi.fn();
vi.mock('@xyflow/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xyflow/svelte')>();
  return {
    ...actual,
    useSvelteFlow: () => ({
      fitView,
      fitBounds: vi.fn(),
      getNodes: () => [],
      getInternalNode: vi.fn(),
      zoomIn,
      zoomOut: vi.fn(),
      setZoom,
      setCenter,
      setViewport: vi.fn(),
      getViewport: () => ({ x: 0, y: 0, zoom: 0.9 }),
      screenToFlowPosition: vi.fn(),
      deleteElements: vi.fn()
    }),
    useNodesInitialized: () => ({ current: false }),
    useStore: () => ({ width: 0, height: 0, minZoom: 0.1, maxZoom: 4 })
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

describe('pan right after a zoom', () => {
  let clock = 0;
  const never = () => new Promise<boolean>(() => {});

  beforeEach(() => {
    vi.useFakeTimers();
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.spyOn(window, 'matchMedia').mockImplementation(
      () => ({ matches: false }) as unknown as MediaQueryList
    );
    setCenter.mockClear();
    setZoom.mockReset();
    fitView.mockReset();
    zoomIn.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setup() {
    const controller = mount(CanvasController, {
      target: document.createElement('div'),
      props: { fitOnLoad: false }
    });
    flushSync();
    return controller;
  }
  function advance(ms: number) {
    clock += ms;
    vi.advanceTimersByTime(ms);
  }

  it('pans at the zoom a running zoom heads to, then at the live zoom again', () => {
    setZoom.mockReturnValue(never());
    const controller = setup();
    controller.canvasZoomTo(2);
    controller.canvasPanTo(1, 2);
    expect(setCenter).toHaveBeenLastCalledWith(1, 2, { zoom: 2, duration: 300 });
    advance(301);
    controller.canvasPanTo(3, 4);
    expect(setCenter).toHaveBeenLastCalledWith(3, 4, { zoom: 0.9, duration: 300 });
    unmount(controller);
  });

  it('(a) an interrupted zoom whose promise never resolves expires by time', () => {
    setZoom.mockReturnValue(never());
    const controller = setup();
    controller.canvasZoomTo(2);
    advance(350);
    controller.canvasPanTo(1, 2);
    expect(setCenter).toHaveBeenLastCalledWith(1, 2, { zoom: 0.9, duration: 300 });
    unmount(controller);
  });

  it('a later zoom replaces the target of an earlier one', () => {
    setZoom.mockReturnValue(never());
    const controller = setup();
    controller.canvasZoomTo(2);
    controller.canvasZoomTo(3);
    advance(100);
    controller.canvasPanTo(1, 2);
    expect(setCenter).toHaveBeenLastCalledWith(1, 2, { zoom: 3, duration: 300 });
    unmount(controller);
  });

  it('zoom in steps from where a running zoom heads', () => {
    setZoom.mockReturnValue(never());
    zoomIn.mockReturnValue(never());
    const controller = setup();
    controller.canvasZoomTo(1);
    controller.canvasZoomIn();
    controller.canvasPanTo(1, 2);
    expect(setCenter).toHaveBeenLastCalledWith(1, 2, { zoom: 1.2, duration: 300 });
    unmount(controller);
  });

  it('(b) waits out a focus whose promise never resolves, then pans at the live zoom', () => {
    fitView.mockReturnValue(never());
    const controller = setup();
    controller.canvasFocusNode('a');
    controller.canvasPanTo(1, 2);
    expect(setCenter).not.toHaveBeenCalled();
    advance(320);
    expect(setCenter).toHaveBeenCalledTimes(1);
    expect(setCenter).toHaveBeenLastCalledWith(1, 2, { zoom: 0.9, duration: 300 });
    unmount(controller);
  });

  it('(c) of two pans during a fit only the last runs', () => {
    fitView.mockReturnValue(never());
    const controller = setup();
    controller.canvasFocusNode('a');
    controller.canvasPanTo(1, 2);
    controller.canvasPanTo(5, 6);
    advance(400);
    expect(setCenter).toHaveBeenCalledTimes(1);
    expect(setCenter).toHaveBeenLastCalledWith(5, 6, { zoom: 0.9, duration: 300 });
    unmount(controller);
  });

  it('a scheduled pan is dropped when the component is destroyed', () => {
    fitView.mockReturnValue(never());
    const controller = setup();
    controller.canvasFocusNode('a');
    controller.canvasPanTo(1, 2);
    unmount(controller);
    advance(400);
    expect(setCenter).not.toHaveBeenCalled();
  });

  it('a zoom past the limits is recorded clamped to them', () => {
    setZoom.mockReturnValue(never());
    const controller = setup();
    controller.canvasZoomTo(10);
    controller.canvasPanTo(1, 2);
    expect(setCenter).toHaveBeenLastCalledWith(1, 2, { zoom: 4, duration: 300 });
    advance(301);
    controller.canvasZoomTo(0);
    controller.canvasPanTo(3, 4);
    expect(setCenter).toHaveBeenLastCalledWith(3, 4, { zoom: 0.1, duration: 300 });
    unmount(controller);
  });

  it('a zoom started after a fit does not cancel the pan waiting for the fit', () => {
    fitView.mockReturnValue(never());
    setZoom.mockReturnValue(never());
    const controller = setup();
    controller.canvasFocusNode('a');
    controller.canvasPanTo(1, 2);
    controller.canvasZoomTo(1.5);
    advance(320);
    // The zoom (started at t=0, 300 ms) has expired by the time the pan runs: live zoom.
    expect(setCenter).toHaveBeenCalledTimes(1);
    expect(setCenter).toHaveBeenLastCalledWith(1, 2, { zoom: 0.9, duration: 300 });
    unmount(controller);
  });

  it('a later focus replaces a pan waiting for an earlier one', () => {
    fitView.mockReturnValue(never());
    const controller = setup();
    controller.canvasFocusNode('a');
    controller.canvasPanTo(1, 2);
    advance(50);
    controller.canvasFocusNode('b');
    advance(400);
    expect(setCenter).not.toHaveBeenCalled();
    unmount(controller);
  });

  it('a reset view replaces a pan waiting for a focus', () => {
    fitView.mockReturnValue(never());
    const controller = setup();
    controller.canvasFocusNode('a');
    controller.canvasPanTo(1, 2);
    controller.canvasResetView();
    advance(400);
    expect(setCenter).not.toHaveBeenCalled();
    unmount(controller);
  });

  it('zoom in during a running zoom steps from its target with setZoom', () => {
    setZoom.mockReturnValue(never());
    const controller = setup();
    controller.canvasZoomTo(1);
    controller.canvasZoomIn();
    expect(zoomIn).not.toHaveBeenCalled();
    expect(setZoom).toHaveBeenLastCalledWith(1.2, { duration: 300 });
    unmount(controller);
  });

  it('zoom in with no zoom running uses xyflow zoomIn', () => {
    const controller = setup();
    controller.canvasZoomIn();
    expect(zoomIn).toHaveBeenCalledWith({ duration: 300 });
    expect(setZoom).not.toHaveBeenCalled();
    unmount(controller);
  });

  it('(d) with reduced motion nothing is pending and the pan is immediate', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      () => ({ matches: true }) as unknown as MediaQueryList
    );
    fitView.mockReturnValue(never());
    setZoom.mockReturnValue(never());
    const controller = setup();
    controller.canvasFocusNode('a');
    controller.canvasPanTo(1, 2);
    expect(setCenter).toHaveBeenLastCalledWith(1, 2, { zoom: 0.9, duration: 0 });
    controller.canvasZoomTo(2);
    controller.canvasPanTo(3, 4);
    expect(setCenter).toHaveBeenLastCalledWith(3, 4, { zoom: 0.9, duration: 0 });
    unmount(controller);
  });
});
