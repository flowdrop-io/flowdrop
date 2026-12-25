/**
 * The swap panel says so when the old node's dynamic inputs, outputs or
 * branches will not be carried over, even when there is nothing else to map.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import SwapMappingEditor from '$lib/components/SwapMappingEditor.svelte';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { FLOWDROP_INSTANCE_KEY } from '$lib/stores/getInstance.svelte.js';
import { createTestNode, createTestNodeMetadata } from '../../utils/index.js';
import type { InteractiveSwapState } from '$lib/utils/nodeSwap.js';

const NOTE = 'Dynamic inputs, outputs and branches are not carried over.';

let app: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
});

function stateFor(config: Record<string, unknown>): InteractiveSwapState {
  const oldNode = createTestNode({ id: 'old' });
  oldNode.data.config = config;
  return {
    oldNode,
    newMetadata: createTestNodeMetadata({ name: 'New' }),
    newNodeId: 'new',
    portMappings: [],
    autoPortMappings: [],
    lostEdges: [],
    configMappings: [],
    availableNewInputs: [],
    availableNewOutputs: []
  };
}

function mountEditor(state: InteractiveSwapState): HTMLElement {
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(SwapMappingEditor, {
    target,
    context: new Map([[FLOWDROP_INSTANCE_KEY, createFlowDropInstance()]]),
    props: { interactiveState: state, onConfirm: () => {}, onCancel: () => {}, onBack: () => {} }
  });
  flushSync();
  return target;
}

describe('SwapMappingEditor dynamic port note', () => {
  it('shows the note for an old node with branches, with no rows at all', () => {
    const target = mountEditor(stateFor({ branches: [{ name: 'a' }] }));
    expect(target.textContent).toContain(NOTE);
  });

  it('shows no note for an old node without dynamic port config', () => {
    const target = mountEditor(stateFor({ label: 'x', branches: [] }));
    expect(target.textContent).not.toContain(NOTE);
  });
});

describe('SwapMappingEditor: connections that have no row', () => {
  it('lists them and counts them as lost', () => {
    const lost = {
      id: 'e1',
      source: 'src',
      target: 'old',
      sourceHandle: 'src-output-value',
      targetHandle: 'old-input-title'
    };
    const target = mountEditor({ ...stateFor({}), lostEdges: [lost] });
    expect(target.textContent).toContain('title');
    expect(target.textContent).toContain('1 connection will be lost');
    expect(target.textContent).not.toContain('No connections or config to map.');
  });
});
