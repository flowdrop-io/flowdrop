/**
 * A host can keep a node's config panel closed (`onBeforeConfigOpen`), and a type
 * can have none (`configEdit.hidePanel`), whichever way the panel was asked for.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import { mountFlowDropApp, type MountedFlowDropApp } from '../../../src/lib/svelte-app.js';
import type { NodeMetadata, Workflow, WorkflowNode } from '../../../src/lib/types/index.js';
import { DEFAULT_PORT_CONFIG } from '../../../src/lib/config/defaultPortConfig.js';

const textType = {
  node_type_id: 'text_input',
  name: 'Text Input',
  category: 'inputs',
  inputs: [],
  outputs: [{ id: 'value', name: 'Value', type: 'output', dataType: 'string' }],
  configSchema: { type: 'object', properties: { text: { type: 'string', title: 'Text' } } }
} as unknown as NodeMetadata;
const externalType = {
  ...textType,
  node_type_id: 'external',
  configEdit: { hidePanel: true }
} as NodeMetadata;

const node = (id: string, metadata = textType) =>
  ({
    id,
    type: 'universalNode',
    position: { x: 0, y: 0 },
    data: { label: id, config: {}, metadata }
  }) as WorkflowNode;

let app: MountedFlowDropApp;
let el: HTMLElement;
let seq = 0;

async function mountApp(extra: Partial<Parameters<typeof mountFlowDropApp>[1]> = {}) {
  el = document.createElement('div');
  document.body.appendChild(el);
  app = await mountFlowDropApp(el, {
    instanceId: `config-open-${++seq}`,
    portConfig: DEFAULT_PORT_CONFIG,
    categories: [],
    nodes: [textType, externalType],
    workflow: {
      id: 'wf',
      name: 'W',
      nodes: [node('text_input.1'), node('text_input.2'), node('external.1', externalType)],
      edges: [],
      metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
    } as unknown as Workflow,
    features: { showToasts: false, autoSaveDraft: false },
    ...extra
  });
  flushSync();
}

/** Ask for a node's panel, as the console or an agent would. False when it was refused. */
const open = async (nodeId: string) => {
  const result = await app.runCommand({ type: 'config_open', nodeId });
  flushSync();
  return result.ok;
};
const panelId = () => el.querySelector('.readonly-details__id')?.textContent ?? null;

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
  app?.destroy();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('onBeforeConfigOpen', () => {
  it('opens without a handler, and with one that says nothing', async () => {
    await mountApp();
    await open('text_input.1');
    expect(panelId()).toBe('text_input.1');
    app.destroy();

    const ask = vi.fn();
    await mountApp({ eventHandlers: { onBeforeConfigOpen: ask } });
    await open('text_input.1');
    expect(panelId()).toBe('text_input.1');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0]).toMatchObject({
      id: 'text_input.1',
      data: { label: 'text_input.1' }
    });
  });

  it('keeps the panel closed on false, and closes the one of another node', async () => {
    await mountApp({
      eventHandlers: { onBeforeConfigOpen: (n) => n.id !== 'text_input.2' }
    });
    expect(await open('text_input.2')).toBe(false);
    expect(panelId()).toBeNull();
    expect(await open('text_input.1')).toBe(true);
    await open('text_input.2');
    expect(panelId()).toBeNull();
  });

  it('does not ask when an open panel closes', async () => {
    const ask = vi.fn();
    await mountApp({ eventHandlers: { onBeforeConfigOpen: ask } });
    await open('text_input.1');
    await open('text_input.1');
    expect(panelId()).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks when a command selects a node, which shows its panel', async () => {
    await mountApp({
      eventHandlers: { onBeforeConfigOpen: (n) => n.id !== 'text_input.2' }
    });
    const select = async (nodeId: string) => {
      const result = await app.runCommand({ type: 'select_node', nodeId });
      flushSync();
      return result;
    };
    // Not an error: a batch would undo its edits for it.
    expect(await select('text_input.2')).toMatchObject({
      ok: true,
      message: expect.stringContaining('stays closed')
    });
    expect(panelId()).toBeNull();
    expect(await select('text_input.1')).toMatchObject({ ok: true });
    expect(panelId()).toBe('text_input.1');
    await select('text_input.2');
    expect(panelId()).toBeNull();
  });

  it('opens when the handler throws: a bug in the host does not lock people out', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mountApp({
      eventHandlers: {
        onBeforeConfigOpen: () => {
          throw new Error('host bug');
        }
      }
    });
    await open('text_input.1');
    expect(panelId()).toBe('text_input.1');
  });

  it('tells an agent or the console that the panel stayed closed', async () => {
    await mountApp({ eventHandlers: { onBeforeConfigOpen: () => false } });
    const result = await app.runCommand({ type: 'config_open', nodeId: 'text_input.1' });
    expect(result).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });
});

describe('configEdit.hidePanel', () => {
  it('follows the type list, not the copy saved with the node', async () => {
    await mountApp({
      nodes: [{ ...textType, configEdit: { hidePanel: true } } as NodeMetadata, externalType]
    });
    expect(await open('text_input.1')).toBe(false);
    expect(panelId()).toBeNull();
  });

  it('keeps the panel closed for the type, after asking the host', async () => {
    const ask = vi.fn();
    await mountApp({ eventHandlers: { onBeforeConfigOpen: ask } });
    expect(await open('external.1')).toBe(false);
    expect(panelId()).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('warns about a promise, and does not wait for it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await mountApp({
      eventHandlers: { onBeforeConfigOpen: (async () => false) as unknown as () => boolean }
    });
    expect(await open('text_input.1')).toBe(true);
    expect(panelId()).not.toBeNull();
    expect(warn.mock.calls.flat().join(' ')).toContain('onBeforeConfigOpen returned a promise');
  });
});
