/**
 * The "Saved with warnings" notice does not outlive the editor, or stay over
 * another workflow.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import { mountFlowDropApp, mountWorkflowEditor } from '../../../src/lib/svelte-app.js';
import { carrySaveWarnings } from '$lib/utils/saveWarnings.js';
import { showCarriedSaveWarnings } from '$lib/services/globalSave.js';
import { dismissToast, showWarning } from '$lib/services/toastService.js';
import { DEFAULT_PORT_CONFIG } from '$lib/config/defaultPortConfig.js';
import type { Workflow } from '$lib/types/index.js';

vi.mock('$lib/services/toastService.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('$lib/services/toastService.js')>()),
  showWarning: vi.fn(() => 'shown'),
  dismissToast: vi.fn()
}));

const workflow = (id: string): Workflow => ({
  id,
  name: id,
  nodes: [],
  edges: [],
  metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
});

const options = {
  workflow: workflow('wf-1'),
  nodes: [],
  portConfig: DEFAULT_PORT_CONFIG,
  categories: [],
  features: { autoSaveDraft: false }
};

/** Show a notice about the workflow and give its toast id. */
function notice(app: Awaited<ReturnType<typeof mountFlowDropApp>>, about: string): string {
  carrySaveWarnings(about, [{ code: 'c', message: 'M' }]);
  showCarriedSaveWarnings(app.instance, about);
  return vi.mocked(showWarning).mock.calls.at(-1)![1]!.id!;
}

beforeEach(() => {
  window.matchMedia = ((query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {}
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
  vi.spyOn(window, 'fetch').mockRejectedValue(new Error('no network'));
  vi.mocked(dismissToast).mockClear();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('the save warnings notice', () => {
  it.each([
    ['mountFlowDropApp', mountFlowDropApp],
    ['mountWorkflowEditor', mountWorkflowEditor]
  ])('is closed by destroy() of %s', async (_name, mountApp) => {
    const app = await mountApp(document.body.appendChild(document.createElement('div')), options);
    const id = notice(app, 'wf-1');

    app.destroy();

    expect(dismissToast).toHaveBeenCalledWith(id);
  });

  it('is closed when another workflow is loaded, not when the same one is', async () => {
    const el = document.body.appendChild(document.createElement('div'));
    const app = await mountFlowDropApp(el, options);
    flushSync();
    const id = notice(app, 'wf-1');

    app.instance.workflow.initialize(workflow('wf-1'));
    flushSync();
    expect(dismissToast).not.toHaveBeenCalledWith(id);

    app.instance.workflow.initialize(workflow('wf-2'));
    flushSync();
    expect(dismissToast).toHaveBeenCalledWith(id);
    app.destroy();
  });
});
