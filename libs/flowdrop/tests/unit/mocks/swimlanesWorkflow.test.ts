/** The lanes demo stays in step with the mock node types it uses. */
import { expect, it } from 'vitest';
import { executeCommand } from '$lib/commands/executor.js';
import { parseCommand } from '$lib/commands/parser.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { busPorts, readBuses } from '$lib/utils/bus/read.js';
import { reconcileBuses } from '$lib/utils/bus/reconcile.js';
import { adoptPositions } from '$lib/utils/swimlanes/cards.js';
import { readSwimlanes } from '$lib/utils/swimlanes/read.js';
import { reconcileSwimlanes } from '$lib/utils/swimlanes/reconcile.js';
import { buildHandleId } from '$lib/utils/handleIds.js';
import { demoSwimlanesWorkflow as demo } from '../../../src/mocks/data/swimlanesWorkflow.js';

/** About as large as the mock cards are drawn: none is larger. */
const sizeOf = () => ({ width: 280, height: 340 });

it('connects ports that exist', () => {
  const handles = (side: 'input' | 'output') =>
    demo.nodes.flatMap((node) =>
      busPorts(node, side).map((port) => buildHandleId(node.id, side, port.id))
    );
  expect(handles('output')).toEqual(
    expect.arrayContaining(demo.edges.map((edge) => edge.sourceHandle))
  );
  expect(handles('input')).toEqual(
    expect.arrayContaining(demo.edges.map((edge) => edge.targetHandle))
  );
});

it('has lanes and a bus that the editor takes as they are', () => {
  expect(reconcileSwimlanes(demo)).toBe(demo);
  expect(adoptPositions(demo, { sizeOf })).toBe(demo);
  expect(reconcileBuses(demo)).toBe(demo);
  const sets = readSwimlanes(demo);
  expect(sets.get('order')!.lanes).toHaveLength(3);
  expect(sets.get('notify')!.lanes).toHaveLength(1);
  expect(readBuses(demo).size).toBe(1);
});

it('has a note whose Console commands work', () => {
  const note = String(demo.nodes[0].data.config.content);
  const lines = [...note.matchAll(/`(lanes.*?)`/g)].map((match) => match[1]);
  expect(lines).toHaveLength(3);
  const fd = createFlowDropInstance({ id: 'swimlanes-demo' });
  fd.workflow.initialize(structuredClone(demo));
  for (const line of lines) {
    const parsed = parseCommand(line);
    if (!parsed.ok) throw new Error(parsed.error);
    const context = createStoreCommandContext([], undefined, fd)!;
    context.measureNode = sizeOf;
    expect(executeCommand(parsed.command, context), line).toMatchObject({ ok: true });
  }
  expect(readSwimlanes(fd.workflow.current!).size).toBe(3);
  fd.destroy();
});
