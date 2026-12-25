/** The bus demo stays in step with the mock node types it uses. */
import { expect, it } from 'vitest';
import { executeCommand } from '$lib/commands/executor.js';
import { parseCommand } from '$lib/commands/parser.js';
import { createStoreCommandContext } from '$lib/commands/storeIntegration.svelte.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { lineWires } from '$lib/utils/bus/offers.js';
import { busPorts, edgeBus, readBuses } from '$lib/utils/bus/read.js';
import { reconcileBuses } from '$lib/utils/bus/reconcile.js';
import { buildHandleId } from '$lib/utils/handleIds.js';
import { demoBusWorkflow as demo } from '../../../src/mocks/data/busWorkflow.js';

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

it('has a bus that the editor takes as it is, and a wire left to put on it', () => {
  expect(reconcileBuses(demo)).toBe(demo);
  expect(lineWires(demo, 'order').map(({ targets }) => targets.length)).toEqual([1, 2]);
  const plain = demo.edges.filter((edge) => !edgeBus(edge, readBuses(demo)));
  expect(plain.map((edge) => edge.source)).toContain('url_fetch.1');
});

it('has a note whose Console commands work', () => {
  const note = String(demo.nodes[0].data.config.content);
  const lines = [...note.matchAll(/`(bus.*?)`/g)].map((match) => match[1]);
  expect(lines).toHaveLength(3);
  const fd = createFlowDropInstance({ id: 'bus-demo' });
  fd.workflow.initialize(structuredClone(demo));
  for (const line of lines) {
    const parsed = parseCommand(line);
    if (!parsed.ok) throw new Error(parsed.error);
    const result = executeCommand(parsed.command, createStoreCommandContext([], undefined, fd)!);
    expect(result, line).toMatchObject({ ok: true });
  }
  expect(readBuses(fd.workflow.current!).size).toBe(2);
  expect(lineWires(fd.workflow.current!, 'order')[0].targets).toHaveLength(2);
  fd.destroy();
});
