/**
 * The host's save hooks on a save made through the mounted app (`app.save()`).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mountFlowDropApp } from '../../../src/lib/svelte-app.js';
import type { NodeMetadata, Workflow, WorkflowNode } from '../../../src/lib/types/index.js';
import { DEFAULT_PORT_CONFIG } from '../../../src/lib/config/defaultPortConfig.js';

const textType = {
  node_type_id: 'text_input',
  name: 'Text Input',
  category: 'inputs',
  inputs: [],
  outputs: [{ id: 'value', name: 'Value', type: 'output', dataType: 'string' }],
  configSchema: { type: 'object', properties: {} }
} as NodeMetadata;

function node(id: string): WorkflowNode {
  return {
    id,
    type: 'default',
    position: { x: 0, y: 0 },
    data: { label: id, config: {}, metadata: textType }
  } as WorkflowNode;
}

const makeWorkflow = (): Workflow =>
  ({
    id: 'wf-app-save',
    name: 'App save',
    nodes: [node('a.1'), node('b.1')],
    edges: [{ id: 'e1', source: 'a.1', target: 'b.1' }],
    metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
  }) as Workflow;

let seq = 0;

async function mountApp(extra: Partial<Parameters<typeof mountFlowDropApp>[1]> = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const { features, ...rest } = extra;
  return mountFlowDropApp(el, {
    instanceId: `app-save-${++seq}`,
    portConfig: DEFAULT_PORT_CONFIG,
    categories: [],
    nodes: [textType],
    workflow: makeWorkflow(),
    features: { showToasts: false, autoSaveDraft: false, ...features },
    ...rest
  });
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
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('app.save()', () => {
  async function savingApp(warnings?: { code: string; message: string }[]) {
    const onAfterSave = vi.fn().mockResolvedValue(undefined);
    const app = await mountApp({ eventHandlers: { onAfterSave } });
    // A backend without the impact route: the save asks nothing.
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 404 }));
    vi.spyOn(app.instance.api.client, 'updateWorkflow').mockImplementation(
      async () => ({ ...makeWorkflow(), ...(warnings && { warnings }) }) as Workflow
    );
    return { app, onAfterSave };
  }

  it('calls onAfterSave once with the saved workflow', async () => {
    const { app, onAfterSave } = await savingApp();
    expect(await app.save()).toBe(true);
    expect(onAfterSave).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'wf-app-save' })
    );
    app.destroy();
  });

  it('hands over the warnings, and calls it once for two calls at once', async () => {
    const warnings = [{ code: 'c', message: 'M' }];
    const { app, onAfterSave } = await savingApp(warnings);
    await Promise.all([app.save(), app.save()]);
    expect(onAfterSave).toHaveBeenCalledExactlyOnceWith(expect.anything(), { warnings });
    app.destroy();
  });

  it('writes without asking onBeforeSave, where a host may have held the save back', async () => {
    const { app } = await savingApp();
    app.destroy();
    const onBeforeSave = vi.fn().mockResolvedValue(false);
    const held = await mountApp({ eventHandlers: { onBeforeSave } });
    const write = vi
      .spyOn(held.instance.api.client, 'updateWorkflow')
      .mockImplementation(async () => makeWorkflow());
    expect(await held.save()).toBe(true);
    expect(write).toHaveBeenCalledOnce();
    expect(onBeforeSave).not.toHaveBeenCalled();
    held.destroy();
  });

  it('reports a failed save to onSaveError and onApiError', async () => {
    const onSaveError = vi.fn().mockResolvedValue(undefined);
    const onApiError = vi.fn().mockReturnValue(true);
    const app = await mountApp({ eventHandlers: { onSaveError, onApiError } });
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 404 }));
    vi.spyOn(app.instance.api.client, 'updateWorkflow').mockRejectedValue(new Error('down'));
    await expect(app.save()).rejects.toThrow('down');
    expect(onSaveError).toHaveBeenCalledOnce();
    expect(onApiError).toHaveBeenCalledExactlyOnceWith(expect.any(Error), 'save');
    app.destroy();
  });
});

describe('the draft of a new workflow', () => {
  it('moves to the key of the workflow with the Save button, and keeps an edit made meanwhile', async () => {
    const items = new Map<string, string>();
    const app = await mountApp({
      workflow: { ...makeWorkflow(), id: '' },
      showNavbar: true,
      features: { autoSaveDraft: true, autoSaveDraftInterval: 20 },
      draftStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
        keys: () => [...items.keys()]
      }
    });
    const store = app.instance.workflow;
    await vi.waitFor(() => expect(store.nodes).toHaveLength(2));
    store.addNode(node('c.1'));
    await vi.waitFor(() => expect([...items.keys()]).toEqual([expect.stringMatching(/:new$/)]));
    vi.spyOn(app.instance.api.client, 'saveWorkflow').mockImplementation(async (sent) => {
      store.addNode(node('d.1'));
      return { ...sent, id: 'server-1' };
    });
    // The editor's own save, as the Save button and autosave call it.
    const button = [...document.querySelectorAll('button, a')].find(
      (el) => el.textContent?.trim() === 'Save'
    ) as HTMLElement;
    button.click();
    await vi.waitFor(() => expect(store.current?.id).toBe('server-1'));
    expect(store.isDirty).toBe(true);
    await vi.waitFor(() => {
      expect([...items.keys()]).toEqual([expect.stringMatching(/:server-1$/)]);
      const draft = JSON.parse([...items.values()][0]).workflow;
      expect(draft.id).toBe('server-1');
      expect(draft.nodes.map((n: WorkflowNode) => n.id)).toContain('d.1');
    });
    app.destroy();
  });

  it('is gone after app.save(), also when the answer names no id', async () => {
    const items = new Map<string, string>();
    const app = await mountApp({
      features: { autoSaveDraft: true, autoSaveDraftInterval: 60_000 },
      draftStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
        keys: () => [...items.keys()]
      }
    });
    const store = app.instance.workflow;
    await vi.waitFor(() => expect(store.nodes).toHaveLength(2));
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 404 }));
    vi.spyOn(app.instance.api.client, 'updateWorkflow').mockResolvedValue({} as Workflow);
    const key = `flowdrop:draft:app-save-${seq}:wf-app-save`;
    items.set(key, JSON.stringify({ workflow: makeWorkflow(), metadata: { savedAt: '' } }));
    expect(await app.save()).toBe(true);
    expect([...items.keys()]).toEqual([]);
    app.destroy();
  });
});
