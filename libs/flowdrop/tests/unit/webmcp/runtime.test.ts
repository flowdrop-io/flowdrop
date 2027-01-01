/**
 * The tool runtime on its own — `runTool(name, input)` without a WebMCP
 * registration, the way the chat panel uses it. The registration's behaviour
 * (gate, batch, host tools) is pinned in attach.test.ts through the same
 * runtime; this file covers what only a direct caller sees.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createFlowDropInstance } from '../../../src/lib/stores/instanceContainer.svelte.js';
import { createToolRuntime, buildHostToolDescriptors } from '../../../src/lib/webmcp/runtime.js';
import { provideTestBlocker } from '../../../src/lib/stores/editorModeStore.svelte.js';
import { resetSettings, updateSettings } from '../../../src/lib/stores/settingsStore.svelte.js';
import type { NodeMetadata, Workflow } from '../../../src/lib/types/index.js';

const textIn: NodeMetadata = {
  node_type_id: 'text_input',
  name: 'Text Input',
  category: 'inputs',
  inputs: [],
  outputs: [{ id: 'value', name: 'Value', type: 'output', dataType: 'string' }],
  configSchema: { type: 'object', properties: { defaultValue: { type: 'string' } } }
} as NodeMetadata;

function workflow(): Workflow {
  return {
    id: 'wf-1',
    name: 'Runtime',
    nodes: [],
    edges: [],
    metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
  };
}

function setup(extra: Partial<Parameters<typeof createToolRuntime>[0]> = {}) {
  const instance = createFlowDropInstance({ id: `rt-${Math.random().toString(36).slice(2)}` });
  instance.workflow.initialize(workflow());
  const runtime = createToolRuntime({ instance, nodeTypes: [textIn], approval: 'auto', ...extra });
  return { instance, runtime };
}

const parse = (r: { content: Array<{ text: string }> }) =>
  JSON.parse(r.content[0].text) as Record<string, unknown>;

beforeEach(async () => {
  await resetSettings();
});
afterEach(async () => {
  await resetSettings();
});

describe('createToolRuntime', () => {
  it('runs an editor tool by bare verb and answers the stripped result', async () => {
    const { instance, runtime } = setup();
    const out = parse(await runtime.runTool('add_node', { nodeTypeId: 'text_input' }));
    expect(out.ok).toBe(true);
    expect(instance.workflow.current?.nodes).toHaveLength(1);
  });

  it('answers UNKNOWN_TOOL for a name it has not got, listing what it has', async () => {
    const { runtime } = setup();
    const res = await runtime.runTool('teleport', {});
    expect(res.isError).toBe(true);
    const out = parse(res);
    expect(out.code).toBe('UNKNOWN_TOOL');
    expect(String(out.error)).toContain('add_node');
  });

  it('answers UNKNOWN_TOOL for a host tool whose hook is missing', async () => {
    const { runtime } = setup();
    expect(parse(await runtime.runTool('save', {})).code).toBe('UNKNOWN_TOOL');
    // Only the editor-mode tools, which need no hook.
    expect(runtime.hostTools.map((t) => t.verb)).toEqual(['get_editor_mode', 'set_editor_mode']);
  });

  it('runs save through the hook once it is present', async () => {
    const onSave = vi.fn(async () => undefined);
    const { runtime } = setup({ hooks: { onSave } });
    expect(runtime.hostTools.map((t) => t.verb)).toEqual([
      'save',
      'get_editor_mode',
      'set_editor_mode'
    ]);
    const out = parse(await runtime.runTool('save', {}));
    expect(out.ok).toBe(true);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('asks the gate for a mutating call and relays a rejection as REJECTED', async () => {
    const approval = vi.fn(async () => false);
    const { instance, runtime } = setup({ approval });
    const out = parse(await runtime.runTool('add_node', { nodeTypeId: 'text_input' }));
    expect(out.code).toBe('REJECTED');
    expect(approval).toHaveBeenCalledTimes(1);
    expect(instance.workflow.current?.nodes).toHaveLength(0);
    // A read never asks.
    parse(await runtime.runTool('list_nodes', {}));
    expect(approval).toHaveBeenCalledTimes(1);
  });

  it('preview says what a call would do without doing it', () => {
    const { instance, runtime } = setup({
      hooks: { onSave: async () => undefined },
      approval: 'confirm'
    });
    const single = runtime.preview('add_node', { nodeTypeId: 'text_input' });
    expect(single?.mutating).toBe(true);
    expect(single?.asks).toBe(true);
    expect(single?.commands.map((c) => c.type)).toEqual(['add_node']);
    expect(runtime.preview('list_nodes', {})?.mutating).toBe(false);
    expect(runtime.preview('list_nodes', {})?.asks).toBe(false);
    expect(runtime.preview('save', {})).toEqual({
      commands: [],
      skipped: [],
      mutating: true,
      consequential: true,
      asks: true
    });
    expect(runtime.preview('nope', {})).toBeNull();
    expect(runtime.preview('add_node', { bogus: 1 })).toBeNull();
    expect(instance.workflow.current?.nodes).toHaveLength(0);
  });

  it('preview reports what runTool will do: the layout opt-out and an auto policy', () => {
    const { runtime } = setup();
    // approval: 'auto' — a mutating call never waits on anyone.
    expect(runtime.preview('add_node', { nodeTypeId: 'text_input' })?.asks).toBe(false);

    updateSettings({ behavior: { chatAllowLayoutChanges: false } });
    const skipped = runtime.preview('beautify_layout', {});
    expect(skipped?.commands).toEqual([]);
    expect(skipped?.skipped.map((c) => c.type)).toEqual(['beautify_layout']);
    // Nothing left to gate, so it neither mutates nor asks.
    expect(skipped?.mutating).toBe(false);
    expect(skipped?.asks).toBe(false);

    // The per-node tidy is a layout change too: the same opt-out covers it.
    const node = runtime.preview('beautify_node', { nodeId: 'a.1' });
    expect(node?.commands).toEqual([]);
    expect(node?.skipped.map((c) => c.type)).toEqual(['beautify_node']);
    // Reading the layout is not a change, so the opt-out leaves it alone.
    expect(runtime.preview('inspect_node_layout', { nodeId: 'a.1' })?.mutating).toBe(false);

    const mixed = runtime.preview('batch', {
      commands: [{ type: 'beautify_layout' }, { type: 'add_node', nodeTypeId: 'text_input' }]
    });
    expect(mixed?.commands.map((c) => c.type)).toEqual(['add_node']);
    expect(mixed?.skipped).toHaveLength(1);
    expect(mixed?.mutating).toBe(true);
  });

  it('preview.asks goes false once the person pre-approved edits, never for save', () => {
    const request = vi.fn(async () => true);
    const gate = { request, busy: false, asks: true, editsPreApproved: true, dispose: vi.fn() };
    const { runtime } = setup({ gate, hooks: { onSave: async () => undefined } });
    expect(runtime.preview('add_node', { nodeTypeId: 'text_input' })?.asks).toBe(false);
    expect(runtime.preview('save', {})?.asks).toBe(true);
  });

  it('preview.asks follows a shared gate that never asks, instead of assuming it does', () => {
    const request = vi.fn(async () => true);
    // A gate another surface built under approval: 'auto'.
    const gate = { request, busy: false, asks: false, editsPreApproved: false, dispose: vi.fn() };
    const { runtime } = setup({ gate, hooks: { onSave: async () => undefined } });
    expect(runtime.preview('add_node', { nodeTypeId: 'text_input' })?.asks).toBe(false);
    expect(runtime.preview('save', {})?.asks).toBe(false);
  });

  it('passes its dialog title to the gate so a shared gate says who is asking', async () => {
    const request = vi.fn(async () => true);
    const gate = { request, busy: false, asks: true, editsPreApproved: false, dispose: vi.fn() };
    const { runtime } = setup({
      gate,
      hooks: { onSave: async () => undefined },
      dialogTitle: (name) => `The assistant wants to change ${name}`
    });
    await runtime.runTool('add_node', { nodeTypeId: 'text_input' });
    await runtime.runTool('save', {});
    expect(request).toHaveBeenLastCalledWith([], {
      tool: 'save',
      title: 'The assistant wants to change Runtime'
    });
    expect(request.mock.calls[0][1]).toMatchObject({
      tool: 'add_node',
      title: 'The assistant wants to change Runtime'
    });
    // Without one, the request carries no title and the gate uses its own.
    const plain = vi.fn(async () => true);
    const { runtime: bare } = setup({ gate: { ...gate, request: plain } });
    await bare.runTool('add_node', { nodeTypeId: 'text_input' });
    expect(plain).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ title: expect.anything() })
    );
  });

  it('answers DETACHED after dispose and disposes once', async () => {
    const { runtime } = setup();
    runtime.dispose();
    runtime.dispose();
    expect(runtime.disposed).toBe(true);
    expect(parse(await runtime.runTool('list_nodes', {})).code).toBe('DETACHED');
  });

  it('uses a supplied gate instead of making its own', async () => {
    const request = vi.fn(async () => true);
    const gate = {
      request,
      busy: false,
      editsPreApproved: false,
      dispose: vi.fn()
    };
    const { runtime } = setup({ gate });
    await runtime.runTool('add_node', { nodeTypeId: 'text_input' });
    expect(request).toHaveBeenCalledTimes(1);
    runtime.dispose();
    // Not ours to dispose.
    expect(gate.dispose).not.toHaveBeenCalled();
  });
});

describe('a locked editor', () => {
  it('answers LOCKED to a changing call without asking the gate', async () => {
    const approval = vi.fn(async () => true);
    const { instance, runtime } = setup({ approval });
    instance.lock.set({ reasons: [{ kind: 'in_use', message: 'In use.' }] });
    const res = await runtime.runTool('add_node', { nodeTypeId: 'text_input' });
    expect(res.isError).toBe(true);
    expect(parse(res).code).toBe('LOCKED');
    expect(approval).not.toHaveBeenCalled();
    expect(instance.workflow.current?.nodes).toHaveLength(0);
  });

  it('answers LOCKED to undo without asking, and still runs a read', async () => {
    const approval = vi.fn(async () => true);
    const { instance, runtime } = setup({ approval });
    instance.lock.set({ reasons: [{ kind: 'in_use', message: 'In use.' }] });
    expect(parse(await runtime.runTool('undo', {})).code).toBe('LOCKED');
    expect(approval).not.toHaveBeenCalled();
    const read = parse(await runtime.runTool('list_nodes', {}));
    expect(read.code).not.toBe('LOCKED');
  });

  it('answers LOCKED to save before the gate and never calls the hook', async () => {
    const request = vi.fn(async () => true);
    const onSave = vi.fn(async () => undefined);
    const gate = { request, busy: false, asks: true, editsPreApproved: false, dispose: vi.fn() };
    const { instance, runtime } = setup({ gate, hooks: { onSave } });
    instance.lock.set({ reasons: [{ kind: 'in_use', message: 'In use.' }] });
    expect(parse(await runtime.runTool('save', {})).code).toBe('LOCKED');
    expect(request).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(runtime.preview('save', {})?.asks).toBe(false);
  });

  it('works again once the lock is removed', async () => {
    const { instance, runtime } = setup();
    instance.lock.set({ reasons: [{ kind: 'in_use', message: 'In use.' }] });
    instance.lock.set(null);
    expect(parse(await runtime.runTool('add_node', { nodeTypeId: 'text_input' })).ok).toBe(true);
  });
});

describe('an editor mounted with a mode other than edit', () => {
  it('answers LOCKED to a change and to save, without asking, and still runs a read', async () => {
    const approval = vi.fn(async () => true);
    const onSave = vi.fn(async () => undefined);
    const { instance, runtime } = setup({ approval, hooks: { onSave } });
    instance.readOnly = true;
    const res = await runtime.runTool('add_node', { nodeTypeId: 'text_input' });
    expect(res.isError).toBe(true);
    expect(parse(res).code).toBe('LOCKED');
    expect(JSON.stringify(parse(res))).toMatch(/cannot be edited here/);
    expect(JSON.stringify(parse(res))).not.toMatch(/unlock/);
    expect(parse(await runtime.runTool('save', {})).code).toBe('LOCKED');
    expect(approval).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(instance.workflow.current?.nodes).toHaveLength(0);
    expect(instance.workflow.locked).toBe(false);
    expect(parse(await runtime.runTool('list_nodes', {})).code).not.toBe('LOCKED');
  });

  it('keeps the read-only wording when the store also holds edits', async () => {
    const { instance, runtime } = setup({ hooks: { onSave: vi.fn(async () => undefined) } });
    instance.readOnly = true;
    const release = instance.holdEdits();
    for (const [verb, input] of [
      ['add_node', { nodeTypeId: 'text_input' }],
      ['save', {}]
    ] as const) {
      const said = JSON.stringify(parse(await runtime.runTool(verb, input)));
      expect(said).not.toMatch(/unlock/);
    }
    // Removing a lock on top would not make a read-only editor editable.
    instance.lock.set({ reasons: [], actions: [{ id: 'edit', label: 'Edit' }] });
    const locked = await runtime.runTool('add_node', { nodeTypeId: 'text_input' });
    expect(JSON.stringify(parse(locked))).not.toMatch(/unlock/);
    release();
  });

  it('asks for an unlock only where the lock offers an action', async () => {
    const { instance, runtime } = setup();
    const said = async () =>
      JSON.stringify(parse(await runtime.runTool('add_node', { nodeTypeId: 'text_input' })));
    instance.lock.set({ reasons: [], actions: [{ id: 'edit', label: 'Edit' }] });
    expect(await said()).toMatch(/unlock/);
    instance.lock.set({ reasons: [], actions: [] });
    expect(await said()).not.toMatch(/unlock/);
    expect(await said()).toMatch(/cannot be edited here/);
  });

  it('works again once the flag is cleared', async () => {
    const { instance, runtime } = setup();
    instance.readOnly = true;
    instance.readOnly = false;
    expect(parse(await runtime.runTool('add_node', { nodeTypeId: 'text_input' })).ok).toBe(true);
  });
});

describe('a dry run', () => {
  it('is not a document change: it runs on a locked editor without asking', async () => {
    const approval = vi.fn(async () => true);
    const { instance, runtime } = setup({ approval });
    instance.lock.set({ reasons: [{ kind: 'in_use', message: 'In use.' }] });
    const res = await runtime.runTool('beautify_layout', { dryRun: true });
    expect(parse(res).code).not.toBe('LOCKED');
    expect(approval).not.toHaveBeenCalled();
    expect(runtime.preview('beautify_layout', { dryRun: true })).toMatchObject({
      mutating: false,
      asks: false
    });
    // The real run is still refused.
    expect(parse(await runtime.runTool('beautify_layout', {})).code).toBe('LOCKED');
  });

  it('is not skipped by the layout opt-out', () => {
    const { runtime } = setup();
    updateSettings({ behavior: { chatAllowLayoutChanges: false } });
    const dry = runtime.preview('beautify_layout', { dryRun: true });
    expect(dry?.skipped).toEqual([]);
    expect(dry?.commands.map((c) => c.type)).toEqual(['beautify_layout']);
    expect(runtime.preview('beautify_layout', {})?.skipped).toHaveLength(1);
  });
});

describe('buildHostToolDescriptors', () => {
  it('run_status needs both onRun and onRunStatus', () => {
    const statusOnly = buildHostToolDescriptors({
      onRunStatus: async () => ({ ok: true, data: { runId: 'r', status: 'completed' } })
    });
    expect(statusOnly).toEqual([]);
    const both = buildHostToolDescriptors({
      onRun: async () => ({ ok: true, data: { runId: 'r' } }),
      onRunStatus: async () => ({ ok: true, data: { runId: 'r', status: 'completed' } })
    });
    expect(both.map((t) => [t.verb, t.readOnly, t.consequential])).toEqual([
      ['run', false, true],
      ['run_status', true, false]
    ]);
  });
});

describe('editor-mode tools', () => {
  it('are left out when the runtime is built with editorModeTools: false (the Assistant)', async () => {
    const instance = createFlowDropInstance({ id: 'no-mode-tools' });
    instance.workflow.initialize(workflow());
    const runtime = createToolRuntime({
      instance,
      nodeTypes: [],
      approval: 'auto',
      editorModeTools: false
    });
    expect(runtime.hostTools.map((t) => t.verb)).toEqual([]);
    const out = parse(await runtime.runTool('set_editor_mode', { mode: 'test' }));
    expect(out.code).toBe('UNKNOWN_TOOL');
    expect(instance.editorMode.current).toBe('edit');
  });

  it('reports the mode and why Test is held back, and refuses Test with the reason', async () => {
    const { runtime, instance } = setup();
    const release = provideTestBlocker(instance.editorMode, () => 'Save the workflow first.');
    expect(parse(await runtime.runTool('get_editor_mode', {}))).toMatchObject({
      ok: true,
      mode: 'edit',
      testAvailable: false,
      testUnavailableReason: 'Save the workflow first.'
    });
    const refused = parse(await runtime.runTool('set_editor_mode', { mode: 'test' }));
    expect(refused).toMatchObject({ code: 'UNAVAILABLE', error: 'Save the workflow first.' });
    expect(instance.editorMode.current).toBe('edit');
    release();
  });

  it('switches mode without asking for approval', async () => {
    const { runtime, instance } = setup();
    provideTestBlocker(instance.editorMode, () => null);
    expect(runtime.preview('set_editor_mode', { mode: 'test' })).toMatchObject({
      mutating: false,
      asks: false
    });
    expect(parse(await runtime.runTool('set_editor_mode', { mode: 'test' }))).toMatchObject({
      ok: true,
      mode: 'test'
    });
    expect(instance.editorMode.current).toBe('test');
    expect(parse(await runtime.runTool('set_editor_mode', { mode: 'sideways' })).code).toBe(
      'INVALID_ARGUMENTS'
    );
  });

  it('says Test is unavailable when no editor provides the answer', async () => {
    const { runtime } = setup();
    expect(parse(await runtime.runTool('get_editor_mode', {}))).toMatchObject({
      testAvailable: false
    });
  });
});
