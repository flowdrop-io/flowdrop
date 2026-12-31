/**
 * Unit Test - the engine against the baseline
 *
 * Every `delete` and `swap` step of the recorded cases is run through `apply`
 * and `settle` on plain data, from the workflow the steps before it left, and
 * compared with what the store made of it. Where a case ends on such a step,
 * the result is also compared with the recorded workflow.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apply, type Edit } from '$lib/engine/core/index.js';
import { settle } from '$lib/engine/drawing/settle.js';
import { resolveNode } from '$lib/commands/helpers.js';
import { parseCommand } from '$lib/commands/parser.js';
import { buildTypeMap } from '$lib/commands/types.js';
import type { Workflow } from '$lib/types/index.js';
import { openBaseline, type BaselineCase, type Step } from './baselineRunner.js';

const DIR = resolve('tests/fixtures/engine-baseline');
const cases = readdirSync(DIR)
  .filter((name) => name.endsWith('.json') && !name.endsWith('.given.json'))
  .map((name) => [name, JSON.parse(readFileSync(join(DIR, name), 'utf8'))] as const);

/** Plain data without what differs from run to run. */
function plain(workflow: Workflow): Workflow {
  const copy = JSON.parse(JSON.stringify(workflow)) as Workflow;
  const metadata = copy.metadata as unknown as Record<string, unknown>;
  for (const key of ['createdAt', 'updatedAt', 'versionId', 'updateNumber']) delete metadata[key];
  return copy;
}

function editOf(step: Step, before: Workflow, given: BaselineCase['given']): Edit | null {
  if (typeof step !== 'string') return null;
  const parsed = parseCommand(step);
  if (!parsed.ok) return null;
  const { command } = parsed;
  if (command.type !== 'delete_node' && command.type !== 'swap_node') return null;
  const id = resolveNode(command.nodeId, before.nodes)?.id ?? command.nodeId;
  if (command.type === 'delete_node') return { type: 'delete', id };
  const type = buildTypeMap(given.nodeTypes).get(command.newTypeId);
  return { type: 'swap', id, nodeType: type?.node_type_id ?? command.newTypeId };
}

describe('engine against the baseline', () => {
  const compared = { steps: 0, recorded: 0 };

  it.each(cases)('%s', (_, recorded: BaselineCase) => {
    const store = openBaseline(recorded.given);
    for (const [index, step] of recorded.steps.entries()) {
      const before = plain(store.fd.workflow.current!);
      const edit = editOf(step, before, recorded.given);
      const outcome = store.run(step);
      if (!edit) continue;

      const result = apply(before, edit, { nodeTypes: recorded.given.nodeTypes });
      if (!result.ok) {
        expect(outcome).toEqual({ ok: false, code: result.code });
        continue;
      }
      const hint = result.changes.find((change) => change.type === 'node_swapped');
      const after = settle(before, result.workflow, hint);
      expect(plain(after)).toEqual(plain(store.fd.workflow.current!));
      compared.steps++;
      if (index === recorded.steps.length - 1) {
        // The snapshot names random wire ids in order of appearance.
        expect(store.snapshot()).toEqual(recorded.expect!.workflow);
        compared.recorded++;
      }
    }
  });

  it('has compared something', () => {
    expect(compared.steps).toBeGreaterThan(20);
    expect(compared.recorded).toBeGreaterThanOrEqual(10);
  });
});
