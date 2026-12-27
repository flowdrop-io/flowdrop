/**
 * `features.workflowInterface: false`: a host without a workflow interface gets
 * no way in (tab, port menu, agent tools, commands), and the workflow's
 * `interface` data is still saved as it was loaded.
 */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { flushSync, tick } from 'svelte';
import { mountFlowDropApp, mountWorkflowEditor } from '../../../src/lib/svelte-app.js';
import type { MountedFlowDropApp } from '../../../src/lib/svelte-app.js';
import { createToolRuntime } from '../../../src/lib/webmcp/runtime.js';
import { toToolDefinitions } from '../../../src/lib/chat/toolCatalogue.js';
import { createStoreCommandContext } from '../../../src/lib/commands/storeIntegration.svelte.js';
import { executeCommand } from '../../../src/lib/commands/executor.js';
import { executeBatch } from '../../../src/lib/commands/batch.js';
import { buildPortMenuEntries } from '../../../src/lib/editor/portMenu.js';
import { DEFAULT_PORT_CONFIG } from '../../../src/lib/config/defaultPortConfig.js';
import { mergeFeatures } from '../../../src/lib/types/events.js';
import type { NodeMetadata, Workflow, WorkflowNode } from '../../../src/lib/types/index.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

const textType = {
  node_type_id: 'text_input',
  name: 'Text Input',
  category: 'inputs',
  inputs: [{ id: 'seed', name: 'Seed', type: 'input', dataType: 'string' }],
  outputs: [{ id: 'value', name: 'Value', type: 'output', dataType: 'string' }],
  configSchema: { type: 'object', properties: {} }
} as NodeMetadata;

const node: WorkflowNode = {
  id: 'text_input.1',
  type: 'default',
  position: { x: 0, y: 0 },
  data: { label: 'Text', config: {}, metadata: textType }
} as WorkflowNode;

const published = () => ({
  inputs: [
    { id: 'prompt', dataType: 'string', bindings: [{ nodeId: 'text_input.1', portId: 'seed' }] }
  ],
  outputs: []
});

const makeWorkflow = (): Workflow =>
  ({
    id: 'wf-no-interface',
    name: 'No interface',
    nodes: [structuredClone(node)],
    edges: [],
    interface: published(),
    metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
  }) as Workflow;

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

let app: MountedFlowDropApp | null = null;

afterEach(() => {
  app?.destroy();
  app = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

let seq = 0;

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    flushSync();
    await tick();
    await new Promise((r) => setTimeout(r, 5));
  }
}

async function mountApp(workflowInterface?: boolean) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  app = await mountFlowDropApp(el, {
    instanceId: `no-interface-${++seq}`,
    portConfig: DEFAULT_PORT_CONFIG,
    categories: [],
    nodes: [textType],
    workflow: makeWorkflow(),
    showNavbar: true,
    features: {
      showToasts: false,
      autoSaveDraft: false,
      ...(workflowInterface !== undefined && { workflowInterface })
    }
  });
  await app.runCommand('list nodes');
  await settle();
  return { app, el };
}

async function openWorkflowSettings(el: HTMLElement) {
  el.querySelector<HTMLElement>('[data-testid="navbar-workflow-button"]')!.click();
  await settle();
  const panel = document.querySelector('[data-testid="workflow-settings-panel"]')!;
  return [...panel.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim());
}

const toolsOf = (mounted: MountedFlowDropApp) =>
  toToolDefinitions(createToolRuntime({ instance: mounted.instance, approval: 'auto' }));

const runtimeOf = (mounted: MountedFlowDropApp) =>
  createToolRuntime({ instance: mounted.instance, approval: 'auto' });

