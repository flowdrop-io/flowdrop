/**
 * Palette: node types the host marked deprecated are not offered for adding.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import NodeSidebar from '$lib/components/NodeSidebar.svelte';
import { FLOWDROP_INSTANCE_KEY } from '$lib/stores/getInstance.svelte.js';
import type { NodeMetadata } from '$lib/types/index.js';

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
    inputs: [],
    outputs: [],
    configSchema: { type: 'object', properties: {} },
    ...extra
  }) as unknown as NodeMetadata;

function render(nodes: NodeMetadata[]) {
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
  app = mount(NodeSidebar, {
    target,
    props: { nodes, onadd: vi.fn(), categoriesDefaultOpen: true },
    context: new Map([[FLOWDROP_INSTANCE_KEY, fd]])
  });
  flushSync();
  return target;
}

describe('NodeSidebar deprecated types', () => {
  it('hides a deprecated type and shows the others', () => {
    const target = render([
      type('text_input', 'Text Input'),
      type('run_workflow', 'Run Workflow', { deprecated: { replacement: 'workflow:<id>' } })
    ]);
    const text = target.textContent ?? '';
    expect(text).toContain('Text Input');
    expect(text).not.toContain('Run Workflow');
  });
});
