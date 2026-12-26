/**
 * `BusLayer`: what it draws, when it routes again, and its run colours. xyflow
 * is stood in for by a store of measured nodes, since jsdom has no layout.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import { routeBus } from '$lib/utils/bus/route.js';
import { addBus, addBusLine, checkPlug, takeBusLine } from '$lib/utils/bus/edits.js';
import { buildHandleId } from '$lib/utils/handleIds.js';
import { LineFollow } from '$lib/stores/lineFollow.svelte.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { FLOWDROP_INSTANCE_KEY } from '$lib/stores/getInstance.svelte.js';
import type { Workflow, WorkflowNode } from '$lib/types/index.js';
import { node, workflow } from '../utils/bus/fixtures.js';

vi.mock('$lib/utils/bus/edits.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('$lib/utils/bus/edits.js')>();
  return { ...actual, checkPlug: vi.fn(actual.checkPlug) };
});

vi.mock('$lib/utils/bus/route.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('$lib/utils/bus/route.js')>();
  return { ...actual, routeBus: vi.fn(actual.routeBus) };
});

const canvas = vi.hoisted(() => ({ flow: undefined as unknown }));

vi.mock('@xyflow/svelte', () => ({
  useStore: () => canvas.flow,
  useSvelteFlow: () => ({ screenToFlowPosition: (point: { x: number; y: number }) => point }),
  // A compiled component is a function of its anchor and props: render in place.
  ViewportPortal: (anchor: unknown, props: { children: (anchor: unknown) => void }) =>
    props.children(anchor)
}));

const { default: BusLayer } = await import('$lib/components/BusLayer.svelte');
const { default: LineFollower } = await import('$lib/components/LineFollower.svelte');

/** The part of xyflow's store the layer reads: moving a node makes a new list. */
class Flow {
  nodes = $state.raw<WorkflowNode[]>([]);
  viewport = { x: 0, y: 0, zoom: 1 };
  nodeLookup = new Map<string, unknown>();
  edges: Array<{ selected?: boolean }> = [];
  /** Nothing in hand: no wire dragged out of a port, none clicked. */
  connection = { inProgress: false };
  clickConnectStartHandle = null;
  unselectNodesAndEdges(): void {}

  constructor(nodes: WorkflowNode[]) {
    for (const n of nodes) this.put(n, n.position);
    this.nodes = [...nodes];
  }

  private put(n: WorkflowNode, position: { x: number; y: number }): void {
    const handles = (side: 'input' | 'output') =>
      n.data.metadata[`${side}s`].map((port) => ({
        id: buildHandleId(n.id, side, port.id),
        x: side === 'input' ? -5 : 95,
        y: 35,
        width: 10,
        height: 10
      }));
    this.nodeLookup.set(n.id, {
      measured: { width: 100, height: 80 },
      internals: {
        positionAbsolute: position,
        handleBounds: { source: handles('output'), target: handles('input') }
      }
    });
  }

  drag(id: string, x: number, y: number): void {
    this.put(this.nodes.find((n) => n.id === id)!, { x, y });
    this.nodes = [...this.nodes];
    flushSync();
  }
}

const at = (n: WorkflowNode, x: number, y: number): WorkflowNode => ({ ...n, position: { x, y } });

/** Two buses, each with a source card and a taking card, and one card on neither. */
function twoBuses(): Workflow {
  let result = workflow([
    at(node('a', { outputs: ['value'] }), 0, 0),
    at(node('b', { inputs: ['in'] }), 600, 0),
    at(node('c', { outputs: ['other'] }), 0, 600),
    at(node('d', { inputs: ['in'] }), 600, 600),
    at(node('loose', {}), 1000, 0)
  ]);
  for (const [busId, source, output, target, y] of [
    ['one', 'a', 'value', 'b', 200],
    ['two', 'c', 'other', 'd', 800]
  ] as const) {
    result = addBus(result, {
      busId,
      label: busId,
      path: [
        [200, y],
        [500, y]
      ]
    });
    result = addBusLine(result, { busId, nodeId: source, portId: output });
    result = takeBusLine(result, { busId, line: output, nodeId: target, portId: 'in' });
  }
  return result;
}

let layer: ReturnType<typeof mount> | null = null;
let fd: ReturnType<typeof createFlowDropInstance>;
let flow: Flow;
let follow: InstanceType<typeof LineFollow>;

