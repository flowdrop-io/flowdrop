/**
 * `mode="readonly"` / `"locked"`: a person cannot change the workflow in a form
 * or with Save, while host code (`runCommand`, `app.save()`) still can, and the
 * store stays unlocked. An App embedded on the same instance does not affect
 * the editor around it.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, unmount, flushSync, tick } from 'svelte';
import App from '$lib/components/App.svelte';
import { mountFlowDropApp } from '$lib/svelte-app.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { dispatchUIAction } from '$lib/commands/uiActionTarget.js';
import { DEFAULT_PORT_CONFIG } from '$lib/config/defaultPortConfig.js';
import { defaultMessages } from '$lib/messages/index.js';
import type { Workflow } from '$lib/types/index.js';

const showInfo = vi.hoisted(() => vi.fn());
vi.mock('$lib/services/toastService.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('$lib/services/toastService.js')>();
  return {
    ...actual,
    showInfo: (...args: Parameters<typeof actual.showInfo>) => {
      showInfo(...args);
      return actual.showInfo(...args);
    }
  };
});

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

const metadata = {
  node_type_id: 'text_input',
  name: 'Text Input',
  description: '',
  category: 'inputs',
  version: '1.0.0',
  inputs: [],
  outputs: [{ id: 'value', name: 'Value', type: 'output', dataType: 'string' }],
  configSchema: { type: 'object', properties: { prompt: { type: 'string', title: 'Prompt' } } }
};

const makeWorkflow = (): Workflow =>
  ({
    id: 'wf-mode',
    name: 'Mode',
    nodes: [
      {
        id: 'a.1',
        type: 'default',
        position: { x: 0, y: 0 },
        data: { label: 'A', config: { prompt: 'hello' }, metadata }
      }
    ],
    edges: [],
    interface: { inputs: [{ id: 'msg', dataType: 'string', bindings: [] }] },
    playground: {
      chat: {
        message: null,
        history: null,
        session_id: null,
        message_id: null,
        replies: [],
        sub_workflow_replies: false
      }
    },
    metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
  }) as unknown as Workflow;

let apps: Array<ReturnType<typeof mount>> = [];
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.matchMedia = ((query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {}
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
  showInfo.mockClear();
  // Requests fail at once, so the workflow prop loads quickly.
  fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  for (const app of apps) unmount(app);
  apps = [];
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    flushSync();
    await tick();
    await new Promise((r) => setTimeout(r, 5));
  }
}

type Instance = ReturnType<typeof createFlowDropInstance>;

async function mountApp(fd: Instance, props: object = {}): Promise<HTMLElement> {
  const target = document.createElement('div');
  document.body.appendChild(target);
  apps.push(
    mount(App, {
      target,
      // Not spread: a getter stays live, so a test can change a prop after mount.
      props: Object.defineProperties(
        {
          instance: fd,
          workflow: makeWorkflow(),
          showNavbar: true,
          portConfig: DEFAULT_PORT_CONFIG,
          features: { showToasts: true, autoSaveDraft: false }
        },
        Object.getOwnPropertyDescriptors(props)
      ) as never
    })
  );
  for (let i = 0; i < 300 && fd.workflow.current?.id !== 'wf-mode'; i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  expect(fd.workflow.current?.id).toBe('wf-mode');
  await settle();
  return target;
}

type Surface = 'config' | 'settings' | 'interface' | 'playground';

/** Open one of the four forms and return its lock fence. */
async function openForm(fd: Instance, target: HTMLElement, surface: Surface): Promise<HTMLElement> {
  if (surface === 'config') {
    dispatchUIAction(fd, { type: 'open_config', nodeId: 'a.1' });
  } else {
    if (!target.querySelector('[data-kind="workflow"]')) {
      target.querySelector<HTMLElement>('[data-testid="navbar-workflow-button"]')!.click();
      await settle();
    }
    if (surface !== 'settings') {
      const name = surface === 'interface' ? 'Interface' : 'Playground';
      const tab = Array.from(target.querySelectorAll<HTMLElement>('[role="tab"]')).find((el) =>
        el.textContent?.trim().startsWith(name)
      );
      tab!.click();
    }
  }
  await settle();
  const fences = Array.from(target.querySelectorAll<HTMLElement>('.flowdrop-lock-fence')).filter(
    // Inactive tabs stay in the DOM, with `display: none`.
    (fence) => !isHidden(fence) && fence.querySelector('input, textarea, select')
  );
  expect(fences).toHaveLength(1);
  return fences[0];
}

