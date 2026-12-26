/**
 * The editor shows the warnings carried to a saved copy once, when that copy
 * has loaded.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, unmount, flushSync, tick } from 'svelte';
import App from '$lib/components/App.svelte';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { DEFAULT_PORT_CONFIG } from '$lib/config/defaultPortConfig.js';
import { carrySaveWarnings } from '$lib/utils/saveWarnings.js';
import { showWarning } from '$lib/services/toastService.js';
import type { Workflow } from '$lib/types/index.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

vi.mock('$lib/services/toastService.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('$lib/services/toastService.js')>()),
  showWarning: vi.fn()
}));

window.matchMedia = ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {}
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const workflow = {
  id: 'copy-9',
  name: 'Copy',
  nodes: [],
  edges: [],
  metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
} as unknown as Workflow;

let app: ReturnType<typeof mount> | null = null;
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
});

/** Mount the editor on the workflow and wait until it has loaded. */
async function open(showToasts: boolean): Promise<void> {
  const fd = createFlowDropInstance({ id: `carried-${showToasts}` });
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(App, {
    target,
    props: {
      instance: fd,
      workflow,
      portConfig: DEFAULT_PORT_CONFIG,
      features: { showToasts, autoSaveDraft: false }
    } as never
  });
  for (let i = 0; i < 300 && fd.workflow.current?.id !== workflow.id; i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  expect(fd.workflow.current?.id).toBe(workflow.id);
  flushSync();
  await tick();
}

describe('App carried save warnings', () => {
  it('shows them once and removes the entry', async () => {
    carrySaveWarnings('copy-9', [{ code: 'c', message: 'Needs an approval.' }]);

    await open(true);

    expect(showWarning).toHaveBeenCalledTimes(1);
    expect(showWarning).toHaveBeenCalledWith(
      expect.objectContaining({ details: ['Needs an approval.'] }),
      { id: expect.any(String) }
    );
    expect(sessionStorage.length).toBe(0);
  });

  it('shows nothing when toasts are off', async () => {
    carrySaveWarnings('copy-9', [{ code: 'c', message: 'Needs an approval.' }]);

    await open(false);

    expect(showWarning).not.toHaveBeenCalled();
  });
});
