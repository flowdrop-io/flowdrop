/**
 * Which line the canvas follows: under the pointer, kept by a click, or that of
 * the one selected wire. The canvas's own state; nothing of it is saved.
 *
 * @module stores/lineFollow
 */

import type { Workflow } from '../types/index.js';
import { followedLine, type Followed, type FollowedWire } from '../utils/follow.js';

/** How long a line stays when the pointer leaves it, so the next wire takes over without a flash. */
export const FOLLOW_LINGER_MS = 40;
/** How long the pointer rests on a wire before the others fade. */
export const FOLLOW_FADE_WAIT_MS = 150;

interface Source {
  workflow: Workflow | null;
  /** The wire that is the whole selection, if one is. */
  selected: string | null;
  /** Whether wires can be followed now. */
  enabled: boolean;
}

export class LineFollow {
  #source: () => Source;
  #peeked = $state.raw<FollowedWire | null>(null);
  #kept = $state.raw<FollowedWire | null>(null);
  /** A selected wire whose line was let go of with Esc. */
  #dismissed = $state<string | null>(null);
  #leaving: ReturnType<typeof setTimeout> | undefined;
  /** Something is dragged or being connected. */
  busy = $state(false);

  readonly current: Followed | null = $derived.by(() => {
    const { workflow, selected, enabled } = this.#source();
    if (!workflow || !enabled || this.busy) return null;
    const chosen =
      selected && selected !== this.#dismissed ? ({ edgeId: selected } as const) : null;
    for (const wire of [this.#peeked, this.#kept, chosen]) {
      const found = wire && followedLine(workflow, wire);
      if (found) return found;
    }
    return null;
  });

  /** Whether the kept wire is no longer in the workflow. */
  readonly keptGone: boolean = $derived.by(() => {
    const { workflow } = this.#source();
    return !!this.#kept && !(workflow && followedLine(workflow, this.#kept));
  });

  constructor(source: () => Source) {
    this.#source = source;
  }

  get enabled(): boolean {
    return this.#source().enabled;
  }

  get selected(): string | null {
    return this.#source().selected;
  }

  /** The pointer is on a wire, or has left it. */
  peek(wire: FollowedWire | null): void {
    clearTimeout(this.#leaving);
    if (wire) this.#peeked = wire;
    else this.#leaving = setTimeout(() => (this.#peeked = null), FOLLOW_LINGER_MS);
  }

  /** A wire was clicked: keep it, or with null let go of what was kept. */
  keep(wire: FollowedWire | null): void {
    this.#kept = wire;
    this.#dismissed = null;
  }

  /** Esc: the selection stays, its line is no longer followed. */
  escape(): void {
    this.#kept = null;
    this.#dismissed = this.#source().selected;
  }

  /** Another selection: a wire let go of before is followed again when picked. */
  reselected(): void {
    if (this.#source().selected !== this.#dismissed) this.#dismissed = null;
  }
}
