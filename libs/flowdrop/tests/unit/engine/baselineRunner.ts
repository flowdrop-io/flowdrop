/**
 * Runs an engine baseline case on the real store and says what came out.
 * The format is described in `tests/fixtures/engine-baseline/README.md`.
 */

import { isDeepStrictEqual } from 'node:util';
import {
  createFlowDropInstance,
  type FlowDropInstance
} from '$lib/stores/instanceContainer.svelte.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { executeCommand } from '$lib/commands/executor.js';
import { executeBatch } from '$lib/commands/batch.js';
import { parseCommand } from '$lib/commands/parser.js';
import type { Command, CommandContext } from '$lib/commands/types.js';
import type { ConfigValues, NodeMetadata, Workflow } from '$lib/types/index.js';

export type Step =
  | string
  | { call: 'updateNodeConfig'; args: [string, ConfigValues, { fieldKey?: string }] }
  | { call: 'finalizeNodeConfig'; args: [] }
  | { call: 'executeBatch'; args: [string[]] };

export interface Given {
  workflow: Workflow;
  nodeTypes: NodeMetadata[];
}

export interface Outcome {
  ok: boolean;
  code?: string;
}

export interface Expected {
  steps: Outcome[];
  workflow: Workflow;
  undoSteps: number;
  undoRestoresStart: boolean;
}

export interface BaselineCase {
  title: string;
  note?: string;
  given: Given;
  steps: Step[];
  expect?: Expected;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parse(line: string): Command {
  const parsed = parseCommand(line);
  if (!parsed.ok) throw new Error(`Not a command: ${line} (${parsed.error})`);
  return parsed.command;
}

/** A store for one case, with what it takes to run steps on it. */
export function openBaseline(given: Given) {
  const fd: FlowDropInstance = createFlowDropInstance({ id: 'engine-baseline' });
  fd.workflow.initialize(structuredClone(given.workflow));
  const context = createStoreCommandContext(given.nodeTypes, undefined, fd) as CommandContext;

  /** Random edge ids, in the order they first appear. */
  const edgeIds = new Map<string, string>();

  /** The workflow as plain data, without what differs from run to run. */
  function snapshot(): Workflow {
    let text = JSON.stringify(fd.workflow.current);
    for (const [id, placeholder] of edgeIds) text = text.replaceAll(id, placeholder);
    const workflow = JSON.parse(text) as Workflow;
    const metadata = workflow.metadata as unknown as Record<string, unknown> | undefined;
    for (const key of ['createdAt', 'updatedAt', 'versionId', 'updateNumber']) {
      delete metadata?.[key];
    }
    return workflow;
  }

  function perform(step: Step): Outcome {
    if (typeof step === 'string') {
      const result = executeCommand(parse(step), context);
      return result.ok ? { ok: true } : { ok: false, code: result.code };
    }
    switch (step.call) {
      case 'updateNodeConfig': {
        const [nodeId, config, options] = step.args;
        const node = fd.workflow.current?.nodes.find((entry) => entry.id === nodeId);
        if (!node) throw new Error(`No node ${nodeId}`);
        return {
          ok: fd.workflow.updateNodeConfig(nodeId, { data: { ...node.data, config } }, options)
        };
      }
      case 'finalizeNodeConfig':
        fd.workflow.finalizeNodeConfig();
        return { ok: true };
      case 'executeBatch': {
        const result = executeBatch(step.args[0].map(parse), context);
        const last = result.results.at(-1);
        return result.ok || !last || last.ok ? { ok: result.ok } : { ok: false, code: last.code };
      }
    }
  }

  function run(step: Step): Outcome {
    const outcome = perform(step);
    for (const edge of fd.workflow.current?.edges ?? []) {
      if (UUID.test(edge.id) && !edgeIds.has(edge.id)) {
        edgeIds.set(edge.id, `edge-${edgeIds.size + 1}`);
      }
    }
    return outcome;
  }

  /** Undo until there is nothing left; how many steps that was. */
  function undoAll(): number {
    let steps = 0;
    while (context.dispatch.undo()) steps++;
    return steps;
  }

  return { fd, run, snapshot, undoAll };
}

/** Run the steps of a case from its start and say what came out. */
export function runBaseline({ given, steps }: BaselineCase): Expected {
  const store = openBaseline(given);
  const start = store.snapshot();
  const outcomes = steps.map(store.run);
  const workflow = store.snapshot();
  const undoSteps = store.undoAll();
  return {
    steps: outcomes,
    workflow,
    undoSteps,
    undoRestoresStart: isDeepStrictEqual(store.snapshot(), start)
  };
}
