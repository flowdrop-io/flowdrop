/**
 * With lanes a new card waits to be measured before it joins one. A workflow the
 * host loads in that time must be what the canvas shows and the next edit writes.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, unmount, flushSync, tick } from 'svelte';
import { lane, set, workflow, node } from '../utils/swimlanes/fixtures.js';

const captured: { ondrop?: (data: string, position: { x: number; y: number }) => void } = {};

vi.mock('$lib/components/FlowDropZone.svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('$lib/components/FlowDropZone.svelte')>();
  return {
    default: (anchor: never, props: typeof captured) => {
      captured.ondrop = props.ondrop;
      return (actual.default as (a: never, p: unknown) => unknown)(anchor, props);
    }
  };
});
vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

const { default: WorkflowEditor } = await import('$lib/components/WorkflowEditor.svelte');
const { createFlowDropInstance } = await import('$lib/stores/instanceContainer.svelte.js');

const nodeType = JSON.stringify({
  id: 'calc',
  name: 'Calc',
  type: 'default',
  category: 'math',
  inputs: [],
  outputs: [],
  description: ''
});

let app: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (app) unmount(app);
  app = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    flushSync();
    await tick();
    await wait(5);
  }
}

const lanes = () => ({ s1: set([lane('l1', 200), lane('l2', 200)], [0, 0], 800) });
const flowWith = (id: string, nodeId: string) => ({
  ...workflow([{ ...node(nodeId, 100, 60), selected: true }], lanes()),
  id
});

describe('WorkflowEditor, a load while a new card is being placed', () => {
  for (const [name, newId] of [
    ['the same workflow', 'wf'],
    ['another workflow', 'other']
  ]) {
    for (const delay of [0, 10, 25, 60]) {
      it(`shows and keeps ${name} loaded ${delay} ms after the node`, async () => {
        const fd = createFlowDropInstance({ id: `placing-${newId}-${delay}` });
        fd.workflow.initialize(flowWith('wf', 'old'));
        const target = document.createElement('div');
        document.body.appendChild(target);
        app = mount(WorkflowEditor, { target, props: { instance: fd } as never });
        await settle();
        // A frame as a browser has it, so that the ten waited for outlast every delay.
        vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) =>
          setTimeout(() => run(performance.now()), 16)
        );
        // Never measured, so the card waits out all its frames.
        fd.measureNode = () => null as never;
        const push = vi.spyOn(fd.workflow, 'pushHistory');

        captured.ondrop!(nodeType, { x: 300, y: 60 });
        await wait(delay);
        fd.workflow.initialize(flowWith(newId, 'fresh'));
        await wait(250);
        await settle();

        const shown = () =>
          [...document.querySelectorAll<HTMLElement>('.svelte-flow__node')].map(
            (el) => el.dataset.id
          );
        expect(shown()).toEqual(['fresh']);
        expect(push).not.toHaveBeenCalled();

        document
          .querySelector('.svelte-flow__node[data-id="fresh"]')!
          .dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
          );
        await settle();
        expect(fd.workflow.nodes.map((n) => n.id)).toEqual(['fresh']);
        expect(fd.workflow.nodes[0].position.x).toBeGreaterThan(100);
        fd.destroy();
      });
    }
  }
});

describe('WorkflowEditor, an edit from elsewhere while a new card is being placed', () => {
  async function placing(name: string) {
    const fd = createFlowDropInstance({ id: `placing-${name}` });
    fd.workflow.initialize(flowWith('wf', 'old'));
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(WorkflowEditor, { target, props: { instance: fd } as never });
    await settle();
    vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) =>
      setTimeout(() => run(performance.now()), 16)
    );
    fd.measureNode = () => null as never;
    captured.ondrop!(nodeType, { x: 300, y: 60 });
    await wait(20);
    return fd;
  }
  const shown = () =>
    [...document.querySelectorAll<HTMLElement>('.svelte-flow__node')].map((el) => el.dataset.id);

  it('shows the edit, and the next edit on the canvas keeps it', async () => {
    const fd = await placing('batch');
    fd.workflow.batchUpdate({ nodes: [...fd.workflow.nodes, node('agent', 500, 60)] });
    await wait(250);
    await settle();
    expect(shown()).toHaveLength(3);
    document
      .querySelector('.svelte-flow__node[data-id="old"]')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
      );
    await settle();
    expect(fd.workflow.nodes.map((n) => n.id)).toContain('agent');
    expect(fd.workflow.nodes).toHaveLength(3);
    fd.destroy();
  });

  it('shows nothing once the workflow is cleared', async () => {
    const fd = await placing('clear');
    fd.workflow.clear();
    await wait(250);
    await settle();
    expect(shown()).toEqual([]);
    fd.destroy();
  });
});

describe('WorkflowEditor, a load while a new caption is being placed', () => {
  it('adds no history entry to the loaded workflow', async () => {
    vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) =>
      setTimeout(() => run(performance.now()), 16)
    );
    const fd = createFlowDropInstance({ id: 'placing-caption' });
    fd.nodeTypes.set([
      {
        ...JSON.parse(nodeType),
        id: 'caption',
        node_type_id: 'caption',
        name: 'Caption',
        type: 'caption'
      }
    ]);
    fd.workflow.initialize(flowWith('wf', 'old'));
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(WorkflowEditor, { target, props: { instance: fd } as never });
    await settle();
    fd.measureNode = () => null as never;

    document
      .querySelector('.svelte-flow__pane')!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((item) => item.textContent?.includes('Add caption'))!
      .click();
    await settle();
    const push = vi.spyOn(fd.workflow, 'pushHistory');
    const box = document.querySelector<HTMLElement>('[role="textbox"][data-lock-commit]')!;
    box.textContent = 'Inputs';
    box.dispatchEvent(new Event('input'));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    await wait(20);
    fd.workflow.initialize(flowWith('wf', 'fresh'));
    await wait(250);
    await settle();

    expect(push).not.toHaveBeenCalled();
    expect(fd.workflow.nodes.map((n) => n.id)).toEqual(['fresh']);
    fd.destroy();
  });
});