beforeEach(() => {
  const document_ = twoBuses();
  fd = createFlowDropInstance({ id: 'bus-layer' });
  flow = new Flow(document_.nodes);
  canvas.flow = flow;
  follow = new LineFollow(() => ({ workflow: document_, selected: null, enabled: true }));
  layer = mount(BusLayer, {
    target: document.body,
    props: { workflow: document_, follow },
    context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
  });
  flushSync();
  vi.mocked(routeBus).mockClear();
});

afterEach(() => {
  if (layer) unmount(layer);
  layer = null;
  fd.destroy();
  document.body.innerHTML = '';
});

const wires = (busId: string) =>
  [...document.querySelectorAll(`[data-bus-id="${busId}"] [data-testid="bus-wire"]`)].map((path) =>
    path.getAttribute('d')
  );

describe('BusLayer', () => {
  it('draws each bus with its name and a wire for every source and tap', () => {
    expect(document.querySelectorAll('[data-testid="bus"]')).toHaveLength(2);
    expect(wires('one')).toHaveLength(2);
    expect(
      [...document.querySelectorAll('[data-testid="bus-name"]')].map((e) => e.textContent?.trim())
    ).toEqual(['one', 'two']);
    expect(document.querySelectorAll('[data-testid="bus-point"]')).toHaveLength(4);
    // The line is not what the port is called, so it is named there.
    expect(document.querySelector('[data-testid="bus-line-name"]')?.textContent?.trim()).toBe(
      'value'
    );
  });

  it('draws a node listed twice in the plugs once, instead of failing', () => {
    const merge = node('m', {
      dynamic: true,
      config: { dynamicInputs: [{ name: 'value', dataType: 'string' }] }
    });
    const document_ = twoBuses();
    document_.nodes.push(merge);
    const bus = document_.metadata.buses!.one;
    const plug = { node: 'm', inputs: { value: 'm-input-value' } };
    bus.plugs = [plug, structuredClone(plug)];
    unmount(layer!);
    canvas.flow = new Flow(document_.nodes);
    layer = mount(BusLayer, {
      target: document.body,
      props: { workflow: document_ },
      context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
    });
    flushSync();
    expect(document.querySelectorAll('[data-testid="bus-cable"]')).toHaveLength(1);
  });

  it('routes nothing while a card with no wire to a bus is dragged', () => {
    const before = [...wires('one'), ...wires('two')];
    flow.drag('loose', 250, 190);
    flow.drag('loose', 300, 200);
    expect(routeBus).not.toHaveBeenCalled();
    expect([...wires('one'), ...wires('two')]).toEqual(before);
  });

  it('routes only the bus of a dragged card that has a wire', () => {
    const before = wires('one');
    const other = wires('two');
    flow.drag('a', 0, 80);
    expect(routeBus).toHaveBeenCalledTimes(1);
    expect(wires('one')).not.toEqual(before);
    expect(wires('two')).toEqual(other);
  });

  it('heats the wires of an edge the run passed, without routing again', () => {
    fd.playground.setNodeStatuses(
      {
        a: { status: 'completed', executionCount: 1, isExecuting: false },
        b: { status: 'running', executionCount: 1, isExecuting: true }
      },
      { workflowId: 'w', runId: 'r' } as never
    );
    flushSync();
    expect(document.querySelectorAll('[data-bus-id="one"] [data-hot]')).toHaveLength(2);
    expect(document.querySelectorAll('[data-bus-id="two"] [data-hot]')).toHaveLength(0);
    expect(routeBus).not.toHaveBeenCalled();
  });

  it('works out which cards take a plug once, not on every frame of a drag', () => {
    const merge = at(node('m', { dynamic: true }), 0, 300);
    const document_ = twoBuses();
    document_.nodes.push(merge);
    unmount(layer!);
    flow = new Flow(document_.nodes);
    canvas.flow = flow;
    layer = mount(BusLayer, {
      target: document.body,
      props: { workflow: document_, connectable: true },
      context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
    });
    flushSync();
    const grip = () => document.querySelector<HTMLElement>('.fd-bus-plug')!;
    const before = grip().style.top;
    vi.mocked(checkPlug).mockClear();
    flow.drag('m', 0, 400);
    expect(grip().style.top).not.toBe(before);
    expect(checkPlug).not.toHaveBeenCalled();
  });

  it('asks about a plug only for the cards of a type that takes one', () => {
    const document_ = twoBuses();
    document_.nodes.push(at(node('m', { dynamic: true }), 0, 300));
    unmount(layer!);
    canvas.flow = new Flow(document_.nodes);
    vi.mocked(checkPlug).mockClear();
    layer = mount(BusLayer, {
      target: document.body,
      props: { workflow: document_, connectable: true },
      context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
    });
    flushSync();
    expect(document.querySelectorAll('.fd-bus-plug')).toHaveLength(1);
    expect(vi.mocked(checkPlug).mock.calls.map(([, args]) => args.nodeId)).toEqual(['m']);
  });

  it('opens the wire chosen in the list, not another one at the same input', () => {
    const document_ = twoBuses();
    // A second line of bus one, wired into the input that already has one.
    document_.nodes.push(at(node('e', { outputs: ['extra'] }), 0, 200));
    document_.metadata.buses!.one.lines!.extra = { from: 'e-output-extra', to: ['b-input-in'] };
    document_.edges.push({
      id: 'second',
      source: 'e',
      target: 'b',
      sourceHandle: 'e-output-extra',
      targetHandle: 'b-input-in'
    });
    unmount(layer!);
    flow = Object.assign(new Flow(document_.nodes), {
      unselectNodesAndEdges: () => {},
      viewport: { x: 0, y: 0, zoom: 1 }
    });
    canvas.flow = flow;
    const own = mount(BusLayer, {
      target: document.body,
      props: { workflow: document_, editable: true },
      context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
    });
    layer = own;
    flushSync();
    const choose = (label: string) => {
      const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((e) =>
        e.textContent?.includes(label)
      );
      expect(item, label).toBeDefined();
      item!.click();
      flushSync();
    };
    document
      .querySelector('[data-bus-name="one"]')!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    flushSync();
    choose('Wires');
    choose('extra → b.in');
    expect(document.querySelector('[role="menu"]')?.getAttribute('aria-label')).toBe(
      'extra → b.in'
    );
  });

  it('follows a line from its output to its input, and lights no other line', () => {
    vi.useFakeTimers();
    // Esc is heard by the follower, which the editor mounts beside the buses.
    const follower = mount(LineFollower, { target: document.body, props: { follow } });
    flushSync();
    const on = document.querySelector(
      '[data-testid="bus-wire-follow"][data-for="a-output-value"]'
    )!;
    const lit = () =>
      [...document.querySelectorAll('[data-lit] [data-testid="bus-wire"]')].map((path) =>
        path.getAttribute('data-for')
      );
    const send = (type: string) => {
      on.dispatchEvent(new PointerEvent(type));
      flushSync();
    };

    send('pointerenter');
    expect(lit()).toEqual(['a-output-value', 'b-input-in']);
    expect(document.querySelectorAll('[data-testid="bus-trace"]')).toHaveLength(1);
    send('pointerleave');
    // It lingers, so the next wire takes over without a flash.
    vi.advanceTimersByTime(100);
    flushSync();
    expect(lit()).toEqual([]);

    // A click keeps it.
    send('pointerenter');
    send('click');
    send('pointerleave');
    vi.advanceTimersByTime(100);
    flushSync();
    expect(lit()).toHaveLength(2);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(lit()).toEqual([]);
    vi.useRealTimers();
    unmount(follower);
  });
});

