/**
 * Tidy up slides the cards unless the person prefers reduced motion. Where
 * `window.matchMedia` answers nothing (some embedded browsers and stubbed test
 * environments), that check must read as "no preference", not throw.
 */

import { it, expect, vi, afterEach } from 'vitest';
import { mount, unmount, flushSync, tick } from 'svelte';
import WorkflowEditor from '$lib/components/WorkflowEditor.svelte';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import type { Workflow } from '$lib/types/index.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

const metadata = {
  id: 'step',
  name: 'Step',
  type: 'default',
  inputs: [{ id: 'in', name: 'In', dataType: 'string' }],
  outputs: [{ id: 'out', name: 'Out', dataType: 'string' }]
};

// Three cards on top of each other: Tidy up has something to move.
const workflow = {
  id: 'wf',
  name: 'Overlapping',
  nodes: ['a', 'b', 'c'].map((id) => ({
    id,
    type: 'universalNode',
    position: { x: 0, y: 0 },
    width: 200,
    height: 100,
    data: { label: id, config: {}, metadata }
  })),
  edges: [],
  metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
} as unknown as Workflow;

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

it('tidies up without throwing when matchMedia returns undefined', async () => {
  vi.spyOn(window, 'matchMedia').mockImplementation(() => undefined as unknown as MediaQueryList);
  const errors: unknown[] = [];
  const onRejection = (reason: unknown) => errors.push(reason);
  process.on('unhandledRejection', onRejection);
  try {
    const fd = createFlowDropInstance({ id: 'tidy-match-media' });
    fd.workflow.initialize(workflow);
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(WorkflowEditor, { target, props: { instance: fd } as never });
    await settle();

    const tidy = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Tidy up' || b.getAttribute('aria-label') === 'Tidy up'
    );
    expect(tidy).toBeDefined();
    tidy?.click();
    await settle();

    expect(errors).toEqual([]);
    const positions = fd.workflow.nodes.map((n) => `${n.position.x},${n.position.y}`);
    expect(new Set(positions).size).toBe(3);
    fd.destroy();
  } finally {
    process.off('unhandledRejection', onRejection);
  }
});
