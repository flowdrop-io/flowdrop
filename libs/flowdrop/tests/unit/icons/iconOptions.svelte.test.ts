import { flushSync, mount, unmount } from 'svelte';
import { _api } from '@iconify/svelte';
import Icon from '$lib/icons/Icon.svelte';
import { registerIcons, setIconFetching } from '$lib/icons/registry.svelte.js';

// Iconify keeps what it has loaded and asked for, so every test names its own icons.
const requests: string[] = [];
const mounted: Array<() => void> = [];

function show(props: { icon: string; class?: string }): HTMLElement {
  const target = document.createElement('div');
  const component = mount(Icon, { target, props });
  mounted.push(() => unmount(component));
  flushSync();
  return target;
}

/** Iconify queues its requests with timers. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 50));
  flushSync();
}

const requested = (name: string) => requests.some((url) => url.includes(name));

beforeEach(() => {
  requests.length = 0;
  _api.setFetch((async (url: string) => {
    requests.push(url);
    return new Response('404', { status: 404 });
  }) as typeof fetch);
});

afterEach(() => {
  mounted.splice(0).forEach((destroy) => destroy());
  setIconFetching(true);
});

describe('icon fetching', () => {
  it('is on by default for an icon that is not bundled', async () => {
    show({ icon: 'mdi:abacus' });
    await settle();
    expect(requested('abacus')).toBe(true);
  });

  it('is never needed for a bundled icon', async () => {
    const target = show({ icon: 'mdi:cog', class: 'mine' });
    await settle();
    expect(target.querySelector('svg.iconify.mine path')).not.toBeNull();
    expect(requests).toEqual([]);
  });

  it('switched off, makes no request and leaves bundled icons shown', async () => {
    setIconFetching(false);
    const unknown = show({ icon: 'mdi:ab-testing' });
    const otherSet = show({ icon: 'lucide:anchor' });
    const bundled = show({ icon: 'mdi:cog' });
    await settle();
    expect(requests).toEqual([]);
    expect(unknown.querySelector('svg')).toBeNull();
    expect(otherSet.querySelector('svg')).toBeNull();
    expect(bundled.querySelector('svg')).not.toBeNull();
  });

  it('switched on again, loads what was held back', async () => {
    setIconFetching(false);
    show({ icon: 'mdi:access-point' });
    await settle();
    expect(requests).toEqual([]);

    setIconFetching(true);
    flushSync();
    await settle();
    expect(requested('access-point')).toBe(true);
  });
});

describe('registerIcons', () => {
  const body = '<path d="M0 0h24v24H0z"/>';

  it('shows registered icons without a request, also ones already on the page', async () => {
    setIconFetching(false);
    const earlier = show({ icon: 'acme:logo' });
    expect(earlier.querySelector('svg')).toBeNull();

    registerIcons({ prefix: 'acme', width: 24, height: 24, icons: { logo: { body } } });
    flushSync();
    await settle();
    expect(earlier.querySelector('svg path')).not.toBeNull();
    expect(show({ icon: 'acme:logo' }).querySelector('svg path')).not.toBeNull();
    expect(requests).toEqual([]);
  });

  it('also shows an icon that was asked from the API before and not found', async () => {
    const earlier = show({ icon: 'late:logo' });
    await settle();
    registerIcons({ prefix: 'late', icons: { logo: { body } } });
    flushSync();
    expect(earlier.querySelector('svg path')).not.toBeNull();
  });

  it('takes several collections and their aliases', () => {
    registerIcons([
      { prefix: 'one', icons: { a: { body } } },
      { prefix: 'two', icons: { b: { body } }, aliases: { c: { parent: 'b' } } }
    ]);
    for (const icon of ['one:a', 'two:b', 'two:c']) {
      expect(show({ icon }).querySelector('svg')).not.toBeNull();
    }
  });
});
