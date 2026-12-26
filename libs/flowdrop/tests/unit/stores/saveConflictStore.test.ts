/**
 * Unit Test - SaveConflictStore
 *
 * Keep mine needs the server's revision: when the refusal did not name it, it
 * is read from the saved version, and without one nothing is sent.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SaveConflictStore } from '$lib/stores/saveConflictStore.svelte.js';
import { defaultMessages } from '$lib/messages/defaults.js';
import { apiToasts, dismissToast, showError } from '$lib/services/toastService.js';
import { createTestNode, createTestWorkflow } from '../../utils/index.js';

vi.mock('$lib/services/toastService.js', () => ({
  apiToasts: { error: vi.fn() },
  dismissToast: vi.fn(),
  showError: vi.fn()
}));

function setup(
  loaded: () => Promise<unknown>,
  mine = createTestWorkflow({ id: 'wf-1' }),
  sizesOf?: () => () => { width: number; height: number }
) {
  const acknowledgeServer = vi.fn();
  const retry = vi.fn().mockResolvedValue(true);
  const loadWorkflow = vi.fn(loaded);
  const store = new SaveConflictStore({
    workflow: {
      current: mine,
      initialize: vi.fn(),
      acknowledgeServer
    },
    loadWorkflow,
    schedule: vi.fn(),
    sizesOf,
    messages: () => defaultMessages
  } as never);
  return { store, acknowledgeServer, retry, loadWorkflow };
}

describe('SaveConflictStore keepMine', () => {
  beforeEach(() => vi.mocked(showError).mockClear());

  it('uses the revision the refusal named, without loading anything', async () => {
    const { store, acknowledgeServer, retry, loadWorkflow } = setup(async () => null);
    store.report({ currentRevision: '200', retry });
    await store.keepMine();
    expect(loadWorkflow).not.toHaveBeenCalled();
    expect(acknowledgeServer).toHaveBeenCalledWith({ revision: '200' });
    expect(retry).toHaveBeenCalled();
  });

  it('reads the revision from the saved version when the refusal has none', async () => {
    const { store, acknowledgeServer, retry } = setup(async () => ({
      ...createTestWorkflow({ id: 'wf-1' }),
      revision: 300
    }));
    store.report({ currentRevision: null, retry });
    await store.keepMine();
    expect(acknowledgeServer).toHaveBeenCalledWith({ revision: '300' });
    expect(retry).toHaveBeenCalled();
  });

  it('sends nothing and keeps the choice open when the saved version has no revision', async () => {
    const { store, acknowledgeServer, retry } = setup(async () =>
      createTestWorkflow({ id: 'wf-1' })
    );
    store.report({ currentRevision: null, retry });
    vi.mocked(showError).mockClear();
    await store.keepMine();
    expect(acknowledgeServer).not.toHaveBeenCalled();
    expect(retry).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith(defaultMessages.saveConflict.noRevision);
    // Still pending: a later try with a loadable revision works.
    await store.keepMine();
    expect(retry).not.toHaveBeenCalled();
  });

  it('sends nothing when the saved version cannot be loaded', async () => {
    const { store, acknowledgeServer, retry } = setup(async () => {
      throw new Error('down');
    });
    store.report({ currentRevision: null, retry });
    await store.keepMine();
    expect(acknowledgeServer).not.toHaveBeenCalled();
    expect(retry).not.toHaveBeenCalled();
  });

  it('shows no toast when told not to, and keepMine still works', async () => {
    const { store, acknowledgeServer, retry } = setup(async () => null);
    vi.mocked(showError).mockClear();
    store.report({ currentRevision: '5', retry }, false);
    expect(showError).not.toHaveBeenCalled();
    await store.keepMine();
    expect(acknowledgeServer).toHaveBeenCalledWith({ revision: '5' });
  });
});

describe('SaveConflictStore compare', () => {
  const lanes = (first: string[], second: string[]) => ({
    one: {
      label: 'L',
      at: [0, 0],
      length: 900,
      lanes: [
        { id: 'a', label: 'A', size: 200, nodes: first },
        { id: 'b', label: 'B', size: 200, nodes: second }
      ]
    }
  });
  const doc = (first: string[], second: string[]) => {
    const workflow = createTestWorkflow({ id: 'wf-1' });
    workflow.nodes = [{ ...createTestNode({ id: 'n' }), position: { x: 100, y: 40 } }];
    workflow.metadata = { ...workflow.metadata!, swimlanes: lanes(first, second) } as never;
    return workflow;
  };

  it('reports no lane difference that only loading made', async () => {
    // Saved with the card listed in the lane it does not lie on, and with a step
    // that is gone: loading put both right in ours.
    const { store } = setup(async () => doc(['gone'], ['n']), doc(['n'], []));
    store.report({ currentRevision: '1', retry: vi.fn() });
    await store.compare();
    expect(store.comparison?.swimlanesChanged).toBe(false);
  });

  it('opens when a node has no position', async () => {
    const theirs = createTestWorkflow({ id: 'wf-1' });
    theirs.nodes = [createTestNode({ id: 'n' })];
    theirs.metadata = { ...theirs.metadata!, swimlanes: lanes(['n'], []) } as never;
    delete (theirs.nodes[0] as { position?: unknown }).position;
    const { store } = setup(async () => theirs, structuredClone(theirs));
    await store.compare();
    expect(store.comparing).toBe(true);
    // Where it is says nothing about its lane: it stays where it is listed.
    expect(store.comparison?.swimlanesChanged).toBe(false);
  });

  it('goes by the size the canvas has for a card', async () => {
    // Low in lane A: a taller guess would put its middle in lane B.
    const low = () => {
      const workflow = doc(['n'], []);
      workflow.nodes[0].position = { x: 100, y: 215 };
      return workflow;
    };
    const { store } = setup(
      async () => low(),
      low(),
      () => () => ({ width: 200, height: 20 })
    );
    store.report({ currentRevision: '1', retry: vi.fn() });
    await store.compare();
    expect(store.comparison?.swimlanesChanged).toBe(false);
  });
});

describe('SaveConflictStore toast', () => {
  beforeEach(() => {
    vi.mocked(showError).mockClear();
    vi.mocked(dismissToast).mockClear();
    vi.mocked(apiToasts.error).mockClear();
  });

  it('marks all three actions keepOpen', () => {
    const { store, retry } = setup(async () => null);
    store.report({ currentRevision: '1', retry });
    const actions = vi.mocked(showError).mock.calls[0][0].actions ?? [];
    expect(actions).toHaveLength(3);
    expect(actions.every((a) => a.keepOpen === true)).toBe(true);
  });

  it('closing the comparison leaves the toast up', async () => {
    const { store, retry } = setup(async () => ({
      ...createTestWorkflow({ id: 'wf-1' }),
      revision: 2
    }));
    store.report({ currentRevision: '1', retry });
    await store.compare();
    expect(store.comparing).toBe(true);
    store.closeComparison();
    expect(store.comparing).toBe(false);
    expect(dismissToast).not.toHaveBeenCalled();
    // The choices still work afterwards.
    await store.keepMine();
    expect(retry).toHaveBeenCalled();
    expect(dismissToast).toHaveBeenCalled();
  });

  it('keepMine without a revision leaves the toast up', async () => {
    const { store, retry } = setup(async () => createTestWorkflow({ id: 'wf-1' }));
    store.report({ currentRevision: null, retry });
    await store.keepMine();
    expect(dismissToast).not.toHaveBeenCalled();
  });

  it('a double keepMine retries once', async () => {
    let release!: (w: unknown) => void;
    const { store, retry, loadWorkflow } = setup(
      () => new Promise((resolve) => (release = resolve))
    );
    store.report({ currentRevision: null, retry });
    const first = store.keepMine();
    const second = store.keepMine();
    release({ ...createTestWorkflow({ id: 'wf-1' }), revision: 9 });
    await Promise.all([first, second]);
    expect(loadWorkflow).toHaveBeenCalledOnce();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('showToast=false suppresses the load error and noRevision toasts', async () => {
    const { store, retry } = setup(async () => {
      throw new Error('down');
    });
    store.report({ currentRevision: null, retry }, false);
    await store.keepMine();
    expect(apiToasts.error).not.toHaveBeenCalled();
    expect(showError).not.toHaveBeenCalled();
  });

  it('shows the load error toast when toasts are on', async () => {
    const { store, retry } = setup(async () => {
      throw new Error('down');
    });
    store.report({ currentRevision: null, retry });
    await store.keepMine();
    expect(apiToasts.error).toHaveBeenCalled();
  });
});
