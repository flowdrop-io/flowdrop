/**
 * A read-only or locked mount cannot edit, so it leaves a stored browser draft
 * for a later editable visit: it neither deletes nor writes one.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mountFlowDropApp } from '$lib/svelte-app.js';
import { getDraftStorageKey, saveDraft } from '$lib/services/draftStorage.js';
import { DEFAULT_PORT_CONFIG } from '$lib/config/defaultPortConfig.js';
import type { Workflow } from '$lib/types/index.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

const workflow: Workflow = {
  id: 'wf-draft',
  name: 'Stored',
  nodes: [],
  edges: [],
  metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
};

const INTERVAL = 20;

/** The shared setup mocks localStorage away, so the drafts live in a map here. */
const stored = new Map<string, string>();
const storage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
  keys: () => [...stored.keys()]
};

beforeEach(() => {
  window.matchMedia = ((query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {}
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  stored.clear();
});

/** Mount over a stored draft, let autosave tick, and say whether the draft is left. */
async function draftSurvives(options: Record<string, unknown>): Promise<boolean> {
  const key = getDraftStorageKey(workflow.id, 'test-only-draft');
  saveDraft({ ...workflow, name: 'Unsaved work' }, key, storage);
  const el = document.createElement('div');
  document.body.appendChild(el);
  const app = await mountFlowDropApp(el, {
    workflow: structuredClone(workflow),
    portConfig: DEFAULT_PORT_CONFIG,
    draftStorageKey: 'test-only-draft',
    draftStorage: storage,
    features: { showToasts: false, autoSaveDraftInterval: INTERVAL },
    instanceId: `draft-${Math.random()}`,
    ...options
  });
  const before = stored.get(key);
  await new Promise((r) => setTimeout(r, INTERVAL * 6));
  app.markAsSaved();
  const whileMounted = stored.get(key) === before;
  app.destroy();
  return whileMounted && stored.get(key) === before;
}

describe('browser drafts on a mount that cannot edit', () => {
  for (const mode of ['readonly', 'locked']) {
    for (const testWhenLocked of [false, true]) {
      it(`keeps the draft with mode ${mode}, testWhenLocked ${testWhenLocked}`, async () => {
        expect(await draftSurvives({ mode, testWhenLocked })).toBe(true);
      });
    }
  }

  // The control: the same calls do drop the draft of an ordinary mount.
  it('drops it on an editable mount, as before', async () => {
    expect(await draftSurvives({})).toBe(false);
  });
});
