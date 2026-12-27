import type { WorkflowStore } from '../stores/workflowStore.svelte.js';

/**
 * Tells later whether the editor still holds the workflow it holds now, for what
 * takes a while: a save, or a conflict that waits for an answer. A workflow
 * loaded since is another one, also when it is the same one loaded again.
 *
 * `given` is an id the workflow may have got meanwhile, from its first save.
 */
export function rememberWorkflow(
  store: Pick<WorkflowStore, 'current' | 'loadGeneration'>
): (given?: unknown) => boolean {
  const idNow = () => String(store.current?.id ?? '');
  const load = store.loadGeneration;
  const id = idNow();
  return (given) =>
    store.loadGeneration === load && (idNow() === id || (!!given && idNow() === String(given)));
}