function isHidden(el: HTMLElement): boolean {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (node.hidden || node.style.display === 'none') return true;
  }
  return false;
}

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const controls = (fence: HTMLElement) =>
  Array.from(fence.querySelectorAll<Control>('input, textarea, select'));

const takesNoInput = (el: Control) => el.disabled || ('readOnly' in el && el.readOnly);

/** The text field holding `value`. */
function field(fence: HTMLElement, value: string): HTMLInputElement {
  const found = controls(fence).find((el) => el.value === value);
  expect(found).toBeDefined();
  return found as HTMLInputElement;
}

function type(el: HTMLInputElement, value: string): void {
  el.focus();
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

function pressSave(): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 's',
    metaKey: true,
    ctrlKey: true,
    bubbles: true,
    cancelable: true
  });
  window.dispatchEvent(event);
  return event;
}

const writes = () =>
  fetchMock.mock.calls.filter(([, init]) => ['POST', 'PUT', 'PATCH'].includes(init?.method));

const buttonsLabelled = (target: HTMLElement, label: string) =>
  Array.from(target.querySelectorAll<HTMLElement>('button')).filter(
    (el) => el.textContent?.trim() === label
  );

/**
 * A browser fires `change` when a field with typed text is blurred; happy-dom
 * does not, so it is stood in for there.
 */
function changesOnBlur(el: HTMLInputElement): void {
  if (!('happyDOM' in window)) return;
  el.addEventListener('blur', () => el.dispatchEvent(new Event('change', { bubbles: true })), {
    once: true
  });
}

const prompt = (fd: Instance) => fd.workflow.current?.nodes[0].data.config.prompt;

let seq = 0;
const newInstance = () => createFlowDropInstance({ id: `mode-read-only-${++seq}` });

describe.each(['readonly', 'locked'] as const)('App mode="%s"', (mode) => {
  it.each(['config', 'settings', 'interface', 'playground'] as const)(
    'the %s form is read-only',
    async (surface) => {
      const fd = newInstance();
      const target = await mountApp(fd, { mode });
      const fence = await openForm(fd, target, surface);

      expect(fence.hasAttribute('data-locked')).toBe(true);
      expect(controls(fence).filter((el) => !takesNoInput(el))).toEqual([]);
      // The forms refuse it; the store stays open for host code.
      expect(fd.workflow.locked).toBe(false);
      fd.destroy();
    }
  );

  it('an event from a form field changes nothing', async () => {
    const fd = newInstance();
    const target = await mountApp(fd, { mode });
    const config = field(await openForm(fd, target, 'config'), 'hello');
    type(config, 'changed');
    config.blur();
    await settle();
    const name = field(await openForm(fd, target, 'settings'), 'Mode');
    type(name, 'changed');
    name.blur();
    await settle();

    expect(prompt(fd)).toBe('hello');
    expect(fd.workflow.current?.name).toBe('Mode');
    fd.destroy();
  });

  it('the Save button is disabled and the shortcut says why', async () => {
    const fd = newInstance();
    const target = await mountApp(fd, { mode });
    const button = target.querySelector<HTMLElement>('.flowdrop-navbar__primary-action')!;
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fetchMock.mockClear();

    button.click();
    const event = pressSave();
    await settle();

    expect(event.defaultPrevented).toBe(true);
    expect(showInfo).toHaveBeenCalledWith(defaultMessages.lock.saveForbidden, expect.anything());
    expect(writes()).toEqual([]);
    fd.destroy();
  });

  it.each([
    ['not first', false],
    ['first', true]
  ])("a navbarActions Save with role 'save' (%s) is not run", async (_, first) => {
    const onSave = vi.fn();
    const onOther = vi.fn();
    const save = { label: 'Store', href: '#', role: 'save' as const, onclick: onSave };
    const other = { label: 'Other', href: '#', onclick: onOther };
    const fd = newInstance();
    const target = await mountApp(fd, {
      mode,
      navbarActions: first ? [save, other] : [other, save]
    });

    const buttons = buttonsLabelled(target, 'Store');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) button.click();
    const event = pressSave();
    await settle();

    expect(event.defaultPrevented).toBe(true);
    expect(onSave).not.toHaveBeenCalled();
    expect(showInfo).toHaveBeenCalledTimes(buttons.length + 1);
    expect(showInfo).toHaveBeenLastCalledWith(
      defaultMessages.lock.saveForbidden,
      expect.anything()
    );
    // Any other action still runs.
    buttonsLabelled(target, 'Other')[0].click();
    expect(onOther).toHaveBeenCalledTimes(1);
    fd.destroy();
  });

  it('a first navbarActions entry without a role runs, by click and by shortcut', async () => {
    const onEdit = vi.fn();
    const fd = newInstance();
    const target = await mountApp(fd, {
      mode,
      navbarActions: [{ label: 'Edit', href: '#', onclick: onEdit }]
    });

    buttonsLabelled(target, 'Edit')[0].click();
    expect(onEdit).toHaveBeenCalledTimes(1);
    pressSave();
    await settle();
    expect(onEdit).toHaveBeenCalledTimes(2);
    expect(showInfo).not.toHaveBeenCalled();
    fd.destroy();
  });
});

