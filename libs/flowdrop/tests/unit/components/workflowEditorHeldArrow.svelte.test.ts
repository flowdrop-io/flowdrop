/**
 * A held arrow key has moved cards and not yet made its undo step. Whatever
 * comes then (undo, redo, the Console) finds the step made.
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
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    flushSync();
    await tick();
    await new Promise((r) => setTimeout(r, 5));
  }
}

const key = (type: string, name: string, on: Element | Window, init: KeyboardEventInit = {}) =>
  on.dispatchEvent(
    new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true, ...init })
  );

async function open(id: string) {
  const fd = createFlowDropInstance({ id });
  fd.workflow.initialize(workflow([{ ...node('a', 100, 100), selected: true }]));
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(WorkflowEditor, { target, props: { instance: fd } });
  await settle();
  const card = () => document.querySelector('.svelte-flow__node[data-id="a"]')!;
  const press = async () => {
    key('keydown', 'ArrowRight', card());
    await settle();
  };
  const x = () => fd.workflow.nodes[0].position.x;
  /** One move made and released, and a second one still held. */
  const moveAndHold = async () => {
    await press();
    key('keyup', 'ArrowRight', window);
    const first = x();
    await press();
    return { first, held: x() };
  };
  return { fd, card, moveAndHold, x };
}

describe('WorkflowEditor, undo and redo while an arrow is held', () => {
  it('undoes the held move only, and the release keeps the redo', async () => {
    const { fd, card, moveAndHold, x } = await open('held-keys');
    const { first, held } = await moveAndHold();

    key('keydown', 'z', card(), { ctrlKey: true });
    await settle();
    expect(x()).toBe(first);
    key('keyup', 'ArrowRight', window);
    await settle();

    expect(fd.historyBindings.redo()).toBe(true);
    expect(x()).toBe(held);
    fd.destroy();
  });

  it('does the same for the toolbar and the host, which go through the bindings', async () => {
    const { fd, moveAndHold, x } = await open('held-bindings');
    const { first } = await moveAndHold();

    fd.historyBindings.undo();
    await settle();
    expect(x()).toBe(first);
    fd.destroy();
  });

  it('has nothing to redo over a held move', async () => {
    const { fd, moveAndHold, x } = await open('held-redo');
    const { held } = await moveAndHold();

    expect(fd.historyBindings.redo()).toBe(false);
    expect(x()).toBe(held);
    fd.destroy();
  });

  for (const [how, leave] of [
    ['the keyboard goes to a field', (field: HTMLInputElement) => field.focus()],
    [
      'the pointer is pressed',
      (field: HTMLInputElement) => field.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    ]
  ] as const) {
    it(`makes the step when ${how}, as before a Console undo`, async () => {
      const { fd, moveAndHold, x } = await open(`held-${how.replaceAll(' ', '-')}`);
      const { first } = await moveAndHold();
      const field = document.body.appendChild(document.createElement('input'));

      leave(field);
      // What the Console's `undo` calls.
      fd.workflow.actions.restoreFromHistory(fd.history.undo()!);
      await settle();
      expect(x()).toBe(first);
      fd.destroy();
    });
  }
});

describe('WorkflowEditor, a lock while an arrow is held', () => {
  it('keeps the move as an undo step', async () => {
    const { fd, moveAndHold, x } = await open('held-lock');
    const { first, held } = await moveAndHold();

    fd.lock.set({ reasons: [{ kind: 'in_use', message: 'Used.' }], actions: [] });
    key('keyup', 'ArrowRight', window);
    await settle();
    fd.lock.clear();
    await settle();

    expect(x()).toBe(held);
    fd.historyBindings.undo();
    await settle();
    expect(x()).toBe(first);
    fd.destroy();
  });
});
