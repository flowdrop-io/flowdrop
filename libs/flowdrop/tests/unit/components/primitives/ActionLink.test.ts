import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { mount, unmount, flushSync, createRawSnippet } from 'svelte';
import ActionLink from '$lib/components/primitives/ActionLink.svelte';

let instance: ReturnType<typeof mount> | null = null;
const assign = vi.fn();
const open = vi.fn();
const realLocation = window.location;

beforeEach(() => {
  assign.mockReset();
  open.mockReset();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...realLocation, assign }
  });
  vi.spyOn(window, 'open').mockImplementation(open);
});

afterEach(() => {
  if (instance) unmount(instance);
  instance = null;
  document.body.innerHTML = '';
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  vi.restoreAllMocks();
});

function render(props: Record<string, unknown>) {
  const target = document.createElement('div');
  document.body.appendChild(target);
  instance = mount(ActionLink, {
    target,
    props: {
      href: '/go',
      children: createRawSnippet(() => ({ render: () => '<span>Go</span>' })),
      ...props
    } as never
  });
  flushSync();
  return target.firstElementChild as HTMLElement;
}

describe('primitives/ActionLink', () => {
  it('is a link without an onclick, with no role', () => {
    const el = render({});
    expect(el.tagName).toBe('A');
    expect(el.getAttribute('href')).toBe('/go');
    expect(el.hasAttribute('role')).toBe(false);
  });

  it('is a real button with an onclick, with no href', () => {
    const el = render({ onclick: vi.fn() });
    expect(el.tagName).toBe('BUTTON');
    expect(el.getAttribute('type')).toBe('button');
    expect(el.hasAttribute('href')).toBe(false);
    expect(el.hasAttribute('role')).toBe(false);
  });

  it('passes class, title, ariaLabel and extra attributes through', () => {
    for (const onclick of [undefined, vi.fn()]) {
      const el = render({
        onclick,
        class: 'mine',
        title: 'T',
        ariaLabel: 'Go, now',
        'data-dirty': 'true'
      });
      expect(el.className).toContain('mine');
      expect(el.getAttribute('title')).toBe('T');
      expect(el.getAttribute('aria-label')).toBe('Go, now');
      expect(el.getAttribute('data-dirty')).toBe('true');
      unmount(instance!);
      instance = null;
      document.body.innerHTML = '';
    }
  });

  it('runs the handler, then follows the href', () => {
    const order: string[] = [];
    assign.mockImplementation(() => order.push('assign'));
    render({ onclick: () => order.push('handler') }).click();
    expect(order).toEqual(['handler', 'assign']);
    expect(assign).toHaveBeenCalledWith('/go');
  });

  it('does not follow the href when the handler prevents default', () => {
    render({ onclick: (e: Event) => e.preventDefault() }).click();
    expect(assign).not.toHaveBeenCalled();
  });

  it("goes nowhere for href '#' or ''", () => {
    for (const href of ['#', '']) {
      const onclick = vi.fn();
      render({ href, onclick }).click();
      expect(onclick).toHaveBeenCalledTimes(1);
      unmount(instance!);
      instance = null;
      document.body.innerHTML = '';
    }
    expect(assign).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('opens an external button in a new tab with noopener', () => {
    render({ onclick: vi.fn(), href: 'https://example.com/d', external: true }).click();
    expect(open).toHaveBeenCalledWith('https://example.com/d', '_blank', 'noopener,noreferrer');
    expect(assign).not.toHaveBeenCalled();
  });

  it('gives an external link target and rel', () => {
    const el = render({ external: true });
    expect(el.getAttribute('target')).toBe('_blank');
    expect(el.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('keeps a disabled button focusable, announced, and inert', () => {
    const onclick = vi.fn();
    const el = render({ onclick, disabled: true });
    expect(el.getAttribute('aria-disabled')).toBe('true');
    expect(el.hasAttribute('disabled')).toBe(false);
    el.focus();
    expect(document.activeElement).toBe(el);
    el.click();
    expect(onclick).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('stops a disabled link from navigating', () => {
    const el = render({ disabled: true });
    expect(el.getAttribute('aria-disabled')).toBe('true');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    el.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });

  it('takes its accessible name from ariaLabel', () => {
    expect(render({ ariaLabel: 'Save, Unsaved changes' }).getAttribute('aria-label')).toBe(
      'Save, Unsaved changes'
    );
  });
});
