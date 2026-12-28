/**
 * Hidden and marked node types: what the sidebar, the swap picker and a node's
 * panel show of them. The rule itself is in utils/nodeOffer.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import NodeSidebar from '$lib/components/NodeSidebar.svelte';
import NodeSwapPicker from '$lib/components/NodeSwapPicker.svelte';
import ReadOnlyDetails from '$lib/components/ReadOnlyDetails.svelte';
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

const type = (id: string, extra: Partial<NodeMetadata> = {}) =>
  ({
    node_type_id: id,
    name: id,
    description: `${id} description`,
    category: 'inputs',
    inputs: [],
    outputs: [],
    ...extra
  }) as unknown as NodeMetadata;

const deprecated = { label: 'Deprecated', tone: 'warning', message: 'Use plain instead' } as const;
const types = [
  type('plain'),
  type('old', { marker: deprecated }),
  type('gone', { palette: { hidden: true } }),
  type('forbidden', { can: { add: false } })
];

const context = new Map([
  [
    FLOWDROP_INSTANCE_KEY,
    {
      categories: {
        getLabel: (c: string) => c,
        getColor: () => 'var(--fd-primary)',
        getIcon: () => 'mdi:cube',
        getOrder: () => [],
        categories: []
      },
      messages: () => ({})
    }
  ]
]);

function render(component: Parameters<typeof mount>[0], props: Record<string, unknown>) {
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(component, { target, props, context });
  flushSync();
  return target;
}

const names = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)].map((el) => el.textContent?.trim());

describe('sidebar', () => {
  it('lists what is offered, with the marker as text, in the name and in the tooltip', () => {
    const root = render(NodeSidebar, { nodes: types, categoriesDefaultOpen: true });
    expect(names(root, '.flowdrop-node-item h4')).toEqual(['plain', 'old']);
    expect(names(root, '.fd-sidebar-flat-name')).toEqual(['plain', 'old']);
    const old = root.querySelectorAll<HTMLElement>('.flowdrop-node-item')[1];
    expect(old.textContent).toContain('Deprecated');
    expect(old.getAttribute('aria-label')).toMatch(/old.*, Deprecated$/);
    expect(old.title).toBe('old description\nUse plain instead');
    expect(root.querySelectorAll('.flowdrop-node-item')[0].textContent).not.toContain('Deprecated');
  });

  it('says that there is nothing when every type is hidden', () => {
    const root = render(NodeSidebar, { nodes: [types[2]] });
    expect(root.querySelector('.flowdrop-node-item')).toBeNull();
    expect(root.textContent).toContain('No step types available');
  });
});

describe('swap picker', () => {
  const node = (metadata: NodeMetadata) =>
    ({
      id: 'n.1',
      type: 'universalNode',
      position: { x: 0, y: 0 },
      data: { label: 'n', config: {}, metadata }
    }) as unknown as WorkflowNode;
  const props = (metadata: NodeMetadata, available = types) => ({
    currentNode: node(metadata),
    availableNodes: available,
    onSelect: vi.fn(),
    onCancel: vi.fn()
  });

  it('lists what is offered, with the marker', () => {
    const root = render(NodeSwapPicker, props(types[0]));
    expect(names(root, '.swap-picker__item-name')).toEqual(['plain', 'old']);
    expect(root.querySelectorAll('.swap-picker__item')[1].textContent).toContain('Deprecated');
  });

  it('still offers the newer version of a hidden type to its own node', () => {
    const newer = type('gone', { palette: { hidden: true }, version: '2.0.0' });
    const root = render(NodeSwapPicker, props(type('gone', { version: '1.0.0' }), [newer]));
    expect(root.querySelector('.swap-picker__upgrade')).not.toBeNull();
  });
});

describe('node panel', () => {
  it('shows the marker with its sentence', () => {
    const root = render(ReadOnlyDetails, { id: 'n.1', details: [], marker: deprecated });
    const line = root.querySelector('[data-testid="node-type-marker"]');
    expect(line?.textContent).toContain('Deprecated');
    expect(line?.textContent).toContain('Use plain instead');
  });

  it('shows nothing without one', () => {
    const root = render(ReadOnlyDetails, { id: 'n.1', details: [] });
    expect(root.querySelector('[data-testid="node-type-marker"]')).toBeNull();
  });
});
