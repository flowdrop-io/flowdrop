/**
 * What an arrow-key step costs: the nodes and wires it did not change stay the
 * objects they were, and without lanes no other card is measured.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, unmount, flushSync, tick } from 'svelte';
import WorkflowEditor from '$lib/components/WorkflowEditor.svelte';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { node, workflow } from '../utils/swimlanes/fixtures.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

let app: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    flushSync();
    await tick();
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe('WorkflowEditor, one arrow step', () => {
  it('leaves what it did not move as it was', async () => {
    const fd = createFlowDropInstance({ id: 'arrow-step' });
    fd.workflow.initialize({
      ...workflow([
        { ...node('a', 100, 100), selected: true },
        node('b', 500, 100),
        node('c', 900, 100)
      ]),
      edges: [
        {
          id: 'bc',
          source: 'b',
          target: 'c',
          sourceHandle: 'b-output-o',
          targetHandle: 'c-input-i'
        }
      ]
    });
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(WorkflowEditor, { target, props: { instance: fd } });
    await settle();
    const press = async () => {
      document
        .querySelector('.svelte-flow__node[data-id="a"]')!
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
        );
      await settle();
    };
    // The first step after a load puts the canvas's nodes in the store.
    await press();
    const before = [...fd.workflow.nodes];
    const data = before.map((n) => n.data);
    const edges = fd.workflow.edges[0];
    const measured = vi.fn(fd.measureNode!);
    fd.measureNode = measured;

    await press();

    expect(fd.workflow.nodes[0].position.x).toBeGreaterThan(before[0].position.x);
    for (const i of [1, 2]) {
      expect(fd.workflow.nodes[i]).toBe(before[i]);
      expect(fd.workflow.nodes[i].data).toBe(data[i]);
    }
    expect(fd.workflow.edges[0]).toBe(edges);
    expect(measured.mock.calls.flat().filter((id) => id !== 'a')).toEqual([]);
    fd.destroy();
  });

  it('shows a position a host writes in place', async () => {
    const fd = createFlowDropInstance({ id: 'arrow-step-in-place' });
    fd.workflow.initialize(
      workflow([{ ...node('a', 100, 100), selected: true }, node('b', 500, 100)])
    );
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(WorkflowEditor, { target, props: { instance: fd } });
    await settle();
    const card = (id: string) =>
      document.querySelector<HTMLElement>(`.svelte-flow__node[data-id="${id}"]`)!;
    card('a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
    );
    await settle();

    fd.workflow.current!.nodes[1].position.y = 300;
    await settle();

    expect(card('b').style.transform).toContain('300px');
    fd.destroy();
  });
});