describe('App: a read-only mode with a locked store', () => {
  /** A marked host Save, pressed by click and by shortcut. */
  async function pressMarkedSave(
    props: object,
    arrange: (fd: Instance) => void = () => {}
  ): Promise<ReturnType<typeof vi.fn>> {
    const onSave = vi.fn();
    const fd = newInstance();
    const target = await mountApp(fd, {
      ...props,
      navbarActions: [{ label: 'Store', href: '#', role: 'save', onclick: onSave }]
    });
    arrange(fd);
    await settle();
    expect(fd.workflow.locked).toBe(true);

    buttonsLabelled(target, 'Store')[0].click();
    expect(pressSave().defaultPrevented).toBe(true);
    await settle();
    fd.destroy();
    return onSave;
  }

  const lock = (fd: Instance) => fd.lock.set({ reasons: [], actions: [] });

  it.each([
    ['locked with testWhenLocked', { mode: 'locked', testWhenLocked: true }, undefined],
    ['readonly and a lock that arrives later', { mode: 'readonly' }, lock]
  ] as const)('%s: a marked host Save is not run', async (_, props, arrange) => {
    const onSave = await pressMarkedSave(props, arrange);
    expect(onSave).not.toHaveBeenCalled();
    expect(showInfo).toHaveBeenLastCalledWith(
      defaultMessages.lock.saveForbidden,
      expect.anything()
    );
  });

  it('testWhenLocked: the shortcut of the default Save says saving is not permitted', async () => {
    const fd = newInstance();
    await mountApp(fd, { mode: 'locked', testWhenLocked: true });
    fetchMock.mockClear();
    pressSave();
    await settle();
    expect(showInfo).toHaveBeenCalledTimes(1);
    expect(showInfo).toHaveBeenCalledWith(defaultMessages.lock.saveForbidden, expect.anything());
    expect(writes()).toEqual([]);
    fd.destroy();
  });

  it('mode edit under a lock still runs a marked host Save', async () => {
    const onSave = await pressMarkedSave({}, lock);
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});

describe('App mode="edit"', () => {
  it('forms take input and Save saves', async () => {
    const onSave = vi.fn();
    const fd = newInstance();
    const target = await mountApp(fd);
    const config = field(await openForm(fd, target, 'config'), 'hello');
    expect(takesNoInput(config)).toBe(false);
    type(config, 'changed');
    await settle();
    expect(prompt(fd)).toBe('changed');

    fetchMock.mockClear();
    pressSave();
    await settle();
    expect(writes().length).toBeGreaterThan(0);

    unmount(apps.pop()!);
    const again = await mountApp(fd, {
      navbarActions: [{ label: 'Store', href: '#', role: 'save', onclick: onSave }]
    });
    again.querySelector<HTMLElement>('.flowdrop-navbar__primary-action')!.click();
    expect(onSave).toHaveBeenCalledTimes(1);
    fd.destroy();
  });

  it('follows the mode prop to read-only and back', async () => {
    const props = $state({ mode: 'edit' });
    const fd = newInstance();
    const target = await mountApp(fd, {
      get mode() {
        return props.mode;
      }
    });
    const fence = await openForm(fd, target, 'config');
    expect(fence.hasAttribute('data-locked')).toBe(false);

    props.mode = 'readonly';
    await settle();
    expect(fence.hasAttribute('data-locked')).toBe(true);
    expect(takesNoInput(field(fence, 'hello'))).toBe(true);

    props.mode = 'edit';
    await settle();
    expect(fence.hasAttribute('data-locked')).toBe(false);
    const config = field(fence, 'hello');
    expect(takesNoInput(config)).toBe(false);
    type(config, 'again');
    await settle();
    expect(prompt(fd)).toBe('again');
    fd.destroy();
  });

  it('saves a half-typed field when mode turns read-only', async () => {
    const props = $state({ mode: 'edit' });
    const fd = newInstance();
    const target = await mountApp(fd, {
      get mode() {
        return props.mode;
      }
    });
    const name = field(await openForm(fd, target, 'settings'), 'Mode');
    type(name, 'Typed');
    // Not committed yet: this form commits when the field is left.
    expect(fd.workflow.current?.name).toBe('Mode');

    props.mode = 'readonly';
    await settle();
    expect(fd.workflow.current?.name).toBe('Typed');
    expect(fd.workflow.locked).toBe(false);
    fd.destroy();
  });
});

describe('App: a half-typed field that commits on change', () => {
  async function flipWhileTyping(
    surface: 'interface' | 'playground',
    find: (fence: HTMLElement) => HTMLInputElement,
    value: string,
    stored: (fd: Instance) => unknown
  ): Promise<void> {
    const props = $state({ mode: 'edit' });
    const fd = newInstance();
    const workflow = makeWorkflow();
    workflow.playground!.chat!.history = { input: 'msg', limit: 10 };
    const target = await mountApp(fd, {
      workflow,
      get mode() {
        return props.mode;
      }
    });
    const fence = await openForm(fd, target, surface);
    const input = find(fence);
    await settle();
    changesOnBlur(input);
    type(input, value);
    expect(String(stored(fd))).not.toBe(value);

    props.mode = 'readonly';
    await settle();
    expect(String(stored(fd))).toBe(value);
    fd.destroy();
  }

  it('lands in the interface form', async () => {
    await flipWhileTyping(
      'interface',
      (fence) =>
        fence.querySelector<HTMLInputElement>(
          `input[placeholder="${defaultMessages.workflowInterface.namePlaceholder}"]`
        )!,
      'Typed',
      (fd) => fd.workflow.current?.interface?.inputs?.[0].name
    );
  });

  it('lands in the Playground settings', async () => {
    await flipWhileTyping(
      'playground',
      (fence) => fence.querySelector<HTMLInputElement>('input[type="number"]')!,
      '5',
      (fd) => fd.workflow.current?.playground?.chat?.history?.limit
    );
  });
});

describe('host code on a read-only mount', () => {
  it('runCommand and app.save() work', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const app = await mountFlowDropApp(el, {
      instanceId: 'mode-read-only-host',
      workflow: makeWorkflow(),
      portConfig: DEFAULT_PORT_CONFIG,
      categories: [],
      mode: 'readonly',
      features: { showToasts: false, autoSaveDraft: false }
    });
    const result = await app.runCommand('rename a.1 Shown');
    expect(result.ok).toBe(true);
    expect(app.getWorkflow()?.nodes[0].data.label).toBe('Shown');

    fetchMock.mockReset();
    fetchMock.mockImplementation(async () =>
      Response.json({ success: true, data: app.getWorkflow() })
    );
    await app.save();
    expect(writes().length).toBeGreaterThan(0);
    app.destroy();
  });
});

describe('an embedded App mode="locked" on the same instance', () => {
  it('leaves the editor around it editable', async () => {
    const fd = newInstance();
    const outer = await mountApp(fd);
    const configFence = await openForm(fd, outer, 'config');

    await mountApp(fd, { mode: 'locked', showNavbar: false, disableSidebar: true });
    // The instance-wide answer is the embedded one's, so the forms must not use it.
    expect(fd.readOnly).toBe(true);

    expect(configFence.hasAttribute('data-locked')).toBe(false);
    const config = field(configFence, 'hello');
    expect(takesNoInput(config)).toBe(false);
    type(config, 'outer');
    await settle();
    expect(prompt(fd)).toBe('outer');

    const save = outer.querySelector<HTMLElement>('.flowdrop-navbar__primary-action')!;
    expect(save.getAttribute('aria-disabled')).toBeNull();
    fetchMock.mockClear();
    save.click();
    await settle();
    expect(writes().length).toBeGreaterThan(0);
    fd.destroy();
  });
});
