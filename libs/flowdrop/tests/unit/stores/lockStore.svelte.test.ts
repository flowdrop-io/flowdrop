import { describe, it, expect, vi } from 'vitest';
import { EditorLockStore } from '$lib/stores/lockStore.svelte.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import type { Workflow } from '$lib/types/index.js';

const lock = {
  reasons: [{ kind: 'in_use', message: 'Two forms use it.', url: '/usage' }],
  actions: [{ id: 'edit', label: 'Edit', primary: true }]
};

function workflow(): Workflow {
  return {
    id: 'wf',
    name: 'Flow',
    nodes: [],
    edges: [],
    metadata: { version: '1.0.0' }
  } as unknown as Workflow;
}

describe('EditorLockStore', () => {
  it('starts unlocked', () => {
    const store = new EditorLockStore();
    expect(store.current).toBeNull();
    expect(store.isLocked).toBe(false);
  });

  it('locks, replaces and unlocks; tells a listener only about real changes', () => {
    const store = new EditorLockStore();
    const seen: boolean[] = [];
    store.onChange((locked) => seen.push(locked));
    store.set(lock);
    store.set({ ...lock, reasons: [] });
    store.set(null);
    store.clear();
    expect(seen).toEqual([true, false]);
  });

  it('drops reasons and actions that are not usable', () => {
    const store = new EditorLockStore();
    store.set({
      reasons: [
        { kind: 'x', message: '' },
        { kind: 'y', message: 'Kept' }
      ],
      actions: [
        { id: '', label: 'No id' },
        { id: 'ok', label: 'Ok' }
      ]
    });
    expect(store.current?.reasons.map((r) => r.message)).toEqual(['Kept']);
    expect(store.current?.actions.map((a) => a.id)).toEqual(['ok']);
    store.set('nonsense' as never);
    expect(store.isLocked).toBe(false);
  });

  it('reports an action to the host, and only one the lock offers', () => {
    const store = new EditorLockStore();
    const onAction = vi.fn();
    store.onAction(onAction);
    store.fire('edit');
    expect(onAction).not.toHaveBeenCalled();
    store.set(lock);
    store.fire('edit');
    store.fire('other');
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith('edit');
  });
});

describe('a locked instance', () => {
  it('refuses every edit until it is unlocked', () => {
    const fd = createFlowDropInstance({ id: 'lock-test' });
    fd.workflow.initialize(workflow());
    const node = { id: 'n1', type: 'default', position: { x: 0, y: 0 }, data: {} } as never;

    fd.lock.set(lock);
    expect(fd.workflow.locked).toBe(true);
    fd.workflow.addNode(node);
    fd.workflow.updateName('Changed');
    fd.workflow.batchUpdate({ name: 'Changed again' });
    expect(fd.workflow.nodes).toHaveLength(0);
    expect(fd.workflow.name).toBe('Flow');
    expect(fd.workflow.isDirty).toBe(false);

    fd.lock.set(null);
    fd.workflow.addNode(node);
    expect(fd.workflow.nodes).toHaveLength(1);
    expect(fd.workflow.isDirty).toBe(true);
  });

  it('still loads a workflow while locked', () => {
    const fd = createFlowDropInstance({ id: 'lock-load' });
    fd.lock.set(lock);
    fd.workflow.initialize(workflow());
    expect(fd.workflow.id).toBe('wf');
  });
});

