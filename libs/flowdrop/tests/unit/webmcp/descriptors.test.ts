/**
 * WebMCP descriptors — coverage of the Command union, schema validation, and
 * the argument → Command mapping compared against the text DSL parser.
 */

import { describe, it, expect } from 'vitest';
import {
  buildToolDescriptors,
  validateToolArgs,
  describeCommand,
  commandRecord,
  EXPOSED_COMMAND_TYPES,
  VIEW_COMMAND_TYPES,
  EXCLUDED_COMMAND_TYPES,
  INSPECT_COMMAND_TYPES,
  SPLIT_COMMAND_TYPES,
  COMPOSITE_VERBS
} from '../../../src/lib/webmcp/descriptors.js';
import { ToolArgumentError } from '../../../src/lib/webmcp/types.js';
import type { ToolSchemaProperty } from '../../../src/lib/webmcp/types.js';
import { VALIDATOR_KEYWORDS } from '../../../src/lib/webmcp/validate.js';
import { parseCommand } from '../../../src/lib/commands/parser.js';
import { executeCommand } from '../../../src/lib/commands/executor.js';
import { buildTypeMap } from '../../../src/lib/commands/types.js';
import type { Command, CommandContext, CommandDispatch } from '../../../src/lib/commands/types.js';
import type { NodeMetadata, Workflow, WorkflowNode } from '../../../src/lib/types/index.js';
import { vi } from 'vitest';

// ---------------------------------------------------------------------------
// D8 — every literal in the union is classified
// ---------------------------------------------------------------------------

/**
 * Exhaustive by construction: adding a verb to `Command` without listing it
 * here is a compile error, and listing it here without exposing or excluding
 * it fails the test below.
 */
const ALL_COMMAND_TYPES: Record<Command['type'], true> = {
  add_node: true,
  delete_node: true,
  rename_node: true,
  set_config: true,
  get_config: true,
  connect: true,
  disconnect_ports: true,
  disconnect_node: true,
  list_nodes: true,
  list_edges: true,
  list_types: true,
  describe_type: true,
  search_types: true,
  info: true,
  undo: true,
  redo: true,
  config_open: true,
  select_node: true,
  help: true,
  clear: true,
  swap_node: true,
  move_node: true,
  auto_layout: true,
  beautify_layout: true,
  inspect_node_layout: true,
  beautify_node: true,
  canvas_fit_view: true,
  canvas_zoom_in: true,
  canvas_zoom_out: true,
  canvas_zoom_to: true,
  canvas_pan_to: true,
  canvas_reset_view: true,
  interface_list: true,
  interface_expose: true,
  interface_add: true,
  interface_remove: true,
  interface_rename: true,
  interface_bind: true,
  interface_set: true,
  interface_pull: true,
  interface_move: true,
  ports_list: true,
  ports_exposure: true,
  ports_move: true,
  bus_list: true,
  bus_create: true,
  bus_put: true,
  bus_take_off: true,
  bus_plug: true,
  bus_rename: true,
  bus_delete: true,
  duplicate_node: true,
  workflow_get: true,
  workflow_set: true,
  playground_get: true,
  playground_chat: true
};

