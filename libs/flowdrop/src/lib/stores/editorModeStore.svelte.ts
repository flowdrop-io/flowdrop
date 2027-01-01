/**
 * Editor mode: the Edit | Test axis of an editor instance.
 *
 * `edit` is the editor as it has always been. `test` docks the Playground in
 * the left slot, keeps the inspector open and lets badges follow a run. It is
 * a second axis beside the `mode` prop of `App` (`edit | readonly | locked`),
 * which says whether the canvas may be changed at all: Test mode is in effect
 * only on an editable canvas, unless the host passes `testWhenLocked` (see
 * `App`). A `lock` never takes it away.
 *
 * One store per instance, so two editors on a page switch independently. This
 * is the one place to change the mode from outside the navbar: the Edit |
 * Test switch, a host (`fd.editorMode.set('test')`), the run bar's "Open".
 * `App` seeds it from its `editorMode` prop and follows later changes of it;
 * `onChange` is how it reports changes back to the host.
 *
 * @module stores/editorModeStore
 */

export type EditorMode = 'edit' | 'test';

let provide!: (store: EditorModeStore, blocker: () => string | null) => () => void;
let provideEdit!: (store: EditorModeStore, blocker: () => string | null) => () => void;

export class EditorModeStore {
  static {
    provide = (store, blocker) => {
      store.#testBlocker = blocker;
      return () => {
        if (store.#testBlocker === blocker) store.#testBlocker = null;
      };
    };
    provideEdit = (store, blocker) => {
      store.#editBlocker = blocker;
      return () => {
        if (store.#editBlocker === blocker) store.#editBlocker = null;
      };
    };
  }

  #current = $state<EditorMode>('edit');
  #listeners = new Set<(mode: EditorMode) => void>();
  #testBlocker = $state<(() => string | null) | null>(null);
  #editBlocker = $state<(() => string | null) | null>(null);

  /**
   * Be told, synchronously, whenever the mode really changes (not when it is
   * set to the value it already has). Returns a function that stops listening.
   */
  onChange(listener: (mode: EditorMode) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #move(mode: EditorMode): void {
    if (mode === this.#current) return;
    this.#current = mode;
    for (const listener of [...this.#listeners]) listener(mode);
  }

  /**
   * The requested mode, which is not always the one on screen: Test may be held
   * back, or be the only one offered. For the mode in effect, read
   * {@link effective}.
   */
  get current(): EditorMode {
    return this.#current;
  }

  /** Whether Test is the requested mode; see {@link effective} for the one in effect. */
  get isTest(): boolean {
    return this.#current === 'test';
  }

  /**
   * Why Test cannot be in effect right now, or `null` when it can. `App`
   * provides the answer (unsaved workflow, read-only editor, pipeline view,
   * feature off); without an `App`, Test is never in effect, so it says so.
   */
  get testBlocker(): string | null {
    return this.#testBlocker ? this.#testBlocker() : 'Test mode is not available in this editor.';
  }

  /**
   * Why Edit is not offered, or `null` when it is: with `testWhenLocked`, on a
   * canvas that cannot be changed, Test is the only mode. Always `null` while
   * Test itself is held back.
   */
  get editBlocker(): string | null {
    return this.testBlocker ? null : (this.#editBlocker?.() ?? null);
  }

  /**
   * The mode in effect: the requested one, except a Test that is held back, or
   * an Edit that is not offered.
   */
  get effective(): EditorMode {
    if (this.testBlocker) return 'edit';
    return this.editBlocker ? 'test' : this.#current;
  }

  /** Switch mode. A value that is not a mode is ignored. */
  set(mode: EditorMode): void {
    if (mode === 'edit' || mode === 'test') this.#move(mode);
  }

  /** Switch to the other mode. Does nothing while Edit is not offered. */
  toggle(): void {
    if (this.editBlocker) return;
    this.#move(this.#current === 'test' ? 'edit' : 'test');
  }
}

/**
 * Called by `App` (and tests), never by a host: the live reason Test is held
 * back. Not a method, so it is not on the public class and a host cannot
 * replace it. Returns a function that withdraws it (only if it is still the
 * one provided).
 */
export function provideTestBlocker(
  store: EditorModeStore,
  blocker: () => string | null
): () => void {
  return provide(store, blocker);
}

/** As {@link provideTestBlocker}, for the live reason Edit is not offered. */
export function provideEditBlocker(
  store: EditorModeStore,
  blocker: () => string | null
): () => void {
  return provideEdit(store, blocker);
}