describe('a config edit while locked', () => {
  it('answers false, so whatever mirrors the store does not show it', () => {
    const fd = createFlowDropInstance({ id: 'lock-config-answer' });
    fd.workflow.initialize(workflow());
    fd.workflow.addNode({ id: 'n1', type: 'default', position: { x: 0, y: 0 }, data: {} } as never);
    expect(fd.workflow.updateNodeConfig('n1', { data: { label: 'A' } } as never)).toBe(true);
    fd.lock.set(lock);
    expect(fd.workflow.updateNodeConfig('n1', { data: { label: 'B' } } as never)).toBe(false);
    expect(fd.workflow.nodes[0].data).toEqual({ label: 'A' });
  });

  it('lets a field being typed in commit first: it is blurred before the store closes', () => {
    const fd = createFlowDropInstance({ id: 'lock-blur' });
    fd.workflow.initialize(workflow());
    const fence = document.createElement('div');
    fence.className = 'flowdrop-lock-fence';
    const input = document.createElement('input');
    fence.append(input);
    document.body.append(fence);
    // Both flags: the workflow store refuses on `workflow.locked`, the config
    // forms' onChange guards on `lock.isLocked`.
    const lockedWhenBlurred: Array<[boolean, boolean]> = [];
    input.addEventListener('blur', () =>
      lockedWhenBlurred.push([fd.workflow.locked, fd.lock.isLocked])
    );
    input.focus();
    fd.lock.set(lock);
    expect(lockedWhenBlurred).toEqual([[false, false]]);
    expect(document.activeElement).not.toBe(input);
    fence.remove();
  });

  it('blurs an in-place editor that commits on blur, before the store closes', () => {
    const fd = createFlowDropInstance({ id: 'lock-blur-inline' });
    fd.workflow.initialize(workflow());
    const box = document.createElement('div');
    box.tabIndex = 0;
    box.setAttribute('data-lock-commit', '');
    document.body.append(box);
    const lockedWhenBlurred: boolean[] = [];
    box.addEventListener('blur', () => lockedWhenBlurred.push(fd.workflow.locked));
    box.focus();
    fd.lock.set(lock);
    expect(lockedWhenBlurred).toEqual([false]);
    box.remove();
  });

  it('tells onBeforeLock listeners while the editor still reads as unlocked, only for a new lock', () => {
    const fd = createFlowDropInstance({ id: 'lock-before' });
    const seen: boolean[] = [];
    const stop = fd.lock.onBeforeLock(() => seen.push(fd.lock.isLocked || fd.workflow.locked));
    fd.lock.set(lock);
    fd.lock.set({ ...lock, reasons: [] });
    expect(seen).toEqual([false]);
    fd.lock.clear();
    stop();
    fd.lock.set(lock);
    expect(seen).toEqual([false]);
  });

  it('leaves focus alone outside a lock fence', () => {
    const fd = createFlowDropInstance({ id: 'lock-no-blur' });
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();
    fd.lock.set(lock);
    expect(document.activeElement).toBe(button);
    button.remove();
  });
});

describe('history while locked', () => {
  function withTwoEdits(id: string) {
    const fd = createFlowDropInstance({ id });
    fd.workflow.initialize(workflow());
    fd.workflow.addNode({ id: 'n1', type: 'default', position: { x: 0, y: 0 }, data: {} } as never);
    fd.workflow.addNode({ id: 'n2', type: 'default', position: { x: 0, y: 0 }, data: {} } as never);
    return fd;
  }

  it('does nothing on undo and redo: position, workflow and answer stay as they were', () => {
    const fd = withTwoEdits('lock-history');
    expect(fd.workflow.nodes).toHaveLength(2);
    const position = fd.historyBindings.state.currentIndex;

    fd.lock.set(lock);
    expect(fd.historyBindings.undo()).toBe(false);
    expect(fd.historyBindings.redo()).toBe(false);
    expect(fd.historyBindings.state.currentIndex).toBe(position);
    expect(fd.workflow.nodes).toHaveLength(2);
  });

  it('does not call the restore callback while locked', () => {
    const fd = withTwoEdits('lock-history-callback');
    const restored = vi.fn();
    fd.historyBindings.setOnRestoreCallback(restored);
    fd.lock.set(lock);
    fd.historyBindings.undo();
    expect(restored).not.toHaveBeenCalled();
  });

  it('undoes normally once the lock is removed', () => {
    const fd = withTwoEdits('lock-history-unlock');
    const position = fd.historyBindings.state.currentIndex;
    fd.lock.set(lock);
    fd.historyBindings.undo();
    fd.lock.set(null);
    expect(fd.historyBindings.undo()).toBe(true);
    expect(fd.historyBindings.state.currentIndex).toBe(position - 1);
    expect(fd.workflow.nodes).toHaveLength(1);
  });
});

describe('a field being typed in when edits stop', () => {
  for (const [name, stop] of [
    ['a lock', (fd: ReturnType<typeof createFlowDropInstance>) => fd.lock.set(lock)],
    ['holdEdits', (fd: ReturnType<typeof createFlowDropInstance>) => void fd.holdEdits()]
  ] as const) {
    it(`lands before ${name} refuses edits`, () => {
      const fd = createFlowDropInstance({ id: `typing-${name}` });
      fd.workflow.initialize(workflow());
      const fence = document.createElement('div');
      fence.className = 'flowdrop-lock-fence';
      const input = document.createElement('input');
      input.addEventListener('blur', () => fd.workflow.updateName(input.value));
      fence.appendChild(input);
      document.body.appendChild(fence);
      input.focus();
      input.value = 'Typed';

      stop(fd);
      expect(fd.workflow.current?.name).toBe('Typed');
      expect(fd.workflow.locked).toBe(true);
      fence.remove();
      fd.destroy();
    });
  }

  it('keeps its focus when an instance with no workflow holds edits', () => {
    const fd = createFlowDropInstance({ id: 'typing-elsewhere' });
    const fence = document.createElement('div');
    fence.className = 'flowdrop-lock-fence';
    const input = document.createElement('input');
    fence.appendChild(input);
    document.body.appendChild(fence);
    input.focus();

    fd.holdEdits();
    expect(document.activeElement).toBe(input);
    expect(fd.workflow.locked).toBe(true);
    fence.remove();
    fd.destroy();
  });
});
