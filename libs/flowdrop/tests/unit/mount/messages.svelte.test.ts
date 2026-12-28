/**
 * `messages` as a mount option: every mount function shows the host's texts and
 * terms, in the components and in code outside the component tree.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, tick } from 'svelte';
import { mountFlowDropApp, mountWorkflowEditor } from '$lib/svelte-app.js';
import type { MountedFlowDropApp } from '$lib/svelte-app.js';
import { mountPlayground } from '$lib/playground/mount.js';
import { DEFAULT_PORT_CONFIG } from '$lib/config/defaultPortConfig.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { defaultMessages, provideMountMessages } from '$lib/messages/index.js';
import type { MessagesOverride } from '$lib/messages/index.js';
import type { Workflow } from '$lib/types/index.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

beforeEach(() => {
  window.matchMedia = ((query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {}
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
  vi.spyOn(window, 'fetch').mockRejectedValue(new Error('no network'));
});

const mounted: { destroy(): void }[] = [];

afterEach(() => {
  while (mounted.length) mounted.pop()!.destroy();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const workflow = {
  id: 'wf',
  name: 'W',
  nodes: [],
  edges: [],
  metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
} as unknown as Workflow;

const messages: MessagesOverride = {
  terms: { step: { one: 'stage', many: 'stages' } },
  tidy: { auto: 'Arrange everything' }
};

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    flushSync();
    await tick();
    await new Promise((r) => setTimeout(r, 5));
  }
}

function host(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

const base = { portConfig: DEFAULT_PORT_CONFIG, categories: [], workflow };

describe('the mount option `messages`', () => {
  it.each([
    ['mountFlowDropApp', mountFlowDropApp],
    ['mountWorkflowEditor', mountWorkflowEditor]
  ] as const)('%s shows them on the canvas and hands them to the instance', async (name, mount) => {
    const el = host();
    const app: MountedFlowDropApp = await mount(el, {
      ...base,
      instanceId: `texts-${name}`,
      messages
    });
    mounted.push(app);
    await settle();
    expect(el.querySelector('[aria-label="Arrange everything"]')).not.toBeNull();
    expect(app.instance.messages().swimlanes.stepsStay).toBe('The stages stay');
  });

  it('takes a plain object from JSON', async () => {
    const el = host();
    const app = await mountWorkflowEditor(el, {
      ...base,
      instanceId: 'texts-json',
      messages: JSON.parse('{"tidy":{"auto":"Anordnen"}}')
    });
    mounted.push(app);
    await settle();
    expect(el.querySelector('[aria-label="Anordnen"]')).not.toBeNull();
  });

  it('a playground gets them too', async () => {
    const app = await mountPlayground(host(), {
      workflowId: 'wf',
      workflow,
      instanceId: 'texts-playground',
      messages: { playground: { chat: { placeholder: 'Schreib etwas' } } }
    });
    await settle();
    expect(document.body.innerHTML).toContain('Schreib etwas');
    app.destroy();
  });

  it('the instance is back to the defaults after release', () => {
    const instance = createFlowDropInstance({ id: 'mount-release' });
    const read = () => instance.messages();
    const texts = provideMountMessages(instance, () => ({ common: { save: 'Sichern' } }));
    expect(read().common.save).toBe('Sichern');
    texts.release();
    expect(read()).toBe(defaultMessages);
  });
});
