/**
 * Navbar dirty marker: the first task action (Save) shows a dot and an
 * "Unsaved changes" accessible name while the workflow has unsaved changes.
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

function render(dirty: boolean | undefined, label = 'Save') {
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(Navbar, {
    target,
    props: {
      dirty,
      showSettings: false,
      showStatus: false,
      primaryActions: [
        { label, href: '#', variant: 'primary' as const },
        { label: 'Export', href: '#', variant: 'secondary' as const }
      ]
    }
  });
  flushSync();
  return target;
}

describe('Navbar dirty marker', () => {
  it('shows no dot and no data-dirty when clean', () => {
    const target = render(false);
    expect(target.querySelector('.flowdrop-navbar__dirty-dot')).toBeNull();
    expect(target.querySelector('[data-dirty]')).toBeNull();
  });

  it('shows no dot when the prop is omitted', () => {
    const target = render(undefined);
    expect(target.querySelector('.flowdrop-navbar__dirty-dot')).toBeNull();
  });

  it('marks the main button with a dot and an accessible name when dirty', () => {
    const target = render(true);
    const main = target.querySelector('.flowdrop-navbar__primary-action') as HTMLElement;
    expect(main.getAttribute('data-dirty')).toBe('true');
    expect(main.querySelector('.flowdrop-navbar__dirty-dot')?.getAttribute('aria-hidden')).toBe(
      'true'
    );
    expect(main.textContent).toContain('Unsaved changes');
    expect(main.getAttribute('title')).toContain('Unsaved changes');
  });

  it('marks only the first split-mode action', () => {
    const target = render(true);
    const split = target.querySelectorAll('.flowdrop-navbar__split-actions a');
    expect(split[0].getAttribute('data-dirty')).toBe('true');
    expect(split[1].getAttribute('data-dirty')).toBeNull();
  });

  it('works with a host-supplied first action', () => {
    const target = render(true, 'Publish');
    const main = target.querySelector('.flowdrop-navbar__primary-action') as HTMLElement;
    expect(main.textContent).toContain('Publish');
    expect(main.textContent).toContain('Unsaved changes');
    expect(main.getAttribute('data-dirty')).toBe('true');
  });
});

describe('Navbar Save shortcut', () => {
  function press(): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key: 's',
      ctrlKey: true,
      bubbles: true,
      cancelable: true
    });
    window.dispatchEvent(event);
    return event;
  }

  function renderWithSave(disabled: boolean, onclick: () => void, onRefused: () => void) {
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(Navbar, {
      target,
      props: {
        saveShortcut: true,
        onDisabledSave: onRefused,
        showSettings: false,
        showStatus: false,
        primaryActions: [
          { label: 'Save', href: '#', variant: 'primary' as const, disabled, onclick }
        ]
      }
    });
    flushSync();
  }

  it('runs Save when it is enabled', () => {
    const onclick = vi.fn();
    const onRefused = vi.fn();
    renderWithSave(false, onclick, onRefused);
    expect(press().defaultPrevented).toBe(true);
    expect(onclick).toHaveBeenCalledTimes(1);
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('still takes the key when Save is disabled, saves nothing and reports the refusal', () => {
    const onclick = vi.fn();
    const onRefused = vi.fn();
    renderWithSave(true, onclick, onRefused);
    expect(press().defaultPrevented).toBe(true);
    expect(onclick).not.toHaveBeenCalled();
    expect(onRefused).toHaveBeenCalledTimes(1);
  });
});

describe('Navbar action names', () => {
  it('names every action even when the narrow layout hides its label', () => {
    const clean = render(false);
    const actions = [
      ...clean.querySelectorAll('.flowdrop-navbar__primary-action, .flowdrop-navbar__action')
    ];
    expect(actions.map((a) => a.getAttribute('aria-label'))).toEqual(['Save', 'Export', 'Save']);
    if (app) unmount(app);
    app = null;
    const dirty = render(true);
    expect(
      dirty.querySelector('.flowdrop-navbar__primary-action')?.getAttribute('aria-label')
    ).toBe('Save, Unsaved changes');
  });
});

describe('Navbar action role', () => {
  function renderSave(): { save: HTMLElement; clicks: () => number } {
    let clicks = 0;
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(Navbar, {
      target,
      props: {
        showSettings: false,
        showStatus: false,
        primaryActions: [
          {
            label: 'Save',
            href: '#',
            variant: 'primary' as const,
            onclick: (e: Event) => {
              e.preventDefault();
              clicks++;
            }
          },
          { label: 'Back', href: '/workflows', variant: 'secondary' as const }
        ]
      }
    });
    flushSync();
    const save = target.querySelector('.flowdrop-navbar__primary-action') as HTMLElement;
    return { save, clicks: () => clicks };
  }

  it('presents an action that acts as a button; a plain link stays a link', () => {
    const { save } = renderSave();
    expect(save.getAttribute('role')).toBe('button');
    const back = [...document.querySelectorAll('.flowdrop-navbar__action')].find(
      (a) => a.textContent?.trim() === 'Back'
    );
    expect(back?.getAttribute('role')).toBeNull();
  });

  it('activates an acting action once on Space, as a button does', () => {
    const { save, clicks } = renderSave();
    const space = (type: string, repeat = false) =>
      new KeyboardEvent(type, { key: ' ', repeat, bubbles: true, cancelable: true });
    const down = space('keydown');
    save.dispatchEvent(down);
    save.dispatchEvent(space('keydown', true));
    expect(down.defaultPrevented).toBe(true);
    expect(clicks()).toBe(0);
    save.dispatchEvent(space('keyup'));
    expect(clicks()).toBe(1);
  });
});
