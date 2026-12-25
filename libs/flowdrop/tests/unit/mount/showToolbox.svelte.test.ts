/** Both mounts take `showToolbox` to hide the canvas toolbox. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { mountWorkflowEditor } from '../../../src/lib/svelte-app.js';
import { DEFAULT_PORT_CONFIG } from '../../../src/lib/config/defaultPortConfig.js';
import type { Workflow } from '../../../src/lib/types/index.js';

const empty = (): Workflow => ({
  id: 'toolbox',
  name: 'Toolbox',
  nodes: [],
  edges: [],
  metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
});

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
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('mountWorkflowEditor: showToolbox', () => {
  it.each([
    [undefined, true],
    [false, false]
  ])('showToolbox %s: the toolbox is there is %s', async (showToolbox, there) => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const app = await mountWorkflowEditor(el, {
      instanceId: `toolbox-${String(showToolbox)}`,
      workflow: empty(),
      portConfig: DEFAULT_PORT_CONFIG,
      categories: [],
      showToolbox
    });
    await app.runCommand('list nodes');
    expect(el.querySelector('[data-testid="canvas-toolbox"]') !== null).toBe(there);
    app.destroy();
  });
});
