import { flushSync, mount, unmount } from 'svelte';
import { _api, addCollection } from '@iconify/svelte';
import Icon from '$lib/icons/Icon.svelte';
import { registerIcons, setIconFetching } from '$lib/icons/registry.svelte.js';

// Iconify keeps what it has loaded and asked for, so every test names its own icons.
const requests: string[] = [];
const mounted: Array<() => void> = [];

function show(props: { icon: string; class?: string; replaceable?: boolean }): HTMLElement {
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

const isPlaceholder = (target: HTMLElement) =>
  target.querySelector('svg.fd-icon-placeholder') !== null;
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
    for (const target of [unknown, otherSet]) expect(isPlaceholder(target)).toBe(true);
    expect(isPlaceholder(bundled)).toBe(false);
    expect(bundled.querySelector('svg path')).not.toBeNull();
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
    expect(isPlaceholder(earlier)).toBe(true);

    registerIcons({ prefix: 'acme', width: 24, height: 24, icons: { logo: { body } } });
    flushSync();
    await settle();
    expect(isPlaceholder(earlier)).toBe(false);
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

describe('an icon with the name of one the library has', () => {
  const body = '<path d="M1 1h2v2H1z"/>';
  const isHosts = (target: HTMLElement) =>
    target.querySelector('path')?.getAttribute('d') === 'M1 1h2v2H1z';

  it('replaces it in host data only, never in a control of ours', () => {
    const control = show({ icon: 'mdi:check' });
    const node = show({ icon: 'mdi:check', replaceable: true });
    expect(isHosts(node)).toBe(false);

    registerIcons({ prefix: 'mdi', width: 24, height: 24, icons: { check: { body } } });
    flushSync();
    expect(isHosts(node)).toBe(true);
    expect(isHosts(control)).toBe(false);
    expect(isHosts(show({ icon: 'mdi:check' }))).toBe(false);
    expect(isHosts(show({ icon: 'mdi:check', replaceable: true }))).toBe(true);
  });

  it('does so too when the host put it in a shared Iconify itself', () => {
    addCollection({ prefix: 'mdi', width: 24, height: 24, icons: { close: { body } } });
    expect(isHosts(show({ icon: 'mdi:close' }))).toBe(false);
    expect(isHosts(show({ icon: 'mdi:close', replaceable: true }))).toBe(true);
  });
});

describe('the placeholder', () => {
  it('shows once the API has no answer, and names the icon', async () => {
    const target = show({ icon: 'nowhere:to-be-found', class: 'mine' });
    expect(target.querySelector('svg')).toBeNull();
    await vi.waitFor(() => {
      flushSync();
      expect(isPlaceholder(target)).toBe(true);
    });
    const svg = target.querySelector('svg.mine')!;
    expect(svg.getAttribute('data-icon-missing')).toBe('nowhere:to-be-found');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows for a text that is no icon name', async () => {
    const target = show({ icon: 'not an icon' });
    await settle();
    expect(isPlaceholder(target)).toBe(true);
  });
});

it('says when a collection is refused, and still adds the others', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  registerIcons([
    { prefix: 'broken-set', icons: { good: { body: '<path/>' }, bad: {} as never } },
    { icons: { lost: { body: '<path/>' } } } as never,
    { prefix: 'whole-set', icons: { fine: { body: '<path/>' } } }
  ]);
  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn.mock.calls[0].join(' ')).toContain('broken-set');
  expect(show({ icon: 'whole-set:fine' }).querySelector('svg path')).not.toBeNull();
  warn.mockRestore();
});

it('takes a collection of another provider without a warning', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  registerIcons({ prefix: 'acme', provider: 'own', icons: { a: { body: '<path/>' } } });
  expect(warn).not.toHaveBeenCalled();
  expect(show({ icon: '@own:acme:a' }).querySelector('svg path')).not.toBeNull();
  warn.mockRestore();
});
