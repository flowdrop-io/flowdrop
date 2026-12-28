/**
 * What the person reads before an agent's change: names, not ids; a note is a
 * note; and nodes that the same batch adds have names too.
 */
import { describe, expect, it } from 'vitest';
import { approvalText } from '$lib/webmcp/approvalLines.js';
import { defaultMessages, mergeMessages } from '$lib/messages/index.js';
import type { Command } from '$lib/commands/types.js';
import type { NodeMetadata, Workflow } from '$lib/types/index.js';

const type = (id: string, name: string, over: Partial<NodeMetadata> = {}) =>
  ({ node_type_id: id, name, inputs: [], outputs: [], ...over }) as unknown as NodeMetadata;
const nodeTypes = [
  type('http', 'HTTP Request'),
  type('memo', 'Sticky note', { type: 'note' }),
  type('frame', 'Frame', { executable: false })
];
const node = (id: string, label: string, typeId: string) => ({
  id,
  position: { x: 0, y: 0 },
  data: { label, config: {}, metadata: nodeTypes.find((t) => t.node_type_id === typeId) }
});
const workflow = {
  id: 'w',
  name: 'W',
  nodes: [
    node('http.1', 'Fetch', 'http'),
    node('http.2', 'Send', 'http'),
    node('http.3', 'Send', 'http'),
    node('memo.1', 'Remember', 'memo')
  ],
  edges: []
} as unknown as Workflow;

const text = (commands: Command[], messages = defaultMessages) =>
  approvalText(commands, { workflow, nodeTypes, messages });
const line = (command: Command) => text([command]).lines[0];

describe('approvalText', () => {
  it('says the name of a step instead of its id', () => {
    expect(line({ type: 'delete_node', nodeId: 'http.1' })).toBe('Delete step "Fetch"');
    expect(
      line({
        type: 'connect',
        sourceNodeId: 'http.1',
        sourcePort: 'out',
        targetNodeId: 'http.2',
        targetPort: 'in'
      } as Command)
    ).toBe('Connect "Fetch":out → "Send" (http.2):in');
    expect(line({ type: 'disconnect_node', nodeId: 'http.1' })).toBe(
      'Remove every wire of "Fetch"'
    );
  });

  it('keeps the id beside a name that two steps share, and alone when nothing has it', () => {
    expect(line({ type: 'delete_node', nodeId: 'http.3' })).toBe('Delete step "Send" (http.3)');
    expect(line({ type: 'delete_node', nodeId: 'gone.1' })).toBe('Delete step gone.1');
  });

  it('calls a note a note and what does not run an item', () => {
    expect(line({ type: 'add_node', nodeTypeId: 'memo' } as Command)).toBe(
      'Add note "Sticky note"'
    );
    expect(line({ type: 'add_node', nodeTypeId: 'frame' } as Command)).toBe('Add item "Frame"');
    expect(line({ type: 'delete_node', nodeId: 'memo.1' })).toBe('Delete note "Remember"');
  });

  it('names what the batch adds itself, and sums it up by kind', () => {
    const { lines, summary } = text([
      { type: 'add_node', nodeTypeId: 'http' },
      { type: 'add_node', nodeTypeId: 'memo' },
      { type: 'set_config', nodeId: 'http.4', key: 'url', value: 'x' },
      { type: 'delete_node', nodeId: 'http.1' }
    ] as Command[]);
    expect(lines).toEqual([
      'Add step "HTTP Request"',
      'Add note "Sticky note"',
      'Set "HTTP Request".url = x',
      'Delete step "Fetch"'
    ]);
    expect(summary).toBe(
      '4 changes — adds 1 step and 1 note, deletes 1 step, sets 1 config key. Applied together, undone together.'
    );
  });

  it('keeps the name the person knows when the batch renames before it deletes', () => {
    expect(
      text([
        { type: 'rename_node', nodeId: 'http.1', label: 'Unused' },
        { type: 'delete_node', nodeId: 'http.1' }
      ] as Command[]).lines
    ).toEqual(['Rename "Fetch" to "Unused"', 'Delete step "Fetch"']);
  });

  it('says the host’s terms, and leaves the commands as they were', () => {
    const command = { type: 'delete_node', nodeId: 'http.1' } as Command;
    const terms = { step: { one: 'stage', many: 'stages' } };
    expect(text([command], mergeMessages(defaultMessages, { terms })).lines).toEqual([
      'Delete stage "Fetch"'
    ]);
    expect(command).toEqual({ type: 'delete_node', nodeId: 'http.1' });
  });

  it('does not say node or edge in any line of a list or a lane without steps', () => {
    const { lines } = text([
      { type: 'list_nodes' },
      { type: 'list_edges' },
      { type: 'list_types' },
      { type: 'set_lanes', name: 'Team', lanes: [{ name: 'Review', nodes: [] }] }
    ] as Command[]);
    expect(lines.join('\n')).not.toMatch(/\b(node|edge)s?\b/i);
    expect(lines[3]).toContain('Review: empty');
  });
});
