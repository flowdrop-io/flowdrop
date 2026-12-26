/**
 * `SwimlaneLayer`: what it draws and when it puts the cards on their lanes.
 * xyflow is stood in for by a store of measured nodes, since jsdom has no layout.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { FLOWDROP_INSTANCE_KEY } from '$lib/stores/getInstance.svelte.js';
import type { Workflow } from '$lib/types/index.js';
import { chat, lane, set, workflow, node } from '../utils/swimlanes/fixtures.js';

const canvas = vi.hoisted(() => ({ flow: undefined as unknown, measured: true }));

vi.mock('@xyflow/svelte', () => ({
  useStore: () => canvas.flow,
  useNodesInitialized: () => ({
    get current() {
      return canvas.measured;
    }
  }),
  // A compiled component is a function of its anchor and props: render in place.
  ViewportPortal: (anchor: unknown, props: { children: (anchor: unknown) => void }) =>
    props.children(anchor)
}));

const { default: SwimlaneLayer } = await import('$lib/components/SwimlaneLayer.svelte');

class Flow {
  viewport = $state.raw({ x: 100, y: 100, zoom: 1 });
  width = 1600;
  height = 900;
  nodeLookup = { get: () => ({ measured: { width: 200, height: 100 } }) };
}

let layer: ReturnType<typeof mount> | null = null;
let fd: ReturnType<typeof createFlowDropInstance>;
let flow: Flow;

beforeEach(() => {
  fd = createFlowDropInstance({ id: 'swimlane-layer' });
  flow = new Flow();
  canvas.flow = flow;
  canvas.measured = true;
  fd.measureNode = () => ({ width: 200, height: 100, inputs: [], outputs: [] });
});

afterEach(() => {
  if (layer) unmount(layer);
  layer = null;
  document.body.innerHTML = '';
});

function show(loaded: Workflow): void {
  fd.workflow.initialize(loaded);
  layer = mount(SwimlaneLayer, {
    target: document.body,
    props: {
      get workflow() {
        return fd.workflow.current!;
      }
    },
    context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
  });
  flushSync();
}

const names = () =>
  [...document.querySelectorAll('[role="group"]')].map((el) => el.getAttribute('aria-label'));
const listed = () =>
  (fd.workflow.current!.metadata.swimlanes as Record<string, ReturnType<typeof set>>).s1.lanes.map(
    (entry) => entry.nodes
  );
const tags = () =>
  [...document.querySelectorAll('[data-testid="swimlane-tag"]')].map((el) =>
    el.textContent?.trim()
  );

/** Card `a` lies on the first lane and is listed on the second. */
const misplaced = () =>
  workflow([node('a', 140, 60)], {
    s1: set([lane('l1', 200), lane('l2', 200, ['a'])], [0, 0], 800)
  });

describe('SwimlaneLayer', () => {
  it('names each set and each lane with its count of steps', () => {
    show(chat());
    expect(names()[0]).toBeTruthy();
    expect(names().filter((name) => /, \d+ steps?$/.test(name!)).length).toBeGreaterThan(0);
  });

  it('puts the cards on the lanes they lie on, once, and stays clean', () => {
    show(misplaced());
    expect(listed()).toEqual([['a'], []]);
    expect(fd.workflow.isDirty).toBe(false);
    expect(fd.history.canUndo()).toBe(false);
  });

  it('waits for the cards to be measured', () => {
    canvas.measured = false;
    show(misplaced());
    expect(listed()).toEqual([[], ['a']]);
  });

  it('adopts after a lock goes', () => {
    fd.workflow.setLocked(true);
    show(misplaced());
    expect(listed()).toEqual([[], ['a']]);
    fd.workflow.setLocked(false);
    flushSync();
    expect(listed()).toEqual([['a'], []]);
  });

  it('adopts again for a new load', () => {
    show(misplaced());
    fd.workflow.initialize(misplaced());
    flushSync();
    expect(listed()).toEqual([['a'], []]);
  });

  it('shows tags only when the names are out of view', () => {
    show(misplaced());
    expect(tags()).toEqual([]);
    flow.viewport = { x: -300, y: 100, zoom: 1 };
    flushSync();
    expect(tags().length).toBe(3);
    const hidden = document.querySelectorAll('.fd-swimlanes__name--tagged');
    expect(hidden.length).toBe(2);
  });
});
