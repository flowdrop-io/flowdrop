/**
 * What a screen reader hears on the canvas, where the canvas library would say
 * "node" and "edge". Only the canvas gets these: nothing here goes into the
 * workflow.
 *
 * @module utils/canvasNames
 */

import type { AriaLabelConfig } from '@xyflow/svelte';
import type { Messages } from '../messages/types.js';
import type { WorkflowEdge } from '../types/index.js';

type RoleAttributes = { 'aria-roledescription': string };

/** One object per word, so a node that did not change still compares equal. */
const roles = new Map<string, RoleAttributes>();
const ours = new WeakSet<object>();

/** The `domAttributes` that make the canvas library say `word` for a node or a wire. */
export function roleAttributes(word: string): RoleAttributes {
  let role = roles.get(word);
  if (!role) {
    role = { 'aria-roledescription': word };
    roles.set(word, role);
    ours.add(role);
  }
  return role;
}

/** The node as the workflow has it: without the attributes of `roleAttributes`. */
export function withoutRole<T extends object>(node: T): T {
  const attributes = (node as { domAttributes?: object }).domAttributes;
  if (!attributes || !ours.has(attributes)) return node;
  const { domAttributes: _ours, ...rest } = node as T & { domAttributes?: object };
  return rest as T;
}

/** The canvas library's own texts, in the editor's words. */
export function canvasTexts(messages: Messages): Partial<AriaLabelConfig> {
  const texts = messages.canvas;
  return {
    'node.a11yDescription.default': texts.selectHelp,
    'node.a11yDescription.keyboardDisabled': texts.selectAndMoveHelp,
    'node.a11yDescription.ariaLiveMessage': texts.moved,
    'edge.a11yDescription.default': texts.wireHelp,
    'handle.ariaLabel': texts.port
  };
}

export interface WireNamer {
  /** The wires with a name each. The same array as last time when nothing in it changed. */
  named(
    wires: readonly WorkflowEdge[],
    labelOf: (nodeId: string) => string,
    messages: Messages
  ): WorkflowEdge[];
  /** Wires as the canvas hands them back, without the names. */
  unnamed(wires: readonly WorkflowEdge[]): WorkflowEdge[];
}

export function createWireNamer(): WireNamer {
  const namedOf = new WeakMap<WorkflowEdge, WorkflowEdge>();
  const plainOf = new WeakMap<WorkflowEdge, WorkflowEdge>();
  // Wires that came with a name of their own.
  const ownNames = new Set<string>();
  let last: WorkflowEdge[] = [];

  return {
    named(wires, labelOf, messages) {
      const role = roleAttributes((messages.terms?.wire ?? { one: 'wire' }).one);
      const next = wires.map((wire) => {
        // A name that came with the wire stays.
        if (wire.ariaLabel) ownNames.add(wire.id);
        else ownNames.delete(wire.id);
        const ariaLabel =
          wire.ariaLabel ??
          messages.canvas.wire({ from: labelOf(wire.source), to: labelOf(wire.target) });
        const domAttributes = wire.domAttributes ?? role;
        const before = namedOf.get(wire);
        if (before?.ariaLabel === ariaLabel && before.domAttributes === domAttributes)
          return before;
        const now: WorkflowEdge = { ...wire, ariaLabel, domAttributes };
        namedOf.set(wire, now);
        plainOf.set(now, wire);
        return now;
      });
      if (next.length !== last.length || next.some((wire, i) => wire !== last[i])) last = next;
      return last;
    },
    unnamed: (wires) =>
      wires.map((wire) => {
        const plain = plainOf.get(wire);
        if (plain) return plain;
        // The library made its own copy (a selection), or a wire that never had a name.
        if (!wire.domAttributes || !ours.has(wire.domAttributes)) return wire;
        if (ownNames.has(wire.id)) return withoutRole(wire);
        const { ariaLabel: _name, ...rest } = withoutRole(wire);
        return rest as WorkflowEdge;
      })
  };
}
