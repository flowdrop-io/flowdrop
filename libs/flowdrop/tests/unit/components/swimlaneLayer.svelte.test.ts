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
  useSvelteFlow: () => ({
    screenToFlowPosition: (point: { x: number; y: number }) => point,
    setViewport: () => {}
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
  cardHeight = $state(100);
  nodeLookup = { get: () => ({ measured: { width: 200, height: this.cardHeight } }) };
  get nodes() {
    const measured = { width: 200, height: this.cardHeight };
    return (fd.workflow.current?.nodes ?? []).map(({ id }) => ({ id, measured }));
  }
}

let layer: ReturnType<typeof mount> | null = null;
let fd: ReturnType<typeof createFlowDropInstance>;
let flow: Flow;

beforeEach(() => {
  fd = createFlowDropInstance({ id: 'swimlane-layer' });
  flow = new Flow();
  canvas.flow = flow;
  canvas.measured = true;
  fd.measureNode = () => ({ width: 200, height: flow.cardHeight, inputs: [], outputs: [] });
});

afterEach(() => {
  if (layer) unmount(layer);
  layer = null;
  document.body.innerHTML = '';
});

function show(loaded: Workflow, props: { editable?: boolean; grips?: boolean } = {}): void {
  fd.workflow.initialize(loaded);
  layer = mount(SwimlaneLayer, {
    target: document.body,
    props: {
      get workflow() {
        return fd.workflow.current!;
      },
      ...props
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

  const parts = () => [...document.querySelectorAll<HTMLElement>('[data-lane-part]')];
  const part = (name: string) => parts().find((el) => el.getAttribute('data-lane-part') === name)!;
  const press = (element: Element, key: string, init: KeyboardEventInit = {}) => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
    flushSync();
  };
  const saved = () => fd.workflow.current!.metadata.swimlanes!.s1;

  it('has nothing to take hold of unless it is editable', () => {
    show(misplaced());
    expect(parts()).toEqual([]);
    expect(document.querySelector('[data-testid="swimlane-edge"]')).toBeNull();
  });

  it('has a tab stop for the title and each name, top to bottom', () => {
    show(misplaced(), { editable: true });
    expect(parts().map((el) => el.getAttribute('data-lane-part'))).toEqual([
      's1',
      's1/l1',
      's1/l2'
    ]);
    expect(parts().every((el) => el.tabIndex === 0)).toBe(true);
    expect(document.querySelectorAll('[data-testid="swimlane-edge"]')).toHaveLength(2);
  });

  it('keeps the keys without grips', () => {
    show(misplaced(), { editable: true, grips: false });
    expect(parts()).toHaveLength(3);
    expect(document.querySelector('[data-testid="swimlane-edge"]')).toBeNull();
  });

  it('sizes, reorders and removes from the keys, as undo steps', () => {
    show(misplaced(), { editable: true });
    press(part('s1/l1'), 'ArrowDown', { shiftKey: true });
    expect(saved().lanes[0].size).toBe(220);
    press(part('s1/l1'), 'ArrowDown', { altKey: true });
    expect(saved().lanes.map((entry) => entry.id)).toEqual(['l2', 'l1']);
    press(part('s1/l1'), 'Delete');
    expect(saved().lanes.map((entry) => entry.id)).toEqual(['l2']);
    expect(fd.history.canUndo()).toBe(true);
  });

  describe('a card that gets taller', () => {
    const size = () =>
      (fd.workflow.current!.metadata.swimlanes as Record<string, ReturnType<typeof set>>).s1
        .lanes[0].size;
    const one = () =>
      workflow([node('a', 140, 60)], { s1: set([lane('l1', 200, ['a'])], [0, 0], 800) });

    it('grows its lane when an edit made it so, in the undo step of the edit', () => {
      show(one());
      const { data } = fd.workflow.current!.nodes[0];
      fd.workflow.updateNode('a', { data: { ...data, label: 'Longer' } });
      flushSync();
      expect(size()).toBe(200);
      flow.cardHeight = 400;
      flushSync();
      expect(size()).toBeGreaterThanOrEqual(440);
      fd.historyBindings.undo();
      flushSync();
      expect(size()).toBe(200);
      expect(fd.workflow.current!.nodes[0].data.label).toBe(data.label);
    });

    it('leaves the lane when only the view made it so, and stays clean', () => {
      show(one());
      flow.cardHeight = 400;
      flushSync();
      expect(size()).toBe(200);
      expect(fd.workflow.isDirty).toBe(false);
    });

    it('takes a node put back as a new object, only moved, for no edit', () => {
      show(one());
      const current = fd.workflow.current!;
      const [first] = current.nodes;
      // As a canvas sync does: the same content in new objects, with its callbacks.
      fd.workflow.updateWorkflow({
        ...current,
        nodes: [
          {
            ...first,
            position: { x: 160, y: 60 },
            data: { ...first.data, onConfigOpen: () => {} }
          }
        ]
      });
      flushSync();
      flow.cardHeight = 400;
      flushSync();
      expect(size()).toBe(200);
    });

    const frames = async (count = 8) => {
      for (let i = 0; i < count; i++) await new Promise((done) => requestAnimationFrame(done));
      flushSync();
    };
    const rename = (label: string) => {
      const { data } = fd.workflow.current!.nodes[0];
      fd.workflow.updateNode('a', { data: { ...data, label } });
      flushSync();
    };
    /** The view alone makes the card taller: a skin, a font. */
    const redraw = () => {
      flow.cardHeight = 400;
      flushSync();
    };
    const step = (back: boolean) => {
      if (back) fd.historyBindings.undo();
      else fd.historyBindings.redo();
      flushSync();
    };

    it('leaves the lane when the view makes it so a while after a rename', async () => {
      show(one());
      rename('Longer');
      await frames();
      redraw();
      expect(size()).toBe(200);
      step(true);
      step(false);
      expect(size()).toBe(200);
    });

    it('leaves the lane when the view makes it so after an undo of something else', async () => {
      show(one());
      fd.workflow.updateNode('a', { position: { x: 160, y: 60 } });
      flushSync();
      step(true);
      redraw();
      expect(size()).toBe(200);
      expect(fd.workflow.isDirty).toBe(false);
    });

    it('grows the lane in the step that made it so and in each later one', () => {
      show(one());
      const { data } = fd.workflow.current!.nodes[0];
      // Two commands in one task: nothing is measured in between.
      fd.workflow.updateNode('a', { data: { ...data, label: 'Longer' } });
      fd.workflow.updateNode('a', { position: { x: 160, y: 60 } });
      flushSync();
      redraw();
      const grown = size();
      expect(grown).toBeGreaterThanOrEqual(440);
      step(true);
      expect(size()).toBe(grown);
      expect(fd.workflow.current!.nodes[0].data.label).toBe('Longer');
      step(true);
      expect(size()).toBe(200);
      step(false);
      expect(size()).toBe(grown);
      step(false);
      expect(size()).toBe(grown);
      expect(fd.workflow.current!.nodes[0].position.x).toBe(160);
    });

    it('moves a card beside the lanes off them when an edit made it grow over them', () => {
      // Above the set, clear of it as it is.
      show(workflow([node('a', 140, -130)], { s1: set([lane('l1', 200)], [0, 0], 800) }));
      rename('Longer');
      redraw();
      const { x, y } = fd.workflow.current!.nodes[0].position;
      const clear = y + 400 <= 0 || y >= size() + 40 || x >= 800 || x + 200 <= 0;
      expect(clear, `card at ${x}, ${y}`).toBe(true);
      expect(listed()).toEqual([[]]);
      step(true);
      expect(fd.workflow.current!.nodes[0].position).toEqual({ x: 140, y: -130 });
    });
  });
});

describe('SwimlaneLayer, a name being typed', () => {
  const lock = { reasons: [{ kind: 'in_use', message: 'Used.' }], actions: [] };

  for (const [what, laneId] of [
    ['lane', 'l1'],
    ['lane set', undefined]
  ] as const) {
    it(`saves the name of a ${what} when the lock arrives`, () => {
      show(misplaced(), { editable: true });
      (layer as unknown as { rename: (setId: string, laneId?: string) => void }).rename(
        's1',
        laneId
      );
      flushSync();
      const field = document.querySelector<HTMLInputElement>(
        '[data-testid="swimlane-name-input"]'
      )!;
      field.value = 'Sales';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync();

      fd.lock.set(lock);
      flushSync();

      const saved = fd.workflow.current!.metadata.swimlanes as Record<
        string,
        { label?: string; lanes: { label?: string }[] }
      >;
      expect(laneId ? saved.s1.lanes[0].label : saved.s1.label).toBe('Sales');
    });
  }
});

describe('SwimlaneLayer, a drag whose release is lost', () => {
  const pointer = (type: string, x: number, y: number, buttons: number) =>
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      button: 0,
      buttons,
      clientX: x,
      clientY: y
    });

  function startDrag() {
    const onshow = vi.fn();
    const domNode = document.body.appendChild(document.createElement('div'));
    const capture = vi.fn();
    Object.assign(domNode, {
      setPointerCapture: capture,
      releasePointerCapture: vi.fn(),
      hasPointerCapture: () => capture.mock.calls.length > 0
    });
    Object.assign(flow, { domNode, unselectNodesAndEdges: () => {} });
    fd.workflow.initialize(misplaced());
    layer = mount(SwimlaneLayer, {
      target: domNode,
      props: {
        get workflow() {
          return fd.workflow.current!;
        },
        editable: true,
        onshow
      },
      context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
    });
    flushSync();
    const saved = JSON.stringify(fd.workflow.current!.metadata.swimlanes);
    const title = document.querySelector('[data-lane-part="s1"]')!;
    title.dispatchEvent(pointer('pointerdown', 10, 10, 1));
    window.dispatchEvent(pointer('pointermove', 90, 90, 1));
    flushSync();
    return { onshow, capture, saved };
  }

  it('holds the pointer once it drags, so the release reaches it', () => {
    const { capture } = startDrag();
    expect(capture).toHaveBeenCalledWith(1);
  });

  it('is called off by a move with no button down', () => {
    const { onshow, saved } = startDrag();

    window.dispatchEvent(pointer('pointermove', 200, 200, 0));
    flushSync();
    // The lanes are back where they are saved, and follow no more.
    expect(onshow).toHaveBeenLastCalledWith(fd.workflow.current);
    onshow.mockClear();
    window.dispatchEvent(pointer('pointermove', 300, 300, 0));
    window.dispatchEvent(pointer('pointerup', 300, 300, 0));
    flushSync();

    expect(onshow).not.toHaveBeenCalled();
    expect(JSON.stringify(fd.workflow.current!.metadata.swimlanes)).toBe(saved);
  });
});
