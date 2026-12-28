/**
 * Save Conflict Store
 *
 * One editor's answer to a save the server refused because someone else saved
 * the workflow first (409 CONFLICT). It offers three ways out in a toast:
 * keep mine (send again on top of the newer version), load the saved version (take the
 * saved version) and compare (see what differs before choosing).
 *
 * @module stores/saveConflictStore
 */

import type { Workflow, WorkflowNode } from '../types/index.js';
import type { SizeOf } from '../utils/swimlanes/draft.js';
import type { Messages } from '../messages/index.js';
import { compareWorkflows, type WorkflowComparison } from '../utils/workflowCompare.js';
import { adoptPositions } from '../utils/swimlanes/cards.js';
import { reconcileSwimlanes } from '../utils/swimlanes/reconcile.js';
import { cardSizes } from '../utils/swimlanes/sizes.js';
import { apiToasts, dismissToast, showError } from '../services/toastService.js';
import { rememberWorkflow } from '../utils/sameWorkflow.js';
import type { WorkflowStore } from './workflowStore.svelte.js';

type SizesOf = (nodes: readonly WorkflowNode[]) => SizeOf;

/**
 * The saved version with its lane lists as loading it would make them, so that
 * what loading corrects does not count as a difference.
 */
function asLoaded(saved: Workflow, sizesOf: SizesOf): Workflow {
  const known = reconcileSwimlanes(saved);
  return adoptPositions(known, { sizeOf: sizesOf(known.nodes) });
}

/** What a refused save hands over. */
export interface SaveConflictReport {
  /** The revision the server holds now, or `null` when the refusal did not say. */
  currentRevision: string | null;
  /** Sends the same save again; resolves true when it wrote. */
  retry: () => Promise<boolean>;
}

/** What the store needs from the editor. */
export interface SaveConflictDeps {
  workflow: Pick<WorkflowStore, 'current' | 'loadGeneration' | 'initialize' | 'acknowledgeServer'>;
  /** Loads the saved version of a workflow. */
  loadWorkflow: (id: string) => Promise<Workflow>;
  /** Asks the Doctor to check the editor's workflow again. */
  schedule: () => void;
  messages: () => Messages;
  /** What a node is called, for the comparison: "step", "note". */
  termFor?: (node: WorkflowNode) => string;
  /** The canvas's card sizes; without it they are estimates. */
  sizesOf?: SizesOf;
}

const TOAST_ID = 'flowdrop:save-conflict';

export class SaveConflictStore {
  readonly #deps: SaveConflictDeps;
  #pending: SaveConflictReport | null = null;
  /** Whether the editor still holds the workflow whose save was refused. */
  #sameWorkflow: () => boolean = () => true;
  /** Whether the editor shows toasts; set by `report`. */
  #showToasts = true;
  /** True while keepMine, loadTheirs or compare runs; a second call is ignored. */
  #busy = false;

  /** The saved version, once loaded for Compare or Load saved version. */
  theirs = $state<Workflow | null>(null);
  /** The differences shown by the compare dialog. */
  comparison = $state<WorkflowComparison | null>(null);

  constructor(deps: SaveConflictDeps) {
    this.#deps = deps;
  }

  /** True while the compare dialog is wanted. */
  get comparing(): boolean {
    return this.comparison !== null;
  }

  /**
   * Remember the refused save and offer the three choices in a toast that
   * stays until closed. The actions set `keepOpen`: a failed or cancelled choice
   * leaves the toast up, and the store dismisses it itself once a choice has
   * been carried out. With `showToast` false the choices stay available to
   * code (keepMine, loadTheirs, compare) but nothing is shown.
   */
  report(args: SaveConflictReport, showToast = true): void {
    this.#pending = args;
    this.#sameWorkflow = rememberWorkflow(this.#deps.workflow);
    this.#showToasts = showToast;
    if (!showToast) return;
    const messages = this.#deps.messages();
    showError(
      {
        title: messages.saveConflict.title,
        body: messages.saveConflict.body,
        actions: [
          {
            label: messages.compare.keepMine,
            primary: true,
            keepOpen: true,
            onClick: () => void this.keepMine()
          },
          {
            label: messages.compare.loadTheirs,
            keepOpen: true,
            onClick: () => void this.loadTheirs()
          },
          {
            label: messages.saveConflict.compare,
            keepOpen: true,
            onClick: () => void this.compare()
          }
        ]
      },
      { id: TOAST_ID }
    );
  }

  /**
   * Take the question back when the editor holds another workflow by now: every
   * answer would go to that one. True when it did.
   */
  dismissStale(): boolean {
    if (this.#sameWorkflow()) return false;
    this.#clear();
    return true;
  }

  /**
   * Take the server's revision and send the save again. When the refusal did
   * not name the revision it is read from the saved version; if that cannot be
   * done nothing is sent and the choice stays open.
   */
  async keepMine(): Promise<void> {
    const pending = this.#pending;
    if (!pending || this.#busy || this.dismissStale()) return;
    this.#busy = true;
    try {
      let revision = pending.currentRevision;
      if (revision === null) {
        const loaded = this.theirs ?? (await this.#load());
        if (this.dismissStale()) return;
        revision = loaded?.revision ? String(loaded.revision) : null;
        if (revision === null) {
          // The toast stays, so the other choices are still there.
          if (this.#showToasts) showError(this.#deps.messages().saveConflict.noRevision);
          return;
        }
      }
      this.#clear();
      this.#deps.workflow.acknowledgeServer({ revision });
      try {
        await pending.retry();
      } catch {
        // The retried save has already shown its own error.
      }
    } finally {
      this.#busy = false;
    }
  }

  /** Replace the editor's workflow with the saved version. */
  async loadTheirs(): Promise<void> {
    if (this.#busy || this.dismissStale()) return;
    this.#busy = true;
    try {
      const loaded = this.theirs ?? (await this.#load());
      if (this.dismissStale() || !loaded) return;
      this.#accept(loaded);
    } finally {
      this.#busy = false;
    }
  }

  /** Load the saved version and open the comparison. */
  async compare(): Promise<void> {
    if (this.#busy || this.dismissStale()) return;
    this.#busy = true;
    try {
      const mine = this.#deps.workflow.current;
      const loaded = await this.#load();
      if (this.dismissStale() || !loaded || !mine) return;
      this.theirs = loaded;
      this.comparison = compareWorkflows(
        mine,
        asLoaded(loaded, this.#deps.sizesOf ?? cardSizes),
        this.#deps.termFor
      );
    } finally {
      this.#busy = false;
    }
  }

  /** Use the already loaded saved version (the dialog's "Load saved version"). */
  acceptTheirs(): void {
    if (this.theirs && !this.dismissStale()) this.#accept(this.theirs);
  }

  /** Close the dialog without choosing; the toast stays (its actions are `keepOpen`). */
  closeComparison(): void {
    this.comparison = null;
    this.theirs = null;
  }

  #accept(loaded: Workflow): void {
    this.#clear();
    this.#deps.workflow.initialize(loaded);
    this.#deps.schedule();
  }

  #clear(): void {
    this.#pending = null;
    this.#sameWorkflow = () => true;
    this.comparison = null;
    this.theirs = null;
    dismissToast(TOAST_ID);
  }

  async #load(): Promise<Workflow | null> {
    const id = this.#deps.workflow.current?.id;
    if (!id) return null;
    try {
      return await this.#deps.loadWorkflow(id);
    } catch (error) {
      if (this.#showToasts)
        apiToasts.error('Load workflow', error instanceof Error ? error : String(error));
      return null;
    }
  }
}
