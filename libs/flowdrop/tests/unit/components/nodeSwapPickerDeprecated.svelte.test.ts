/**
 * Swap picker: deprecated node types are not offered as swap targets.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import NodeSwapPicker from '$lib/components/NodeSwapPicker.svelte';
import { FLOWDROP_INSTANCE_KEY } from '$lib/stores/getInstance.svelte.js';
import type { NodeMetadata, WorkflowNode } from '$lib/types/index.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

let app: ReturnType<typeof mount> | null = null;

afterEach(() => {
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
});

const type = (id: string, name: string, extra: Partial<NodeMetadata> = {}) =>
  ({
    node_type_id: id,
    name,
    category: 'inputs',
    version: '1.0.0',
    inputs: [],
    outputs: [],
    ...extra
  }) as unknown as NodeMetadata;

describe('NodeSwapPicker deprecated types', () => {
  it('hides a deprecated type and shows the others', () => {
    const current = type('current', 'Current Node');
    const currentNode = {
      id: 'n1',
      type: 'default',
      position: { x: 0, y: 0 },
      data: { label: 'Current Node', config: {}, metadata: current }
    } as unknown as WorkflowNode;
    const fd = {
      categories: {
        getLabel: (c: string) => c,
        getColor: () => 'var(--fd-primary)',
        getIcon: () => 'mdi:cube',
        getOrder: () => [],
        categories: []
      },
      messages: () => ({})
    };
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(NodeSwapPicker, {
      target,
      props: {
        currentNode,
        availableNodes: [
          type('text_input', 'Text Input'),
          type('run_workflow', 'Run Workflow', { deprecated: { replacement: 'workflow:<id>' } })
        ],
        onSelect: vi.fn(),
        onCancel: vi.fn()
      },
      context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
    });
    flushSync();
    const text = target.textContent ?? '';
    expect(text).toContain('Text Input');
    expect(text).not.toContain('Run Workflow');
  });
});
