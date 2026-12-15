/**
 * Navbar actions: every action has an accessible name at every width (the
 * visible label is hidden on narrow screens). An action that acts (has an
 * onclick) is a real <button>, so Enter/Space are native; an action without one
 * stays a link. A button still follows a real href, as the old link did.
 */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import Navbar from '$lib/components/Navbar.svelte';
import type { NavbarAction } from '$lib/components/Navbar.svelte';

let app: ReturnType<typeof mount> | null = null;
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
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  vi.restoreAllMocks();
});

function mountActions(primaryActions: NavbarAction[], dirty = false) {
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(Navbar, {
    target,
    props: { dirty, showSettings: false, showStatus: false, primaryActions }
  });
  flushSync();
  return target;
}

function render(onSave: (e: Event) => void, dirty = false) {
  return mountActions(
    [
      { label: 'Save', href: '#', variant: 'primary', onclick: onSave },
      { label: 'Export', href: '/export', variant: 'secondary' }
    ],
    dirty
  );
}

/** The two renderings of the first action: split mode and dropdown mode. */
function firstActions(target: HTMLElement): HTMLElement[] {
  return [
    target.querySelector('.flowdrop-navbar__split-actions .flowdrop-navbar__action') as HTMLElement,
    target.querySelector('.flowdrop-navbar__primary-action') as HTMLElement
  ];
}

describe('Navbar action semantics', () => {
  it('renders an action with an onclick as a real button, in both renderings', () => {
    const target = render(vi.fn());
    for (const save of firstActions(target)) {
      expect(save.tagName).toBe('BUTTON');
      expect(save.getAttribute('type')).toBe('button');
      expect(save.hasAttribute('role')).toBe(false);
      expect(save.hasAttribute('href')).toBe(false);
    }
  });

  it('names the button with its label, and adds the unsaved state while dirty', () => {
    for (const dirty of [false, true]) {
      const target = render(vi.fn(), dirty);
      const expected = dirty ? 'Save, Unsaved changes' : 'Save';
      for (const save of firstActions(target)) {
        expect(save.getAttribute('aria-label')).toBe(expected);
        expect(save.getAttribute('aria-label')!.startsWith('Save')).toBe(true);
        expect(save.hasAttribute('data-dirty')).toBe(dirty);
        // The dot is decorative and the name is not duplicated by hidden text.
        expect(save.querySelector('.flowdrop-navbar__dirty-dot')?.getAttribute('aria-hidden')).toBe(
          dirty ? 'true' : undefined
        );
        expect(save.textContent).not.toContain('Unsaved');
      }
      unmount(app!);
      app = null;
      document.body.innerHTML = '';
    }
  });

  it('keeps an action without an onclick a plain link', () => {
    const target = render(vi.fn());
    const exportLink = target.querySelectorAll<HTMLElement>(
      '.flowdrop-navbar__split-actions .flowdrop-navbar__action'
    )[1];
    expect(exportLink.tagName).toBe('A');
    expect(exportLink.getAttribute('href')).toBe('/export');
    expect(exportLink.hasAttribute('role')).toBe(false);
    expect(exportLink.getAttribute('aria-label')).toBe('Export');
  });

  it('runs the handler once per click, in both renderings', () => {
    const onSave = vi.fn();
    for (const save of firstActions(render(onSave))) save.click();
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it('does not run a disabled action and keeps it focusable', () => {
    const onSave = vi.fn();
    const target = mountActions([
      { label: 'Save', href: '/save', onclick: onSave, disabled: true }
    ]);
    for (const save of firstActions(target)) {
      expect(save.tagName).toBe('BUTTON');
      expect(save.getAttribute('aria-disabled')).toBe('true');
      expect(save.hasAttribute('disabled')).toBe(false);
      save.click();
    }
    expect(onSave).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("does not navigate for href '#' or ''", () => {
    for (const href of ['#', '']) {
      const onSave = vi.fn();
      const target = mountActions([{ label: 'Save', href, onclick: onSave }]);
      for (const save of firstActions(target)) save.click();
      expect(onSave).toHaveBeenCalledTimes(2);
      unmount(app!);
      app = null;
      document.body.innerHTML = '';
    }
    expect(assign).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('does not navigate when the handler prevents default', () => {
    const target = mountActions([
      { label: 'Save', href: '#save', onclick: (e: Event) => e.preventDefault() },
      { label: 'Go', href: '/go', onclick: (e: Event) => e.preventDefault() }
    ]);
    for (const el of target.querySelectorAll<HTMLElement>('button')) el.click();
    expect(assign).not.toHaveBeenCalled();
  });

  it('follows a real href after the handler when it did not prevent default', () => {
    const order: string[] = [];
    assign.mockImplementation(() => order.push('assign'));
    const target = mountActions([
      { label: 'Go', href: '/go', onclick: () => order.push('handler') }
    ]);
    firstActions(target)[0].click();
    expect(order).toEqual(['handler', 'assign']);
    expect(assign).toHaveBeenCalledWith('/go');
  });

  it('opens an external action in a new tab with noopener', () => {
    const target = mountActions([
      { label: 'Docs', href: 'https://example.com/d', external: true, onclick: vi.fn() }
    ]);
    firstActions(target)[0].click();
    expect(open).toHaveBeenCalledWith('https://example.com/d', '_blank', 'noopener,noreferrer');
    expect(assign).not.toHaveBeenCalled();
  });

  it('gives an external action without an onclick target and rel on the link', () => {
    const target = mountActions([{ label: 'Docs', href: 'https://example.com', external: true }]);
    const link = firstActions(target)[0];
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
