/**
 * A read-only or locked mount cannot edit, so it leaves a stored browser draft
 * for a later editable visit: it neither deletes nor writes one. Opting out of
 * browser drafts deletes it on every mount.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mountFlowDropApp } from '$lib/svelte-app.js';
import { getDraftStorageKey, saveDraft } from '$lib/services/draftStorage.js';
import { DEFAULT_DRAFT_PREFIX } from '$lib/stores/instanceContainer.svelte.js';
import { DEFAULT_PORT_CONFIG } from '$lib/config/defaultPortConfig.js';
import { updateSettings } from '$lib/stores/settingsStore.svelte.js';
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

const key = getDraftStorageKey(workflow.id, 'test-only-draft');

async function mountOverDraft(options: Record<string, unknown>) {
  saveDraft({ ...workflow, name: 'Unsaved work' }, key, storage);
  const el = document.createElement('div');
  document.body.appendChild(el);
  return mountFlowDropApp(el, {
    workflow: structuredClone(workflow),
    portConfig: DEFAULT_PORT_CONFIG,
    draftStorageKey: 'test-only-draft',
    draftStorage: storage,
    features: { showToasts: false, autoSaveDraftInterval: INTERVAL },
    instanceId: `draft-${Math.random()}`,
    ...options
  });
}

/** Mount over a stored draft, let autosave tick, and say whether the draft is left. */
async function draftSurvives(options: Record<string, unknown>): Promise<boolean> {
  const app = await mountOverDraft(options);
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

describe('opting out of browser drafts', () => {
  afterEach(() => updateSettings({ behavior: { storeDraftsInBrowser: true } }));

  for (const mode of ['edit', 'readonly', 'locked']) {
    it(`deletes the stored draft with mode ${mode}`, async () => {
      const app = await mountOverDraft({ mode });
      expect(stored.has(key)).toBe(true);
      updateSettings({ behavior: { storeDraftsInBrowser: false } });
      expect(stored.has(key)).toBe(false);
      app.destroy();
    });
  }

  it('deletes a 1.x draft of the default instance too, which no migration moved', async () => {
    const legacy = getDraftStorageKey(workflow.id, undefined, DEFAULT_DRAFT_PREFIX);
    saveDraft(workflow, legacy, storage);
    const app = await mountOverDraft({
      mode: 'readonly',
      instanceId: undefined,
      draftStorageKey: undefined
    });
    expect(stored.has(legacy)).toBe(true);
    updateSettings({ behavior: { storeDraftsInBrowser: false } });
    expect(stored.has(legacy)).toBe(false);
    app.destroy();
  });

  it('is no longer heard after destroy', async () => {
    const app = await mountOverDraft({ mode: 'readonly' });
    app.destroy();
    updateSettings({ behavior: { storeDraftsInBrowser: false } });
    expect(stored.has(key)).toBe(true);
  });
});
