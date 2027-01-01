/**
 * App and the test blocker: provided at init (so the first render already
 * knows), the store's `effective` is the one answer, withdrawn on destroy.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, unmount, flushSync, tick } from 'svelte';
import App from '$lib/components/App.svelte';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { createToolRuntime } from '$lib/webmcp/runtime.js';
import { executeConsoleCommand, parseConsoleLine, type ConsoleHost } from '$lib/commands/index.js';
import { DEFAULT_PORT_CONFIG } from '$lib/config/defaultPortConfig.js';
import type { Workflow } from '$lib/types/index.js';

vi.mock('@iconify/svelte', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iconify/svelte')>();
  actual.disableCache?.('all');
  actual._api?.setFetch?.(async () => new Response('{}', { status: 404 }));
  return actual;
});

window.matchMedia = ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {}
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const workflow = {
  id: 'wf-blocker',
  name: 'wf-blocker',
  nodes: [],
  edges: [],
  metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
} as unknown as Workflow;

let app: ReturnType<typeof mount> | null = null;
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    flushSync();
    await tick();
    await new Promise((r) => setTimeout(r, 5));
  }
}

function mountApp(fd: ReturnType<typeof createFlowDropInstance>, props: Record<string, unknown>) {
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(App, {
    target,
    // Not spread: a getter stays live, so a test can change a prop after mount.
    props: Object.defineProperties(
      {
        instance: fd,
        workflow,
        showNavbar: true,
        portConfig: DEFAULT_PORT_CONFIG,
        features: { showToasts: false, autoSaveDraft: false }
      },
      Object.getOwnPropertyDescriptors(props)
    ) as never
  });
}

describe('App test blocker lifecycle', () => {
  it('registers at init, follows the editor, and is withdrawn on destroy', async () => {
    const fd = createFlowDropInstance({ id: 'blocker-lifecycle' });
    // No App yet: Test is never in effect.
    expect(fd.editorMode.testBlocker).toContain('not available');
    mountApp(fd, {});
    // Registered while the component initialised: no effect had to run first.
    expect(fd.editorMode.testBlocker).not.toBeNull(); // the workflow is still loading (no id yet)
    for (let i = 0; i < 300 && fd.workflow.current?.id !== 'wf-blocker'; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    await settle();
    expect(fd.editorMode.testBlocker).toBeNull();

    fd.editorMode.set('test');
    expect(fd.editorMode.effective).toBe('test');

    unmount(app!);
    app = null;
    expect(fd.editorMode.testBlocker).toContain('not available');
    expect(fd.editorMode.effective).toBe('edit');
    // The request stays: the store keeps what was asked.
    expect(fd.editorMode.current).toBe('test');
    fd.destroy();
  });

  it('holds Test back on a read-only editor, and reads the reason from the store', async () => {
    const fd = createFlowDropInstance({ id: 'blocker-readonly' });
    mountApp(fd, { mode: 'readonly', editorMode: 'test' });
    for (let i = 0; i < 300 && fd.workflow.current?.id !== 'wf-blocker'; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    await settle();
    expect(fd.editorMode.current).toBe('test');
    expect(fd.editorMode.testBlocker).toContain('read-only');
    expect(fd.editorMode.effective).toBe('edit');
    fd.destroy();
  });

  async function loaded(fd: ReturnType<typeof createFlowDropInstance>): Promise<void> {
    for (let i = 0; i < 300 && fd.workflow.current?.id !== 'wf-blocker'; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    await settle();
  }

  for (const mode of ['readonly', 'locked'] as const) {
    it(`testWhenLocked offers Test on a ${mode} editor, which takes no edits`, async () => {
      const fd = createFlowDropInstance({ id: `frozen-${mode}` });
      mountApp(fd, { mode, testWhenLocked: true, editorMode: 'test' });
      await loaded(fd);
      expect(fd.editorMode.testBlocker).toBeNull();
      expect(fd.editorMode.effective).toBe('test');
      expect(fd.readOnly).toBe(true);
      expect(fd.workflow.locked).toBe(true);
      fd.workflow.updateName('changed');
      expect(fd.workflow.current?.name).toBe('wf-blocker');
      // Removing a lock does not end the hold.
      fd.lock.set({ reasons: [], actions: [] });
      fd.lock.clear();
      expect(fd.workflow.locked).toBe(true);

      unmount(app!);
      app = null;
      expect(fd.workflow.locked).toBe(false);
      fd.destroy();
    });
  }

  const cannotChange = 'You can test this workflow but not change it';

  for (const [name, props] of [
    ['mode locked', { mode: 'locked' }],
    ['mode readonly', { mode: 'readonly' }],
    ['a lock with no actions', { lock: { reasons: [], actions: [] } }]
  ] as const) {
    it(`testWhenLocked, ${name}: Test is the only mode and nothing unlocks`, async () => {
      const fd = createFlowDropInstance({ id: `only-test-${name.replaceAll(' ', '-')}` });
      mountApp(fd, { ...props, testWhenLocked: true });
      await loaded(fd);
      expect(fd.editorMode.editBlocker).toBe(cannotChange);
      expect(fd.editorMode.effective).toBe('test');

      const edit = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
        (b) => b.textContent?.trim() === 'Edit'
      );
      expect(edit?.getAttribute('aria-disabled')).toBe('true');
      expect(edit?.title).toBe(cannotChange);
      edit?.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }));

      const runtime = createToolRuntime({ instance: fd, approval: 'auto' });
      const tool = await runtime.runTool('set_editor_mode', { mode: 'edit' });
      expect(JSON.stringify(tool)).toContain('UNAVAILABLE');
      runtime.dispose();

      const parsed = parseConsoleLine('mode edit');
      if (!parsed.ok) throw new Error(parsed.error);
      const line = await executeConsoleCommand(parsed.command, fd, {} as ConsoleHost);
      expect(line.ok).toBe(false);
      expect(JSON.stringify(line)).toContain(cannotChange);

      await settle();
      expect(fd.editorMode.effective).toBe('test');
      expect(fd.editorMode.current).toBe('edit');
      expect(fd.workflow.locked).toBe(true);
      fd.destroy();
    });
  }

  it('testWhenLocked keeps Edit under a lock that offers an action', async () => {
    const fd = createFlowDropInstance({ id: 'lock-with-action' });
    mountApp(fd, {
      testWhenLocked: true,
      lock: { reasons: [], actions: [{ id: 'edit', label: 'Edit' }] }
    });
    await loaded(fd);
    expect(fd.editorMode.editBlocker).toBeNull();
    expect(fd.editorMode.effective).toBe('edit');
    fd.destroy();
  });

  it('a lock with no actions changes no mode without testWhenLocked', async () => {
    const fd = createFlowDropInstance({ id: 'lock-off' });
    mountApp(fd, { lock: { reasons: [], actions: [] } });
    await loaded(fd);
    expect(fd.editorMode.editBlocker).toBeNull();
    expect(fd.editorMode.effective).toBe('edit');
    fd.destroy();
  });

  it('testWhenLocked changes nothing on an editable editor', async () => {
    const fd = createFlowDropInstance({ id: 'frozen-edit' });
    mountApp(fd, { testWhenLocked: true });
    await loaded(fd);
    expect(fd.workflow.locked).toBe(false);
    fd.destroy();
  });

  it('testWhenLocked lets a half-typed field land when mode turns locked', async () => {
    const fd = createFlowDropInstance({ id: 'frozen-typing' });
    const props = $state({ mode: 'edit' });
    mountApp(fd, {
      testWhenLocked: true,
      get mode() {
        return props.mode;
      }
    });
    await loaded(fd);
    const fence = document.createElement('div');
    fence.className = 'flowdrop-lock-fence';
    const input = document.createElement('input');
    input.addEventListener('blur', () => fd.workflow.updateName(input.value));
    fence.appendChild(input);
    document.body.appendChild(fence);
    input.focus();
    input.value = 'Typed';

    props.mode = 'locked';
    await settle();
    expect(fd.workflow.locked).toBe(true);
    expect(fd.workflow.current?.name).toBe('Typed');
    fd.destroy();
  });

  it('testWhenLocked reports the mode on screen as a lock comes and goes', async () => {
    const fd = createFlowDropInstance({ id: 'report-lock' });
    const onEditorModeChange = vi.fn();
    mountApp(fd, { testWhenLocked: true, onEditorModeChange });
    await loaded(fd);

    fd.lock.set({ reasons: [], actions: [] });
    await settle();
    expect(onEditorModeChange.mock.calls).toEqual([['test']]);
    // Nothing on screen moves under these, so they are not reported.
    fd.editorMode.set('test');
    fd.editorMode.set('edit');
    fd.editorMode.toggle();
    expect(fd.editorMode.current).toBe('edit');
    expect(onEditorModeChange).toHaveBeenCalledTimes(1);

    fd.lock.clear();
    await settle();
    expect(onEditorModeChange.mock.calls).toEqual([['test'], ['edit']]);
    fd.destroy();
  });

  it('reports nothing when Test was already requested as the lock comes and goes', async () => {
    const fd = createFlowDropInstance({ id: 'report-in-test' });
    const onEditorModeChange = vi.fn();
    mountApp(fd, { testWhenLocked: true, editorMode: 'test', onEditorModeChange });
    await loaded(fd);
    fd.lock.set({ reasons: [], actions: [] });
    await settle();
    fd.lock.clear();
    await settle();
    expect(onEditorModeChange).not.toHaveBeenCalled();
    fd.destroy();
  });

  it('testWhenLocked reports nothing for an editor that starts test-only', async () => {
    const fd = createFlowDropInstance({ id: 'report-initial' });
    const onEditorModeChange = vi.fn();
    mountApp(fd, { mode: 'locked', testWhenLocked: true, onEditorModeChange });
    await loaded(fd);
    expect(fd.editorMode.effective).toBe('test');
    fd.editorMode.set('test');
    fd.editorMode.set('edit');
    await settle();
    expect(onEditorModeChange).not.toHaveBeenCalled();
    fd.destroy();
  });

  it('testWhenLocked follows a later mode prop', async () => {
    const fd = createFlowDropInstance({ id: 'report-mode' });
    const onEditorModeChange = vi.fn();
    const props = $state({ mode: 'edit' });
    mountApp(fd, {
      testWhenLocked: true,
      onEditorModeChange,
      get mode() {
        return props.mode;
      }
    });
    await loaded(fd);
    props.mode = 'readonly';
    await settle();
    props.mode = 'edit';
    await settle();
    expect(onEditorModeChange.mock.calls).toEqual([['test'], ['edit']]);
    fd.destroy();
  });

  const noActions = { reasons: [], actions: [] };

  it('reports once when a lock and a request arrive in the same tick', async () => {
    const fd = createFlowDropInstance({ id: 'report-same-tick' });
    const onEditorModeChange = vi.fn();
    mountApp(fd, { testWhenLocked: true, onEditorModeChange });
    await loaded(fd);
    fd.lock.set(noActions);
    fd.editorMode.set('test');
    await settle();
    expect(onEditorModeChange.mock.calls).toEqual([['test']]);
    fd.lock.clear();
    fd.editorMode.set('edit');
    await settle();
    expect(onEditorModeChange.mock.calls).toEqual([['test'], ['edit']]);
    fd.destroy();
  });

  for (const [name, props] of [
    ['a workflow without an id', { workflow: { ...workflow, id: '' } }],
    ['Test mode off', { features: { showToasts: false, autoSaveDraft: false, testMode: false } }]
  ] as const) {
    it(`reports nothing for a lock with ${name}: Edit stays on screen`, async () => {
      const fd = createFlowDropInstance({ id: `report-no-test-${name.replaceAll(' ', '-')}` });
      const onEditorModeChange = vi.fn();
      mountApp(fd, { ...props, testWhenLocked: true, onEditorModeChange });
      for (let i = 0; i < 300 && !fd.workflow.current; i++) {
        await new Promise((r) => setTimeout(r, 10));
      }
      await settle();
      fd.lock.set(noActions);
      await settle();
      expect(fd.editorMode.effective).toBe('edit');
      fd.lock.clear();
      await settle();
      expect(onEditorModeChange).not.toHaveBeenCalled();
      fd.destroy();
    });
  }

  it('returns a host that feeds the mode back into the prop to Edit', async () => {
    const fd = createFlowDropInstance({ id: 'report-controlled' });
    const props = $state({ editorMode: 'edit' });
    const onEditorModeChange = vi.fn((mode: string) => {
      props.editorMode = mode;
    });
    mountApp(fd, {
      testWhenLocked: true,
      onEditorModeChange,
      get editorMode() {
        return props.editorMode;
      }
    });
    await loaded(fd);
    fd.lock.set(noActions);
    await settle();
    expect(props.editorMode).toBe('test');
    fd.lock.clear();
    await settle();
    expect(onEditorModeChange.mock.calls).toEqual([['test'], ['edit']]);
    expect(props.editorMode).toBe('edit');
    expect(fd.editorMode.effective).toBe('edit');
    fd.destroy();
  });

  it('notes a late workflow load on a test-only mount without reporting it', async () => {
    const fd = createFlowDropInstance({ id: 'report-late-load' });
    const onEditorModeChange = vi.fn();
    mountApp(fd, { testWhenLocked: true, lock: noActions, onEditorModeChange });
    expect(fd.workflow.current).toBeNull();
    await loaded(fd);
    expect(fd.editorMode.effective).toBe('test');
    expect(onEditorModeChange).not.toHaveBeenCalled();
    // The host still hears of leaving a Test it was never told of.
    fd.lock.clear();
    await settle();
    expect(onEditorModeChange.mock.calls).toEqual([['edit']]);
    fd.destroy();
  });

  it('still reports a held-back Test without testWhenLocked', async () => {
    const fd = createFlowDropInstance({ id: 'report-held-back' });
    const onEditorModeChange = vi.fn();
    mountApp(fd, { mode: 'readonly', onEditorModeChange });
    await loaded(fd);
    fd.editorMode.set('test');
    expect(fd.editorMode.effective).toBe('edit');
    expect(onEditorModeChange.mock.calls).toEqual([['test']]);
    fd.destroy();
  });

  it('a second editor mounting locked leaves a focused field alone', async () => {
    const fence = document.createElement('div');
    fence.className = 'flowdrop-lock-fence';
    const input = document.createElement('input');
    fence.appendChild(input);
    document.body.appendChild(fence);
    input.focus();

    const fd = createFlowDropInstance({ id: 'second-locked' });
    mountApp(fd, { mode: 'locked', testWhenLocked: true });
    await loaded(fd);
    expect(fd.workflow.locked).toBe(true);
    expect(document.activeElement).toBe(input);
    fd.destroy();
  });

  it('without testWhenLocked a locked mode takes no hold on the store', async () => {
    const fd = createFlowDropInstance({ id: 'frozen-off' });
    mountApp(fd, { mode: 'locked' });
    await loaded(fd);
    expect(fd.workflow.locked).toBe(false);
    expect(fd.editorMode.testBlocker).toContain('read-only');
    fd.destroy();
  });
});
