import { describe, it, expect } from 'vitest';
import {
  isMutatingCommand,
  isLayoutCommand,
  isViewCommand,
  isDocumentChange
} from '../../../src/lib/chat/commandClassifier.js';
import { parseCommand } from '../../../src/lib/commands/parser.js';

describe('isMutatingCommand', () => {
  describe('read-only commands return false', () => {
    it.each([
      'list_nodes',
      'list_edges',
      'list_types',
      'describe_type',
      'search_types',
      'info',
      'get_config',
      'inspect_node_layout',
      'bus_list',
      'interface_list',
      'ports_list',
      'workflow_get',
      'playground_get',
      'help'
    ])('%s is read-only', (commandType) => {
      expect(isMutatingCommand(commandType)).toBe(false);
    });
  });

  describe('mutating commands return true', () => {
    it.each([
      'add',
      'remove',
      'connect',
      'disconnect',
      'set_config',
      'layout',
      'rename',
      'move',
      'swap'
    ])('%s is mutating', (commandType) => {
      expect(isMutatingCommand(commandType)).toBe(true);
    });
  });

  it.each([
    'bus_create',
    'bus_put',
    'bus_take_off',
    'bus_plug',
    'bus_rename',
    'bus_delete',
    'interface_expose',
    'interface_add',
    'interface_remove',
    'interface_rename',
    'interface_bind',
    'interface_set',
    'interface_pull',
    'interface_move',
    'ports_exposure',
    'ports_move',
    'duplicate_node',
    'workflow_set',
    'playground_chat'
  ])('the editor-parity write %s is mutating, so the assistant confirm gate applies', (type) => {
    expect(isMutatingCommand(type)).toBe(true);
    expect(isViewCommand(type)).toBe(false);
    expect(isLayoutCommand(type)).toBe(false);
  });

  it('treats unknown commands as mutating', () => {
    expect(isMutatingCommand('unknown_command')).toBe(true);
  });
});

describe('isLayoutCommand', () => {
  it.each(['auto_layout', 'beautify_layout', 'beautify_node', 'lanes_tidy', 'set_lanes'])(
    '%s re-positions nodes',
    (commandType) => {
      expect(isLayoutCommand(commandType)).toBe(true);
    }
  );

  // Viewport commands only move the camera — they must stay runnable even when
  // AI layout changes are disabled (issue #36).
  it.each([
    'canvas_action',
    'add_node',
    'move_node',
    'move_to_lane',
    'set_config',
    'unknown_command'
  ])('%s is not a layout command', (commandType) => {
    expect(isLayoutCommand(commandType)).toBe(false);
  });

  it('matches the parsed command types for the layout DSL commands', () => {
    for (const input of [
      'layout beautify',
      'layout auto',
      'layout auto --direction vertical',
      'layout node beautify compose.1 ports'
    ]) {
      const parsed = parseCommand(input);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(isLayoutCommand(parsed.command.type)).toBe(true);
    }

    // `canvas fitview` must NOT be classified as a layout change.
    const fitview = parseCommand('canvas fitview');
    expect(fitview.ok).toBe(true);
    if (!fitview.ok) return;
    expect(isLayoutCommand(fitview.command.type)).toBe(false);
  });
});

describe('isDocumentChange', () => {
  it('honours dryRun only for the layout previews', () => {
    expect(isDocumentChange({ type: 'beautify_layout', dryRun: true })).toBe(false);
    expect(isDocumentChange({ type: 'beautify_node', dryRun: true })).toBe(false);
    expect(isDocumentChange({ type: 'lanes_tidy', dryRun: true })).toBe(false);
    expect(isDocumentChange({ type: 'beautify_layout' })).toBe(true);
  });

  it.each(['delete_node', 'add_node', 'set_config', 'clear', 'auto_layout', 'interface_set'])(
    '%s with dryRun: true is still a change',
    (type) => {
      expect(isDocumentChange({ type, dryRun: true })).toBe(true);
    }
  );

  it('reads and view commands are never changes', () => {
    expect(isDocumentChange({ type: 'list_nodes' })).toBe(false);
    expect(isDocumentChange({ type: 'canvas_zoom_in' })).toBe(false);
  });

  it('decides the assistant panel: a parsed dry run auto-runs, a layout opt-out skips only real runs', () => {
    const dry = parseCommand('layout beautify --dry-run');
    const real = parseCommand('layout beautify');
    if (!dry.ok || !real.ok) throw new Error('layout beautify should parse');
    // Approval gate: `!isDocumentChange` runs without asking.
    expect(isDocumentChange(dry.command)).toBe(false);
    expect(isDocumentChange(real.command)).toBe(true);
    // Layout opt-out: `isLayoutCommand && isDocumentChange` skips.
    const skipped = (c: { type: string; dryRun?: boolean }) =>
      isLayoutCommand(c.type) && isDocumentChange(c);
    expect(skipped(real.command)).toBe(true);
    expect(skipped(dry.command)).toBe(false);
  });
});
