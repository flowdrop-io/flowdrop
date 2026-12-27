/** The first save gives a new workflow its id: the canvas stays as it is. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, unmount, flushSync, tick } from 'svelte';
import { workflow, node } from '../utils/swimlanes/fixtures.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

const { default: WorkflowEditor } = await import('$lib/components/WorkflowEditor.svelte');
const { createFlowDropInstance } = await import('$lib/stores/instanceContainer.svelte.js');

let app: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    flushSync();
    await tick();
    await new Promise((r) => setTimeout(r, 5));
  }
}
const canvas = () => document.querySelector('.svelte-flow');
const flow = (id: string) => ({
  ...workflow([{ ...node('a', 100, 60), selected: true }, node('b', 400, 60)]),
  id
});

describe('WorkflowEditor when a save gives the workflow its id', () => {
  async function open(name: string) {
    const fd = createFlowDropInstance({ id: name });
    fd.workflow.initialize(flow(''));
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(WorkflowEditor, { target, props: { instance: fd } as never });
    await settle();
    return fd;
  }

  it('keeps the canvas, and undo after it too', async () => {
    const fd = await open('first-save');
    fd.workflow.addNode(node('c', 700, 60));
    await settle();
    const before = canvas();
    expect(before).not.toBeNull();

    fd.workflow.acknowledgeServer({ id: 'server-1', revision: '1' });
    await settle();
    expect(fd.workflow.id).toBe('server-1');
    expect(canvas()).toBe(before);

    fd.historyBindings.undo();
    await settle();
    expect(document.querySelectorAll('.svelte-flow__node')).toHaveLength(2);
    expect(fd.workflow.id).toBe('server-1');
    expect(canvas()).toBe(before);
    fd.destroy();
  });

  it('is a new canvas for another workflow', async () => {
    const fd = await open('other-workflow');
    fd.workflow.acknowledgeServer({ id: 'server-1' });
    await settle();
    const before = canvas();
    fd.workflow.initialize(flow('other'));
    await settle();
    expect(canvas()).not.toBe(before);
    fd.destroy();
  });

  it('is a new canvas for the next new workflow', async () => {
    const fd = await open('next-new');
    fd.workflow.acknowledgeServer({ id: 'server-1' });
    await settle();
    const before = canvas();
    fd.workflow.initialize(flow(''));
    await settle();
    expect(canvas()).not.toBe(before);
    // And that one keeps its canvas over its own first save.
    const next = canvas();
    fd.workflow.acknowledgeServer({ id: 'server-2' });
    await settle();
    expect(canvas()).toBe(next);
    fd.destroy();
  });

  it('keeps the canvas of a workflow that came without an id at all', async () => {
    const fd = createFlowDropInstance({ id: 'no-id' });
    const { id: _id, ...bare } = flow('');
    fd.workflow.initialize(bare as never);
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(WorkflowEditor, { target, props: { instance: fd } as never });
    await settle();
    expect(document.querySelectorAll('.svelte-flow__node')).toHaveLength(2);
    const before = canvas();
    fd.workflow.acknowledgeServer({ id: 'server-1' });
    await settle();
    expect(canvas()).toBe(before);
    fd.destroy();
  });
});
