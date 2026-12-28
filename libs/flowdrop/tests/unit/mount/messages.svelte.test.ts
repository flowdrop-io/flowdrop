/**
 * `messages` as a mount option: every mount function shows the host's texts and
 * terms, in the components and in code outside the component tree.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import App from '$lib/components/App.svelte';
import { mountFlowDropApp, mountWorkflowEditor } from '$lib/svelte-app.js';
import type { MountedFlowDropApp } from '$lib/svelte-app.js';
import { mountPlayground } from '$lib/playground/mount.js';
import { DEFAULT_PORT_CONFIG } from '$lib/config/defaultPortConfig.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import {
  defaultMessages,
  mergeMessages,
  messagesContext,
  provideMountMessages
} from '$lib/messages/index.js';
import ProviderSwap from '$lib/stories/ProviderSwap.svelte';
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

  it.each([[[]], [null], [{ terms: { step: 'Schritt' } }]])(
    'opens with %j from a backend',
    async (json) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const el = host();
      const app = await mountFlowDropApp(el, {
        ...base,
        instanceId: `texts-bad-${JSON.stringify(json).length}`,
        messages: json as unknown as MessagesOverride
      });
      mounted.push(app);
      await settle();
      expect(el.querySelector(`[aria-label="${defaultMessages.tidy.auto}"]`)).not.toBeNull();
      warn.mockRestore();
    }
  );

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

  it('what shows the instance’s texts follows an editor that comes and goes', () => {
    const instance = createFlowDropInstance({ id: 'messages-follow' });
    const seen: string[] = [];
    const stop = $effect.root(() => {
      $effect(() => {
        seen.push(instance.messages().common.save);
      });
    });
    flushSync();
    const release = instance.provideMessages(() =>
      mergeMessages(defaultMessages, { common: { save: 'Sichern' } })
    );
    flushSync();
    release();
    flushSync();
    expect(seen).toEqual([defaultMessages.common.save, 'Sichern', defaultMessages.common.save]);
    stop();
    instance.destroy();
  });

  it('an editor that replaces another in one update keeps its texts and its switch', () => {
    const instance = createFlowDropInstance({ id: 'messages-swap' });
    const target = document.createElement('div');
    const view = mount(ProviderSwap, { target, props: { fd: instance } });
    flushSync();
    expect(target.textContent?.trim()).toBe('first false');
    view.swap();
    flushSync();
    expect(target.textContent?.trim()).toBe('second false');
    void unmount(view);
    expect(instance.messages()).toBe(defaultMessages);
    instance.destroy();
  });

  it('an editor without texts takes those it stands under, and leaves the instance’s', () => {
    const instance = createFlowDropInstance({ id: 'mount-inner' });
    instance.provideMessages(() => mergeMessages(defaultMessages, { common: { save: 'Sichern' } }));
    const outer = mergeMessages(defaultMessages, {
      terms: { step: { one: 'stage', many: 'stages' } }
    });
    const target = document.createElement('div');
    document.body.appendChild(target);
    const app = mount(App, {
      target,
      context: messagesContext(() => outer),
      props: { instance, workflow } as never
    });
    flushSync();
    expect(target.querySelector('.fd-zoom-status__count')?.textContent).toContain('0 stages');
    expect(instance.messages().common.save).toBe('Sichern');
    void unmount(app);
    expect(instance.messages().common.save).toBe('Sichern');
  });
});