describe('features.workflowInterface', () => {
  it('is on by default, also when a host passes the key as undefined', async () => {
    expect(mergeFeatures().workflowInterface).toBe(true);
    const { app, el } = await mountApp();
    expect(app.instance.workflowInterface).toBe(true);
    expect(await openWorkflowSettings(el)).toEqual(['General', 'Interface']);
    expect(document.querySelector('.wf-interface')).not.toBeNull();
    const names = toolsOf(app).map((t) => t.name);
    expect(names).toContain('interface_expose');
    expect(names).toContain('interface_unbind');
    expect((await app.runCommand('interface list')).ok).toBe(true);
  });

  it('off: no Interface tab, and no tab bar for General alone', async () => {
    const { el } = await mountApp(false);
    expect(await openWorkflowSettings(el)).toEqual([]);
    expect(document.querySelector('.wf-settings__bar')).toBeNull();
    expect(
      document.querySelector('[data-testid="workflow-settings-panel"] [role="tabpanel"]')
    ).toBeNull();
    expect(document.querySelector('.wf-interface')).toBeNull();
    expect(document.querySelector('[data-testid="workflow-settings-meta"]')).not.toBeNull();
  });

  it('off: the chat and WebMCP tool list names no interface tool', async () => {
    const { app } = await mountApp(false);
    const tools = toolsOf(app);
    expect(tools.map((t) => t.name).filter((n) => n.startsWith('interface_'))).toEqual([]);

    const schema = (name: string) => tools.find((t) => t.name === name)!.input_schema;
    expect(JSON.stringify(schema('batch'))).not.toContain('interface_');
    expect(JSON.stringify(schema('inspect'))).not.toContain('"interface"');
    expect(tools.find((t) => t.name === 'inspect')!.description).not.toContain('"interface"');

    const runtime = runtimeOf(app);
    const direct = await runtime.runTool('interface_add', { side: 'input', id: 'x' });
    expect(direct.content[0].text).toContain('UNKNOWN_TOOL');
    const batched = await runtime.runTool('batch', {
      commands: [{ type: 'interface_add', side: 'input', id: 'x' }]
    });
    expect(batched.isError).toBe(true);
    expect(app.getWorkflow()!.interface).toEqual(published());
  });

  it('off: interface commands are refused from the host, an agent and a batch', async () => {
    const { app } = await mountApp(false);
    const typed = await app.runCommand('interface add input extra');
    expect(typed).toMatchObject({ ok: false, code: 'UNKNOWN_COMMAND' });
    expect(!typed.ok && typed.error).toContain('no workflow interface');
    expect((await app.runCommand('interface list')).ok).toBe(false);

    const context = createStoreCommandContext([textType], undefined, app.instance, {
      agent: true
    })!;
    const remove = { type: 'interface_remove', side: 'input', id: 'prompt' } as const;
    expect(executeCommand(remove, context).ok).toBe(false);
    expect(executeBatch([remove], context).ok).toBe(false);
    expect(app.getWorkflow()!.interface).toEqual(published());

    const help = await app.runCommand('help');
    expect(help.ok && help.message).not.toContain('interface expose');
    const hide = await app.runCommand('ports hide input text_input.1:seed');
    expect(!hide.ok && hide.error).toContain('published on the workflow interface');
    expect(!hide.ok && hide.error).not.toContain('unbind');
  });

  it('off: the port menu has no publish entries', () => {
    const actions = { connectTo() {}, expose() {}, rename() {}, remove() {} };
    const target = { nodeId: 'text_input.1', direction: 'output', portId: 'value' } as const;
    const ids = (workflowInterface: boolean) =>
      buildPortMenuEntries(makeWorkflow(), target, actions, undefined, {
        workflowInterface
      }).map((entry) => entry.id);
    expect(ids(true)).toContain('interface-expose');
    expect(ids(false)).toEqual(['connect-to']);
  });

  it('off: the interface is saved as it was loaded', async () => {
    const { app } = await mountApp(false);
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 404 }));
    const write = vi
      .spyOn(app.instance.api.client, 'updateWorkflow')
      .mockImplementation(async () => makeWorkflow());
    await app.runCommand('workflow name Renamed');
    expect(await app.save()).toBe(true);
    expect(write.mock.calls[0][1]).toMatchObject({ name: 'Renamed' });
    expect((write.mock.calls[0][1] as Workflow).interface).toEqual(published());
  });

  it.each([
    [undefined, true],
    [false, false]
  ])('mountWorkflowEditor: workflowInterface %s gives %s', async (given, on) => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const editor = await mountWorkflowEditor(el, {
      instanceId: `no-interface-editor-${++seq}`,
      portConfig: DEFAULT_PORT_CONFIG,
      categories: [],
      workflow: makeWorkflow(),
      ...(given !== undefined && { features: { workflowInterface: given } })
    });
    app = editor;
    expect(editor.instance.workflowInterface).toBe(on);
    expect((await editor.runCommand('interface list')).ok).toBe(on);
    editor.destroy();
    app = null;
    expect(editor.instance.workflowInterface).toBe(true);
  });
});
