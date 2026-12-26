/**
 * The tool catalogue the chat panel sends to the server (D2 of the chat
 * tool-loop plan): projected from the runtime's descriptors, bare verbs,
 * host tools only for the hooks that exist, and small enough to travel with
 * every first request of a turn.
 */

import { describe, it, expect } from 'vitest';
import { createFlowDropInstance } from '../../../src/lib/stores/instanceContainer.svelte.js';
import { createToolRuntime } from '../../../src/lib/webmcp/runtime.js';
import { toToolDefinitions, catalogueBytes } from '../../../src/lib/chat/toolCatalogue.js';
import { buildToolDescriptors } from '../../../src/lib/webmcp/descriptors.js';
import type { Workflow } from '../../../src/lib/types/index.js';

function workflow(): Workflow {
  return {
    id: 'wf-1',
    name: 'Catalogue',
    nodes: [],
    edges: [],
    metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
  };
}

function runtimeWith(hooks: Parameters<typeof createToolRuntime>[0]['hooks'], view = false) {
  const instance = createFlowDropInstance({ id: `cat-${Math.random().toString(36).slice(2)}` });
  instance.workflow.initialize(workflow());
  return createToolRuntime({
    instance,
    nodeTypes: [],
    approval: 'auto',
    hooks,
    ...(view ? { onUIAction: () => undefined } : {})
  });
}

describe('toToolDefinitions', () => {
  it('projects every editor descriptor to {name, description, input_schema, readOnly} with bare verbs', () => {
    const rt = runtimeWith({});
    const defs = toToolDefinitions(rt);
    const descriptors = buildToolDescriptors({ view: false });

    // The editor tools, then the editor-mode tools every runtime offers.
    expect(defs.map((d) => d.name)).toEqual([
      ...descriptors.map((d) => d.verb),
      'get_editor_mode',
      'set_editor_mode'
    ]);
    for (const def of defs) {
      expect(def.name).not.toMatch(/^flowdrop_/);
      expect(Object.keys(def).sort()).toEqual(['description', 'input_schema', 'name', 'readOnly']);
      expect(def.input_schema).toMatchObject({ type: 'object', additionalProperties: false });
    }
    const describe = defs.find((d) => d.name === 'describe_type');
    expect(describe?.readOnly).toBe(true);
    expect(defs.find((d) => d.name === 'batch')?.readOnly).toBe(false);
  });

  it('adds host tools only for the hooks present, after the editor tools', () => {
    const none = toToolDefinitions(runtimeWith({})).map((d) => d.name);
    expect(none).not.toContain('save');
    expect(none).not.toContain('run');

    const saveOnly = toToolDefinitions(runtimeWith({ onSave: async () => undefined })).map(
      (d) => d.name
    );
    expect(saveOnly.slice(-3)).toEqual(['save', 'get_editor_mode', 'set_editor_mode']);

    const all = toToolDefinitions(
      runtimeWith({
        onSave: async () => undefined,
        onRun: async () => ({ ok: true, data: { runId: 'r' } }),
        onRunStatus: async () => ({ ok: true, data: { runId: 'r', status: 'completed' } })
      })
    );
    expect(all.slice(-5).map((d) => d.name)).toEqual([
      'save',
      'run',
      'run_status',
      'get_editor_mode',
      'set_editor_mode'
    ]);
    expect(all.find((d) => d.name === 'run_status')?.readOnly).toBe(true);
    expect(all.find((d) => d.name === 'run')?.description).toContain('run_status');
  });

  it('leaves the editor-mode tools out for the Assistant (editorModeTools: false)', () => {
    const instance = createFlowDropInstance({
      id: `cat-nm-${Math.random().toString(36).slice(2)}`
    });
    instance.workflow.initialize(workflow());
    const rt = createToolRuntime({
      instance,
      nodeTypes: [],
      approval: 'auto',
      hooks: { onSave: async () => undefined },
      editorModeTools: false
    });
    const names = toToolDefinitions(rt).map((d) => d.name);
    expect(names).toContain('save');
    expect(names).not.toContain('get_editor_mode');
    expect(names).not.toContain('set_editor_mode');
  });

  it('includes view only when a UI handler exists, mirroring registration', () => {
    expect(toToolDefinitions(runtimeWith({})).map((d) => d.name)).not.toContain('view');
    expect(toToolDefinitions(runtimeWith({}, true)).map((d) => d.name)).toContain('view');
  });

  it('is a stable shape (snapshot of names and read-only flags)', () => {
    const defs = toToolDefinitions(
      runtimeWith(
        {
          onSave: async () => undefined,
          onRun: async () => ({ ok: true, data: { runId: 'r' } }),
          onRunStatus: async () => ({ ok: true, data: { runId: 'r', status: 'completed' } })
        },
        true
      )
    );
    expect(defs.map((d) => `${d.name}${d.readOnly ? ' (ro)' : ''}`)).toMatchInlineSnapshot(`
      [
        "add_node",
        "delete_node",
        "rename_node",
        "move_node",
        "swap_node",
        "set_config",
        "get_config (ro)",
        "connect",
        "disconnect_ports",
        "disconnect_node",
        "list_nodes (ro)",
        "list_edges (ro)",
        "list_types (ro)",
        "describe_type (ro)",
        "search_types (ro)",
        "info (ro)",
        "undo",
        "redo",
        "auto_layout",
        "beautify_layout",
        "inspect_node_layout (ro)",
        "beautify_node",
        "set_lanes",
        "move_to_lane",
        "bus_create",
        "bus_put",
        "bus_take_off",
        "bus_plug",
        "bus_rename",
        "bus_delete",
        "interface_expose",
        "interface_add",
        "interface_remove",
        "interface_rename",
        "interface_bind",
        "interface_set",
        "ports_exposure",
        "duplicate_node",
        "workflow_set",
        "inspect (ro)",
        "interface_unbind",
        "playground_bind",
        "playground_unbind",
        "playground_reply",
        "view",
        "batch",
        "save",
        "run",
        "run_status (ro)",
        "get_editor_mode (ro)",
        "set_editor_mode",
      ]
    `);
  });

  it('serializes small enough to travel with every turn (10–26 kB expected)', () => {
    const defs = toToolDefinitions(
      runtimeWith(
        {
          onSave: async () => undefined,
          onRun: async () => ({ ok: true, data: { runId: 'r' } }),
          onRunStatus: async () => ({ ok: true, data: { runId: 'r', status: 'completed' } })
        },
        true
      )
    );
    const bytes = catalogueBytes(defs);
    // Recorded 2026-09-09 (about 16 kB). The editor-parity tools (interface, ports,
    // duplicate, workflow, playground) took it to about 25 kB, and folding the
    // reads into `inspect` and dropping the Console-only tools brought it back
    // under 24 kB on 2026-11-18. The bus tools took it to about 25.5 kB on
    // 2026-12-25; the lane tools to about 25.9 kB, with shorter descriptions, on
    // 2026-12-26. A jump past 26 kB means a schema grew and the
    // plan's "hash it client-side" fallback (§5) is due.
    expect(bytes).toBeGreaterThan(8_000);
    expect(bytes).toBeLessThan(26_000);
    expect(JSON.parse(JSON.stringify(defs))).toEqual(defs);
  });
});
