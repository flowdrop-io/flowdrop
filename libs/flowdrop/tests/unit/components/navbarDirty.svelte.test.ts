/**
 * Navbar Save: the action with `role: 'save'`, else the first task action, shows a
 * dot and an "Unsaved changes" accessible name while the workflow has unsaved
 * changes, is the main button, and is what Ctrl/Cmd+S runs.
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
    expect(main.getAttribute('aria-label')).toContain('Unsaved changes');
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
    expect(main.getAttribute('aria-label')).toContain('Unsaved changes');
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

describe('Navbar with a Save that is not the first action', () => {
  function renderOrdered(withRole: boolean) {
    const ran: string[] = [];
    const target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(Navbar, {
      target,
      props: {
        dirty: true,
        saveShortcut: true,
        showSettings: false,
        showStatus: false,
        primaryActions: ['Describe', 'Run', 'Save'].map((label) => ({
          label,
          href: '#',
          ...(withRole && label === 'Save' ? { role: 'save' as const } : {}),
          onclick: (event: Event) => {
            event.preventDefault();
            ran.push(label);
          }
        }))
      }
    });
    flushSync();
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })
    );
    const split = [...target.querySelectorAll('.flowdrop-navbar__split-actions > *')];
    return {
      ran,
      order: split.map((el) => el.textContent?.trim()),
      marked: [...target.querySelectorAll('[data-dirty]')].map((el) => el.textContent?.trim()),
      main: target.querySelector('.flowdrop-navbar__primary-action')?.textContent?.trim(),
      target
    };
  }

  it('gives the shortcut, the mark and the main button to the action that says it is Save', () => {
    const { ran, order, marked, main } = renderOrdered(true);
    expect(ran).toEqual(['Save']);
    expect(marked).toEqual(['Save', 'Save']);
    expect(main).toBe('Save');
    expect(order).toEqual(['Describe', 'Run', 'Save']);
  });

  it('lists every action once in the narrow menu, Save first', () => {
    const { target } = renderOrdered(true);
    target.querySelector<HTMLElement>('.flowdrop-navbar__dropdown-trigger')!.click();
    flushSync();
    const items = [
      ...target.querySelectorAll('[role="menuitem"] .flowdrop-navbar__dropdown-label')
    ];
    expect(items.map((el) => el.textContent?.trim())).toEqual(['Save', 'Describe', 'Run']);
  });

  it('takes the first action when none says so', () => {
    const { ran, marked, main } = renderOrdered(false);
    expect(ran).toEqual(['Describe']);
    expect(marked).toEqual(['Describe', 'Describe']);
    expect(main).toBe('Describe');
  });
});
