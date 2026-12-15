/**
 * Navbar actions: every action has an accessible name at every width (the
 * visible label is hidden on narrow screens), and an action that acts
 * (has an onclick) is a button for assistive tech and activates on Space.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import Navbar from '$lib/components/Navbar.svelte';

let app: ReturnType<typeof mount> | null = null;

afterEach(() => {
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
});

function render(onSave: () => void, dirty = false) {
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(Navbar, {
    target,
    props: {
      dirty,
      showSettings: false,
      showStatus: false,
      primaryActions: [
        { label: 'Save', href: '#', variant: 'primary' as const, onclick: onSave },
        { label: 'Export', href: '/export', variant: 'secondary' as const }
      ]
    }
  });
  flushSync();
  return target;
}

/** The two renderings of the first action: split mode and dropdown mode. */
function saveActions(target: HTMLElement): HTMLElement[] {
  return [
    target.querySelector('.flowdrop-navbar__split-actions a') as HTMLElement,
    target.querySelector('.flowdrop-navbar__primary-action') as HTMLElement
  ];
}

function key(el: HTMLElement, type: 'keydown' | 'keyup', k: string, repeat = false) {
  const event = new KeyboardEvent(type, { key: k, repeat, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
  return event;
}

describe('Navbar action semantics', () => {
  it('names the action with its label, in both renderings', () => {
    const target = render(vi.fn());
    for (const save of saveActions(target)) {
      expect(save.getAttribute('aria-label')).toBe('Save');
    }
    const split = target.querySelectorAll('.flowdrop-navbar__split-actions a');
    expect(split[1].getAttribute('aria-label')).toBe('Export');
  });

  it('starts the name with the label and adds the unsaved state while dirty', () => {
    const target = render(vi.fn(), true);
    for (const save of saveActions(target)) {
      expect(save.getAttribute('aria-label')).toBe('Save, Unsaved changes');
    }
    const split = target.querySelectorAll('.flowdrop-navbar__split-actions a');
    expect(split[1].getAttribute('aria-label')).toBe('Export');
  });

  it('gives an action with an onclick the button role', () => {
    const target = render(vi.fn());
    for (const save of saveActions(target)) {
      expect(save.getAttribute('role')).toBe('button');
    }
  });

  it('keeps the link role on an action without an onclick', () => {
    const target = render(vi.fn());
    const exportLink = target.querySelectorAll('.flowdrop-navbar__split-actions a')[1];
    expect(exportLink.hasAttribute('role')).toBe(false);
  });

  it('fires once on Space, on key release, and keeps the page from scrolling', () => {
    const onSave = vi.fn();
    const [save] = saveActions(render(onSave));
    expect(key(save, 'keydown', ' ').defaultPrevented).toBe(true);
    expect(onSave).not.toHaveBeenCalled();
    key(save, 'keyup', ' ');
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('does not repeat while Space is held', () => {
    const onSave = vi.fn();
    const [save] = saveActions(render(onSave));
    key(save, 'keydown', ' ');
    key(save, 'keydown', ' ', true);
    key(save, 'keyup', ' ', true);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('leaves Enter to the native link activation, so it fires once', () => {
    const onSave = vi.fn();
    const [save] = saveActions(render(onSave));
    key(save, 'keydown', 'Enter');
    key(save, 'keyup', 'Enter');
    expect(onSave).not.toHaveBeenCalled();
    save.click();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('Space dispatches one click, as Enter does, for an action with href and onclick', () => {
    const spy = vi.fn();
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(Navbar, {
      target,
      props: {
        showSettings: false,
        showStatus: false,
        primaryActions: [{ label: 'Go', href: '/x', variant: 'primary' as const, onclick: spy }]
      }
    });
    flushSync();
    const [go] = saveActions(target);
    const clicks = vi.fn((e: Event) => e.preventDefault());
    go.addEventListener('click', clicks);
    key(go, 'keydown', ' ');
    key(go, 'keyup', ' ');
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('does not act on Space for an action without an onclick', () => {
    const target = render(vi.fn());
    const exportLink = target.querySelectorAll<HTMLElement>('.flowdrop-navbar__split-actions a')[1];
    expect(key(exportLink, 'keydown', ' ').defaultPrevented).toBe(false);
  });
});
