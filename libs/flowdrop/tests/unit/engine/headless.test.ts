/**
 * Unit Test - the headless preview call, from the source
 */

import { describe, expect, it } from 'vitest';
import { commandHelp, commandHelpText, runCommands } from '$lib/engine/headless.js';
import { deepFreeze, NODE_TYPES, workflow } from './engineFixtures.js';

const run = (commands: string[], input = workflow()) =>
  runCommands(deepFreeze({ workflow: input, nodeTypes: NODE_TYPES, commands }));

describe('runCommands', () => {
  it('runs the lines one after the other on frozen input', () => {
    const output = run(['swap text.1 with writer', 'delete sink.1', 'help']);
    if (!output.ok) throw new Error(output.message);

    expect(output.workflow.nodes.map((node) => node.id)).toEqual(['reader.1', 'writer.1']);
    expect(output.results).toHaveLength(3);
    expect(output.results[1]).toEqual({ ok: true, message: 'Deleted node sink.1' });
  });

  it('says which line failed, and gives no workflow back', () => {
    expect(run(['delete sink.1', 'help', 'delete text.9'])).toEqual({
      ok: false,
      position: 2,
      code: 'NODE_NOT_FOUND',
      values: { node: 'text.9' },
      message: 'Node not found: text.9. Nodes in this workflow: reader.1, text.1.'
    });
  });

  it.each([
    ['swap text.1 with nope', 'NODE_TYPE_NOT_FOUND', { type: 'nope' }],
    ['swap text.1 with locked', 'FORBIDDEN', { type: 'locked' }],
    ['swap text.9 with writer', 'NODE_NOT_FOUND', { node: 'text.9' }],
    ['delete', 'PARSE_ERROR', { line: 'delete' }],
    ['add text', 'NOT_IN_PREVIEW', { command: 'add' }],
    ['undo', 'EDITOR_REQUIRED', { command: 'undo' }],
    ['redo', 'EDITOR_REQUIRED', { command: 'redo' }],
    ['config text.1', 'EDITOR_REQUIRED', { command: 'config' }],
    ['select text.1', 'EDITOR_REQUIRED', { command: 'select' }],
    ['canvas fit', 'EDITOR_REQUIRED', { command: 'canvas' }],
    ['canvas pan 1,2', 'EDITOR_REQUIRED', { command: 'canvas' }],
    ['save', 'EDITOR_REQUIRED', { command: 'save' }],
    ['session send "hi"', 'EDITOR_REQUIRED', { command: 'session' }]
  ])('fails %s with %s', (line, code, values) => {
    expect(run([line])).toMatchObject({ ok: false, position: 0, code, values });
  });

  it('leaves what needs an editor out of the help, in every form', () => {
    const names = commandHelp().map((row) => row.name);
    expect(names).toContain('delete');
    for (const name of ['undo', 'redo', 'config', 'select', 'canvas']) {
      expect(names).not.toContain(name);
    }
    expect(commandHelpText()).not.toContain('canvas');
    const output = run(['help']);
    expect(output.ok && output.results[0]).toMatchObject({ message: commandHelpText() });
  });
});
