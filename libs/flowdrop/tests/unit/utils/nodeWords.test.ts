/**
 * What an editor calls its nodes: by kind, with the host's terms, and by the
 * type list the backend sends now rather than the copy saved with a node.
 */
import { describe, expect, it } from 'vitest';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { defaultMessages, mergeMessages } from '$lib/messages/index.js';
import { buildDefaultContextMenuEntries } from '$lib/editor/contextMenu.js';
import type { ContextMenuContext } from '$lib/editor/contextMenu.js';
import { compareWorkflows } from '$lib/utils/workflowCompare.js';
import { nodeAriaLabel } from '$lib/utils/nodeAriaLabel.js';
import type { NodeMetadata, Workflow, WorkflowNode } from '$lib/types/index.js';

const type = (id: string, over: Partial<NodeMetadata> = {}) =>
  ({ node_type_id: id, name: id, inputs: [], outputs: [], ...over }) as unknown as NodeMetadata;
const node = (id: string, metadata: NodeMetadata): WorkflowNode =>
  ({
    id,
    type: 'universalNode',
    position: { x: 0, y: 0 },
    data: { label: id, config: {}, metadata }
  }) as unknown as WorkflowNode;

const step = node('a', type('http'));
const note = node('n', type('memo', { type: 'note' }));
const frame = node('f', type('frame'));

describe('fd.words', () => {
  it('counts a mixed selection by kind, and only steps as steps', () => {
    const fd = createFlowDropInstance({ id: 'words-count' });
    expect(fd.words.count([step, note], 1)).toBe('1 step, 1 note and 1 wire');
    expect(fd.words.stepsIn([step, note])).toBe(1);
  });

  it('takes `executable` from the type list, which is newer than the saved copy', () => {
    const fd = createFlowDropInstance({ id: 'words-now' });
    expect(fd.words.kindOf(frame)).toBe('step');
    fd.nodeTypes.set([type('frame', { executable: false })]);
    expect(fd.words.kindOf(frame)).toBe('item');
    expect(fd.words.configure(frame)).toBe('Configure item');
    expect(fd.words.configure(step)).toBe('Configure step');
  });

  it('says the host’s terms', () => {
    const fd = createFlowDropInstance({ id: 'words-terms' });
    fd.setMessages(() =>
      mergeMessages(defaultMessages, { terms: { step: { one: 'stage', many: 'stages' } } })
    );
    expect(fd.words.count([step, step, note])).toBe('2 stages and 1 note');
    expect(fd.words.configure(step)).toBe('Configure stage');
  });
});

it('two surfaces on one instance: the editor’s texts count, and come back', () => {
  const fd = createFlowDropInstance({ id: 'words-shared' });
  const say = (one: string) => () =>
    mergeMessages(defaultMessages, { terms: { step: { one, many: `${one}s` } } });
  const editor = fd.provideMessages(say('stage'));
  const playground = fd.provideMessages(say('task'), 'playground');
  expect(fd.words.count([step, step])).toBe('2 stages');
  playground();
  expect(fd.words.count([step, step])).toBe('2 stages');
  editor();
  expect(fd.words.count([step, step])).toBe('2 steps');
});

describe('where a note is not a step', () => {
  const fd = createFlowDropInstance({ id: 'words-places' });
  const labels = (nodes: WorkflowNode[]) =>
    buildDefaultContextMenuEntries(
      {
        target: nodes.length > 1 ? 'selection' : 'node',
        nodes,
        nodeTypes: [],
        position: { x: 0, y: 0 },
        actions: { tidyNodes() {}, swapNode() {} }
      } as unknown as ContextMenuContext,
      defaultMessages.contextMenu,
      { words: fd.words }
    ).flatMap((entry) => ('label' in entry ? [entry.label] : []));

  it('the canvas menu', () => {
    expect(labels([step])).toEqual(expect.arrayContaining(['Swap step', 'Tidy step']));
    expect(labels([note])).toEqual(expect.arrayContaining(['Swap note', 'Tidy note']));
    expect(labels([step, note])).toEqual(['Tidy 1 step and 1 note', 'Delete 1 step and 1 note']);
  });

  it('the name a screen reader hears', () => {
    const { graph } = defaultMessages.nodes;
    expect(nodeAriaLabel(graph, 'note', 'Remember')).toBe('Step: Remember');
    expect(nodeAriaLabel(graph, 'note', 'Remember', 'note')).toBe('Note: Remember');
  });

  it('the comparison of two versions', () => {
    const flow = (...nodes: WorkflowNode[]) => ({ nodes, edges: [] }) as unknown as Workflow;
    const { nodesOnlyMine } = compareWorkflows(flow(step, note), flow(step), fd.words.termFor);
    expect(nodesOnlyMine).toEqual([{ id: 'n', label: 'n', kind: 'note' }]);
    expect(defaultMessages.compare.stepOnly(nodesOnlyMine[0])).toBe('Note "n"');
    expect(defaultMessages.compare.stepOnly({ label: 'n' })).toBe('Step "n"');
  });
});