describe('BusLayer, a name being typed', () => {
  it('saves it when the lock arrives', () => {
    unmount(layer!);
    document.body.innerHTML = '';
    fd.workflow.initialize(twoBuses());
    layer = mount(BusLayer, {
      target: document.body,
      props: { workflow: fd.workflow.current!, follow, editable: true },
      context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
    });
    flushSync();
    document
      .querySelector('[data-bus-name="one"]')!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    flushSync();
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((item) => item.textContent?.includes('Rename'))!
      .click();
    flushSync();
    const field = document.querySelector<HTMLInputElement>('.fd-bus__name input, input')!;
    field.value = 'Article fields';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();

    fd.lock.set({ reasons: [{ kind: 'in_use', message: 'Used.' }], actions: [] });
    flushSync();

    const buses = fd.workflow.current!.metadata.buses as Record<string, { label?: string }>;
    expect(JSON.stringify(buses)).toContain('Article fields');
  });
});

describe('BusLayer, a right-click on a bus name', () => {
  const rightClick = (): boolean => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.querySelector('[data-bus-name="one"]')!.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('leaves the browser its menu when there is nothing to edit', () => {
    expect(rightClick()).toBe(false);
  });

  it('takes it over on a canvas that can be edited', () => {
    unmount(layer!);
    document.body.innerHTML = '';
    layer = mount(BusLayer, {
      target: document.body,
      props: { workflow: twoBuses(), follow, editable: true },
      context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
    });
    flushSync();
    expect(rightClick()).toBe(true);
  });
});