describe('D8 coverage', () => {
  it('every Command literal is exposed, folded into view, or explicitly excluded', () => {
    const classified = new Set<string>([
      ...EXPOSED_COMMAND_TYPES,
      ...VIEW_COMMAND_TYPES,
      ...INSPECT_COMMAND_TYPES,
      ...SPLIT_COMMAND_TYPES,
      ...EXCLUDED_COMMAND_TYPES
    ]);
    for (const type of Object.keys(ALL_COMMAND_TYPES)) {
      expect(classified.has(type), `${type} is unclassified`).toBe(true);
    }
    // And nothing is in two lists.
    expect(classified.size).toBe(
      EXPOSED_COMMAND_TYPES.length +
        VIEW_COMMAND_TYPES.length +
        INSPECT_COMMAND_TYPES.length +
        SPLIT_COMMAND_TYPES.length +
        EXCLUDED_COMMAND_TYPES.length
    );
  });

  it('keeps interface_pull, interface_move and ports_move out of WebMCP (Console only)', () => {
    const verbs = buildToolDescriptors().map((d) => d.verb);
    for (const type of ['interface_pull', 'interface_move', 'ports_move']) {
      expect(EXCLUDED_COMMAND_TYPES as readonly string[]).toContain(type);
      expect(verbs).not.toContain(type);
    }
    // The five reads are one tool.
    for (const read of [
      'bus_list',
      'interface_list',
      'ports_list',
      'workflow_get',
      'playground_get'
    ]) {
      expect(verbs).not.toContain(read);
    }
    expect(verbs).toContain('inspect');
  });

  it('never exposes clear or help', () => {
    const verbs = buildToolDescriptors().map((d) => d.verb);
    expect(verbs).not.toContain('clear');
    expect(verbs).not.toContain('help');
  });

  it('builds one tool per exposed type, then the composite tools', () => {
    const verbs = buildToolDescriptors().map((d) => d.verb);
    expect(verbs).toEqual([...EXPOSED_COMMAND_TYPES, ...COMPOSITE_VERBS]);
  });

  it('omits view when asked', () => {
    const verbs = buildToolDescriptors({ view: false }).map((d) => d.verb);
    expect(verbs).not.toContain('view');
    expect(verbs).toContain('batch');
  });

  it('marks exactly the classifier read-only set as readOnly', () => {
    const readOnly = buildToolDescriptors()
      .filter((d) => d.readOnly)
      .map((d) => d.verb)
      .sort();
    expect(readOnly).toEqual([
      'describe_type',
      'get_config',
      'info',
      'inspect',
      'inspect_node_layout',
      'list_edges',
      'list_nodes',
      'list_types',
      'search_types'
    ]);
  });

  it('every exposed command has a description, a schema, a builder and a summary', () => {
    for (const type of EXPOSED_COMMAND_TYPES) {
      const record = commandRecord(type);
      expect(record.description.length, `${type} description`).toBeGreaterThan(10);
      expect(record.inputSchema.type, `${type} schema`).toBe('object');
      expect(typeof record.build, `${type} build`).toBe('function');
      expect(typeof record.summarize, `${type} summarize`).toBe('function');
    }
  });

  it('every schema keyword in use is one the validator handles', () => {
    const seen = new Set<string>();
    const walk = (schema: ToolSchemaProperty): void => {
      for (const key of Object.keys(schema)) seen.add(key);
      for (const p of Object.values(schema.properties ?? {})) walk(p);
      if (schema.items) walk(schema.items);
      for (const alt of schema.anyOf ?? []) walk(alt);
    };
    for (const d of buildToolDescriptors()) walk(d.inputSchema);
    for (const key of seen) {
      expect(VALIDATOR_KEYWORDS.has(key as keyof ToolSchemaProperty), `${key} is unhandled`).toBe(
        true
      );
    }
  });

  it('every schema forbids additional properties', () => {
    for (const d of buildToolDescriptors()) {
      expect(d.inputSchema.type).toBe('object');
      expect(d.inputSchema.additionalProperties).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const byVerb = (verb: string) => {
  const d = buildToolDescriptors().find((x) => x.verb === verb);
  if (!d) throw new Error(`no descriptor ${verb}`);
  return d;
};

const run = (verb: string, input: unknown): Command[] => {
  const d = byVerb(verb);
  return d.toCommands(validateToolArgs(d.inputSchema, input));
};

describe('validateToolArgs', () => {
  it('rejects a missing required field', () => {
    expect(() => run('add_node', {})).toThrow(ToolArgumentError);
    expect(() => run('add_node', {})).toThrow(/nodeTypeId is required/);
  });

  it('rejects unknown properties', () => {
    expect(() => run('list_nodes', { foo: 1 })).toThrow(/foo: unknown property/);
  });

  it('rejects a wrong type', () => {
    expect(() => run('rename_node', { nodeId: 'a.1', label: 42 })).toThrow(
      /label: expected string, got number/
    );
  });

  it('rejects a bad enum value', () => {
    expect(() => run('auto_layout', { direction: 'diagonal' })).toThrow(
      /direction: expected one of/
    );
  });

  it('rejects a layout gap off the 20 px grid before anything asks for approval', () => {
    expect(() => run('beautify_node', { nodeId: 'a.1', gapX: 30 })).toThrow(
      /gapX: must be a multiple of 20/
    );
    expect(() => run('beautify_layout', { gapY: 60 })).not.toThrow();
  });

  it('validates nested position objects', () => {
    expect(() => run('move_node', { nodeId: 'a.1', position: { x: 1 } })).toThrow(
      /position.y is required/
    );
    expect(() => run('move_node', { nodeId: 'a.1', position: { x: 1, y: 'two' } })).toThrow(
      /position.y: expected number/
    );
  });

  it('treats null/undefined input as an empty object', () => {
    expect(run('list_nodes', undefined)).toEqual([{ type: 'list_nodes' }]);
    expect(run('undo', null)).toEqual([{ type: 'undo' }]);
  });

  it('rejects non-object input', () => {
    expect(() => run('list_nodes', 'x')).toThrow(/arguments must be an object/);
  });

  it('interface_set takes a string for name, description and dataType (an empty one clears)', () => {
    for (const field of ['name', 'description', 'dataType']) {
      for (const value of [null, 1, true, { a: 1 }, ['x']]) {
        const attempt = () => run('interface_set', { side: 'input', id: 'q', field, value });
        expect(attempt).toThrow(/takes a string/);
        // A data type cannot be cleared, so it is not told to pass "".
        if (field === 'dataType') expect(attempt).not.toThrow(/clear it/);
        else expect(attempt).toThrow(/pass "" to clear it/);
      }
      expect(run('interface_set', { side: 'input', id: 'q', field, value: '' })).toEqual([
        { type: 'interface_set', side: 'input', id: 'q', field, value: '""' }
      ]);
    }
    // The other fields keep their own value rules.
    for (const field of ['default', 'examples', 'required']) {
      expect(() =>
        run('interface_set', { side: 'input', id: 'q', field, value: null })
      ).not.toThrow();
    }
  });

  it('set_config and interface_set(default) accept every primitive shape and null', () => {
    for (const value of ['a', 1, true, { a: 1 }, [1], null]) {
      expect(() => run('set_config', { nodeId: 'a.1', key: 'k', value })).not.toThrow();
      expect(() =>
        run('interface_set', { side: 'input', id: 'q', field: 'default', value })
      ).not.toThrow();
    }
    expect(() => run('set_config', { nodeId: 'a.1', key: 'k' })).toThrow(/value/);
    expect(() => run('set_config', { nodeId: 'a.1', key: 'k', value: undefined })).toThrow(/value/);
  });
});

// ---------------------------------------------------------------------------
// view + batch mapping
// ---------------------------------------------------------------------------

describe('editor-parity tools', () => {
  it('inspect reads one of four things and needs a node only for ports', () => {
    expect(run('inspect', { what: 'interface' })).toEqual([{ type: 'interface_list' }]);
    expect(run('inspect', { what: 'workflow' })).toEqual([{ type: 'workflow_get' }]);
    expect(run('inspect', { what: 'playground' })).toEqual([{ type: 'playground_get' }]);
    expect(run('inspect', { what: 'ports', nodeId: 'a.1' })).toEqual([
      { type: 'ports_list', nodeId: 'a.1' }
    ]);
    expect(() => run('inspect', { what: 'ports' })).toThrow(/nodeId is required/);
    expect(() => run('inspect', { what: 'nodes' })).toThrow(/what: expected one of/);
    expect(byVerb('inspect').readOnly).toBe(true);
  });

  it('never unbinds or clears by leaving an argument out', () => {
    // interface_bind needs its target; unbinding is its own tool.
    expect(() => run('interface_bind', { side: 'input', id: 'q' })).toThrow(/target is required/);
    expect(run('interface_unbind', { side: 'input', id: 'q' })).toEqual([
      { type: 'interface_bind', side: 'input', id: 'q', target: null }
    ]);
    // interface_set needs its value; an empty string is the explicit clear.
    expect(() => run('interface_set', { side: 'input', id: 'q', field: 'name' })).toThrow(
      /value is required/
    );
    expect(run('interface_set', { side: 'input', id: 'q', field: 'name', value: '' })).toEqual([
      { type: 'interface_set', side: 'input', id: 'q', field: 'name', value: '""' }
    ]);
    // The chat: bind needs the input, a limit alone is nothing, unbinding is its own tool.
    expect(() => run('playground_bind', { field: 'message' })).toThrow(/input is required/);
    expect(() => run('playground_bind', { field: 'history', limit: 20 })).toThrow(
      /input is required/
    );
    expect(() => run('playground_bind', { field: 'message', input: 'q', limit: 5 })).toThrow(
      /limit applies only to field "history"/
    );
    expect(run('playground_unbind', { field: 'message' })).toEqual([
      { type: 'playground_chat', edit: { kind: 'input', key: 'message', id: null } }
    ]);
    expect(run('playground_unbind', { field: 'all' })).toEqual([
      { type: 'playground_chat', edit: { kind: 'off' } }
    ]);
    expect(() => run('playground_reply', { nodeId: 'a.1', port: 'text' })).toThrow(
      /on is required/
    );
  });

  it('no longer offers turn or limit on interface_set', () => {
    for (const field of ['turn', 'limit']) {
      expect(() => run('interface_set', { side: 'input', id: 'q', field, value: 'x' })).toThrow(
        /field: expected one of/
      );
    }
  });

  it('keeps a typed interface_set value typed (a string "true" stays a string)', () => {
    const [command] = run('interface_set', {
      side: 'input',
      id: 'q',
      field: 'default',
      value: 'true'
    });
    expect(command).toMatchObject({ value: '"true"' });
  });

  it('rejects a bad side and field', () => {
    expect(() => run('interface_add', { side: 'up', id: 'q' })).toThrow(/side: expected one of/);
    expect(() =>
      run('interface_set', { side: 'input', id: 'q', field: 'colour', value: 1 })
    ).toThrow(/field: expected one of/);
  });

  it('names the sides `side`, never `direction`, in every interface and ports tool', () => {
    for (const verb of [
      'interface_expose',
      'interface_add',
      'interface_remove',
      'interface_rename'
    ]) {
      const props = Object.keys(byVerb(verb).inputSchema.properties ?? {});
      expect(props, verb).toContain('side');
      expect(props, verb).not.toContain('direction');
    }
  });

  it('runs inside a batch, the new composite tools included', () => {
    const commands = run('batch', {
      commands: [
        { type: 'duplicate_node', nodeId: 'a.1' },
        { type: 'interface_add', side: 'output', id: 'o' },
        { type: 'interface_unbind', side: 'output', id: 'o' },
        { type: 'playground_reply', nodeId: 'a.1', port: 'text', on: true }
      ]
    });
    expect(commands.map((c) => c.type)).toEqual([
      'duplicate_node',
      'interface_add',
      'interface_bind',
      'playground_chat'
    ]);
  });
});

describe('view tool', () => {
  it('maps actions to the UI commands', () => {
    expect(run('view', { action: 'select_node', nodeId: 'a.1' })).toEqual([
      { type: 'select_node', nodeId: 'a.1' }
    ]);
    expect(run('view', { action: 'open_config', nodeId: 'a.1' })).toEqual([
      { type: 'config_open', nodeId: 'a.1' }
    ]);
    expect(run('view', { action: 'fit_view' })).toEqual([{ type: 'canvas_fit_view' }]);
    expect(run('view', { action: 'zoom_to', level: 1.5 })).toEqual([
      { type: 'canvas_zoom_to', level: 1.5 }
    ]);
    expect(run('view', { action: 'pan_to', position: { x: 1, y: 2 } })).toEqual([
      { type: 'canvas_pan_to', position: { x: 1, y: 2 } }
    ]);
    expect(run('view', { action: 'reset_view' })).toEqual([{ type: 'canvas_reset_view' }]);
  });

  it('requires the action-specific argument', () => {
    expect(() => run('view', { action: 'select_node' })).toThrow(/nodeId is required for action/);
    expect(() => run('view', { action: 'zoom_to' })).toThrow(/level is required/);
  });
});

describe('batch tool', () => {
  it('maps each item through its own tool schema', () => {
    const commands = run('batch', {
      commands: [
        { type: 'add_node', nodeTypeId: 'llm_node' },
        { type: 'set_config', nodeId: 'llm_node.1', key: 'model', value: 'gpt-4' },
        { type: 'view', action: 'fit_view' }
      ]
    });
    expect(commands).toEqual([
      { type: 'add_node', nodeTypeId: 'llm_node' },
      { type: 'set_config', nodeId: 'llm_node.1', key: 'model', value: '"gpt-4"' },
      { type: 'canvas_fit_view' }
    ]);
  });

  it('reports the failing item by index', () => {
    expect(() =>
      run('batch', { commands: [{ type: 'add_node', nodeTypeId: 'x' }, { type: 'connect' }] })
    ).toThrow(/commands\[1\] \(connect\): sourceNodeId is required/);
  });

  it('refuses unknown, excluded and empty items', () => {
    expect(() => run('batch', { commands: [] })).toThrow(/must not be empty/);
    expect(() => run('batch', { commands: [{ type: 'clear' }] })).toThrow(/type: expected one of/);
    expect(() => run('batch', { commands: [{ type: 'nope' }] })).toThrow(/type: expected one of/);
  });

  it('refuses view items when view is disabled', () => {
    const d = buildToolDescriptors({ view: false }).find((x) => x.verb === 'batch')!;
    expect(() =>
      d.toCommands(
        validateToolArgs(d.inputSchema, { commands: [{ type: 'view', action: 'fit_view' }] })
      )
    ).toThrow(/view is not available/);
  });
});

// ---------------------------------------------------------------------------
// Round trip against the text DSL: same CommandResult for the same intent
// ---------------------------------------------------------------------------

function meta(id: string, name: string, overrides?: Partial<NodeMetadata>): NodeMetadata {
  return {
    node_type_id: id,
    name,
    category: 'ai',
    inputs: [],
    outputs: [],
    configSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', default: 'gpt-4' },
        temperature: { type: 'number', default: 0.7 },
        stream: { type: 'boolean', default: false }
      }
    },
    ...overrides
  } as NodeMetadata;
}

const llm = meta('agentspec.llm_node', 'LLM Node', {
  inputs: [{ id: 'prompt', name: 'Prompt', type: 'input', dataType: 'string' }],
  outputs: [{ id: 'text', name: 'Text', type: 'output', dataType: 'string' }]
});
const api = meta('agentspec.api_node', 'API Node', {
  inputs: [{ id: 'body', name: 'Body', type: 'input', dataType: 'string' }],
  outputs: [{ id: 'response', name: 'Response', type: 'output', dataType: 'string' }]
});
const nodeTypes = [llm, api];

function node(id: string, m: NodeMetadata): WorkflowNode {
  return {
    id,
    type: 'universalNode',
    position: { x: 100, y: 100 },
    deletable: true,
    data: { label: m.name, config: { model: 'gpt-4' }, metadata: m }
  } as WorkflowNode;
}

function context(): { ctx: CommandContext; dispatch: CommandDispatch } {
  const wf: Workflow = {
    id: 'wf',
    name: 'Round trip',
    nodes: [node('agentspec.llm_node.1', llm), node('agentspec.api_node.1', api)],
    edges: []
  } as Workflow;
  const dispatch: CommandDispatch = {
    addNode: vi.fn(),
    removeNode: vi.fn(),
    updateNode: vi.fn(),
    addEdge: vi.fn(),
    removeEdge: vi.fn(),
    batchUpdate: vi.fn(),
    editInterface: vi.fn(),
    undo: vi.fn().mockReturnValue(true),
    redo: vi.fn().mockReturnValue(true),
    startTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    cancelTransaction: vi.fn(),
    emitUIAction: vi.fn()
  };
  return {
    ctx: { getWorkflow: () => wf, nodeTypes, typeMap: buildTypeMap(nodeTypes), dispatch },
    dispatch
  };
}

/** Text DSL line ↔ tool call pairs that must produce identical results. */
const PAIRS: Array<{ dsl: string; verb: string; args: Record<string, unknown> }> = [
  { dsl: 'add llm_node', verb: 'add_node', args: { nodeTypeId: 'llm_node' } },
  { dsl: 'delete llm_node.1', verb: 'delete_node', args: { nodeId: 'llm_node.1' } },
  { dsl: 'describe llm_node', verb: 'describe_type', args: { nodeTypeId: 'llm_node' } },
  { dsl: 'search llm', verb: 'search_types', args: { query: 'llm' } },
  { dsl: 'get llm_node.1', verb: 'get_config', args: { nodeId: 'llm_node.1' } },
  {
    dsl: 'rename llm_node.1 Summariser',
    verb: 'rename_node',
    args: { nodeId: 'llm_node.1', label: 'Summariser' }
  },
  {
    dsl: 'set llm_node.1:model "gpt-4o"',
    verb: 'set_config',
    args: { nodeId: 'llm_node.1', key: 'model', value: 'gpt-4o' }
  },
  {
    dsl: 'set llm_node.1:temperature 0.2',
    verb: 'set_config',
    args: { nodeId: 'llm_node.1', key: 'temperature', value: 0.2 }
  },
  {
    dsl: 'set llm_node.1:stream true',
    verb: 'set_config',
    args: { nodeId: 'llm_node.1', key: 'stream', value: true }
  },
  { dsl: 'get llm_node.1:model', verb: 'get_config', args: { nodeId: 'llm_node.1', key: 'model' } },
  {
    dsl: 'connect llm_node.1:text to api_node.1:body',
    verb: 'connect',
    args: {
      sourceNodeId: 'llm_node.1',
      sourcePort: 'text',
      targetNodeId: 'api_node.1',
      targetPort: 'body'
    }
  },
  { dsl: 'disconnect api_node.1', verb: 'disconnect_node', args: { nodeId: 'api_node.1' } },
  { dsl: 'list nodes', verb: 'list_nodes', args: {} },
  { dsl: 'list edges', verb: 'list_edges', args: {} },
  { dsl: 'list types', verb: 'list_types', args: {} },
  { dsl: 'info llm_node.1', verb: 'info', args: { nodeId: 'llm_node.1' } },
  { dsl: 'undo', verb: 'undo', args: {} },
  { dsl: 'redo', verb: 'redo', args: {} },
  {
    dsl: 'move llm_node.1 to 300,400',
    verb: 'move_node',
    args: { nodeId: 'llm_node.1', position: { x: 300, y: 400 } }
  },
  {
    dsl: 'swap llm_node.1 with api_node',
    verb: 'swap_node',
    args: { nodeId: 'llm_node.1', newTypeId: 'api_node' }
  },
  { dsl: 'layout auto --direction vertical', verb: 'auto_layout', args: { direction: 'vertical' } },
  { dsl: 'layout beautify', verb: 'beautify_layout', args: {} },
  {
    dsl: 'layout beautify --dry-run --gap-x 160 --gap-y 60',
    verb: 'beautify_layout',
    args: { dryRun: true, gapX: 160, gapY: 60 }
  },
  {
    dsl: 'layout node inspect compose.1',
    verb: 'inspect_node_layout',
    args: { nodeId: 'compose.1' }
  },
  {
    dsl: 'layout node inspect compose.1 --gap-x 160 --gap-y 60',
    verb: 'inspect_node_layout',
    args: { nodeId: 'compose.1', gapX: 160, gapY: 60 }
  },
  { dsl: 'layout node beautify compose.1', verb: 'beautify_node', args: { nodeId: 'compose.1' } },
  {
    dsl: 'layout node beautify compose.1 clear --gap-y 0',
    verb: 'beautify_node',
    args: { nodeId: 'compose.1', strategy: 'clear', gapY: 0 }
  },
  {
    dsl: 'layout node beautify compose.1 ports --dry-run',
    verb: 'beautify_node',
    args: { nodeId: 'compose.1', strategy: 'ports', dryRun: true }
  },
  { dsl: 'bus', verb: 'inspect', args: { what: 'buses' } },
  {
    dsl: 'bus create "Shared data" with llm_node.1:text, llm_node.1:text>compose.1:in',
    verb: 'bus_create',
    args: { name: 'Shared data', wires: ['llm_node.1:text', 'llm_node.1:text>compose.1:in'] }
  },
  {
    dsl: 'bus create with llm_node.1:text',
    verb: 'bus_create',
    args: { wires: ['llm_node.1:text'] }
  },
  {
    dsl: 'bus put llm_node.1:text on "Shared data"',
    verb: 'bus_put',
    args: { bus: 'Shared data', wires: ['llm_node.1:text'] }
  },
  {
    dsl: 'bus take llm_node.1:text off',
    verb: 'bus_take_off',
    args: { wires: ['llm_node.1:text'] }
  },
  {
    dsl: 'bus plug Shared data into llm_node.1',
    verb: 'bus_plug',
    args: { bus: 'Shared data', nodeId: 'llm_node.1' }
  },
  {
    dsl: 'bus rename bus to Shared data',
    verb: 'bus_rename',
    args: { bus: 'bus', name: 'Shared data' }
  },
  { dsl: 'bus delete bus', verb: 'bus_delete', args: { bus: 'bus' } },
  { dsl: 'interface list', verb: 'inspect', args: { what: 'interface' } },
  {
    dsl: 'interface expose llm_node.1:text as answer',
    verb: 'interface_expose',
    args: { nodeId: 'llm_node.1', port: 'text', id: 'answer' }
  },
  {
    dsl: 'interface add input topic string',
    verb: 'interface_add',
    args: { side: 'input', id: 'topic', dataType: 'string' }
  },
  {
    dsl: 'interface remove output a',
    verb: 'interface_remove',
    args: { side: 'output', id: 'a' }
  },
  {
    dsl: 'interface rename input q to r',
    verb: 'interface_rename',
    args: { side: 'input', id: 'q', newId: 'r' }
  },
  {
    dsl: 'interface bind input q to llm_node.1:prompt',
    verb: 'interface_bind',
    args: { side: 'input', id: 'q', target: { nodeId: 'llm_node.1', port: 'prompt' } }
  },
  {
    dsl: 'interface unbind input q',
    verb: 'interface_unbind',
    args: { side: 'input', id: 'q' }
  },
  {
    dsl: 'interface set input q:description "Ask me"',
    verb: 'interface_set',
    args: { side: 'input', id: 'q', field: 'description', value: 'Ask me' }
  },
  {
    dsl: 'interface set input q:required true',
    verb: 'interface_set',
    args: { side: 'input', id: 'q', field: 'required', value: true }
  },
  {
    dsl: 'interface set input q:default 5',
    verb: 'interface_set',
    args: { side: 'input', id: 'q', field: 'default', value: 5 }
  },
  {
    dsl: 'interface set input q:name ""',
    verb: 'interface_set',
    args: { side: 'input', id: 'q', field: 'name', value: '' }
  },
  { dsl: 'ports llm_node.1', verb: 'inspect', args: { what: 'ports', nodeId: 'llm_node.1' } },
  {
    dsl: 'ports hide llm_node.1',
    verb: 'ports_exposure',
    args: { nodeId: 'llm_node.1', mode: 'hide' }
  },
  {
    dsl: 'ports show input llm_node.1:prompt',
    verb: 'ports_exposure',
    args: { nodeId: 'llm_node.1', mode: 'show', port: 'prompt', side: 'input' }
  },
  { dsl: 'duplicate llm_node.1', verb: 'duplicate_node', args: { nodeId: 'llm_node.1' } },
  { dsl: 'workflow', verb: 'inspect', args: { what: 'workflow' } },
  {
    dsl: 'workflow name Renamed',
    verb: 'workflow_set',
    args: { field: 'name', value: 'Renamed' }
  },
  {
    dsl: 'workflow description ""',
    verb: 'workflow_set',
    args: { field: 'description', value: '' }
  },
  { dsl: 'playground', verb: 'inspect', args: { what: 'playground' } },
  {
    dsl: 'playground chat message question',
    verb: 'playground_bind',
    args: { field: 'message', input: 'question' }
  },
  {
    dsl: 'playground chat history past limit 5',
    verb: 'playground_bind',
    args: { field: 'history', input: 'past', limit: 5 }
  },
  {
    dsl: 'playground chat session_id none',
    verb: 'playground_unbind',
    args: { field: 'session_id' }
  },
  {
    dsl: 'playground chat reply add llm_node.1:text',
    verb: 'playground_reply',
    args: { nodeId: 'llm_node.1', port: 'text', on: true }
  },
  {
    dsl: 'playground chat reply remove llm_node.1:text',
    verb: 'playground_reply',
    args: { nodeId: 'llm_node.1', port: 'text', on: false }
  },
  { dsl: 'playground chat off', verb: 'playground_unbind', args: { field: 'all' } },
  { dsl: 'select llm_node.1', verb: 'view', args: { action: 'select_node', nodeId: 'llm_node.1' } },
  { dsl: 'config llm_node.1', verb: 'view', args: { action: 'open_config', nodeId: 'llm_node.1' } },
  { dsl: 'canvas fitview', verb: 'view', args: { action: 'fit_view' } },
  { dsl: 'canvas zoom 1.5', verb: 'view', args: { action: 'zoom_to', level: 1.5 } }
];

describe('round trip: tool call ≡ DSL line', () => {
  it.each(PAIRS)('$verb ≡ "$dsl"', ({ dsl, verb, args }) => {
    const parsed = parseCommand(dsl);
    expect(parsed.ok, `DSL did not parse: ${dsl}`).toBe(true);
    if (!parsed.ok) return;

    const [command] = run(verb, args);

    expect(command).toEqual(parsed.command);

    const a = executeCommand(parsed.command, context().ctx);
    const b = executeCommand(command, context().ctx);
    expect(b).toEqual(a);
  });
});

describe('describeCommand', () => {
  it('names every exposed command for a human', () => {
    for (const d of buildToolDescriptors()) {
      if (d.verb === 'batch') continue;
      const sample: Record<string, Record<string, unknown>> = {
        add_node: { nodeTypeId: 'llm_node' },
        delete_node: { nodeId: 'a.1' },
        rename_node: { nodeId: 'a.1', label: 'x' },
        move_node: { nodeId: 'a.1', position: { x: 1, y: 2 } },
        swap_node: { nodeId: 'a.1', newTypeId: 'b' },
        set_config: { nodeId: 'a.1', key: 'k', value: 1 },
        get_config: { nodeId: 'a.1', key: 'k' },
        connect: { sourceNodeId: 'a.1', sourcePort: 'o', targetNodeId: 'b.1', targetPort: 'i' },
        disconnect_ports: {
          sourceNodeId: 'a.1',
          sourcePort: 'o',
          targetNodeId: 'b.1',
          targetPort: 'i'
        },
        disconnect_node: { nodeId: 'a.1' },
        info: { nodeId: 'a.1' },
        describe_type: { nodeTypeId: 'a' },
        search_types: { query: 'a' },
        auto_layout: {},
        inspect_node_layout: { nodeId: 'a.1' },
        beautify_node: { nodeId: 'a.1', strategy: 'ports', dryRun: true, gapX: 120, gapY: 40 },
        view: { action: 'fit_view' },
        set_lanes: { name: 'x', lanes: [{ name: 'y', nodes: ['a.1'] }] },
        move_to_lane: { nodeIds: ['a.1'], lane: null },
        bus_create: { wires: ['a.1:o'], name: 'x' },
        bus_put: { bus: 'x', wires: ['a.1:o'] },
        bus_take_off: { wires: ['a.1:o'] },
        bus_plug: { bus: 'x', nodeId: 'a.1' },
        bus_rename: { bus: 'x', name: 'y' },
        bus_delete: { bus: 'x' },
        interface_expose: { nodeId: 'a.1', port: 'o' },
        interface_add: { side: 'input', id: 'q' },
        interface_remove: { side: 'input', id: 'q' },
        interface_rename: { side: 'input', id: 'q', newId: 'r' },
        interface_bind: { side: 'input', id: 'q', target: { nodeId: 'a.1', port: 'i' } },
        interface_unbind: { side: 'input', id: 'q' },
        interface_set: { side: 'input', id: 'q', field: 'name', value: 'x' },
        inspect: { what: 'interface' },
        ports_exposure: { nodeId: 'a.1', mode: 'hide' },
        duplicate_node: { nodeId: 'a.1' },
        workflow_set: { field: 'name', value: 'x' },
        playground_bind: { field: 'message', input: 'q' },
        playground_unbind: { field: 'all' },
        playground_reply: { nodeId: 'a.1', port: 'o', on: true }
      };
      const [cmd] = d.toCommands(validateToolArgs(d.inputSchema, sample[d.verb] ?? {}));
      expect(describeCommand(cmd).length).toBeGreaterThan(0);
    }
  });
});

describe('describeCommand for commands without a tool of their own', () => {
  it('still describes the Console-only and folded commands', () => {
    const commands: Command[] = [
      { type: 'interface_pull', side: 'input', id: 'q' },
      { type: 'interface_move', side: 'input', id: 'q', position: 2 },
      { type: 'ports_move', nodeId: 'a.1', port: 'o', position: 1 },
      { type: 'bus_list' },
      { type: 'interface_list' },
      { type: 'ports_list', nodeId: 'a.1' },
      { type: 'workflow_get' },
      { type: 'playground_get' },
      { type: 'playground_chat', edit: { kind: 'sub_replies', on: true } },
      { type: 'playground_chat', edit: { kind: 'move_turns' } }
    ];
    for (const command of commands) expect(describeCommand(command).length).toBeGreaterThan(0);
  });
});
