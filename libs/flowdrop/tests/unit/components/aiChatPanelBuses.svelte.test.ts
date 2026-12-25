/**
 * What the assistant is told about drawn buses: which wire is on one, and what
 * each carries, but not where it runs.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import AIChatPanel from '$lib/components/chat/AIChatPanel.svelte';
import { defaultEndpointConfig } from '$lib/config/endpoints.js';
import { chatService } from '$lib/services/chatService.js';
import { FLOWDROP_INSTANCE_KEY } from '$lib/stores/getInstance.svelte.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { resetSettings } from '$lib/stores/settingsStore.svelte.js';
import type { Workflow } from '$lib/types/index.js';
import { edge, node, workflow } from '../utils/bus/fixtures.js';

let mounted: ReturnType<typeof mount> | null = null;
beforeEach(() => resetSettings());
afterEach(() => {
  if (mounted) void unmount(mounted);
  mounted = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/** The workflow state that goes with a message. */
async function stateSent(start: Workflow): Promise<Record<string, unknown>> {
  const sent = vi
    .spyOn(chatService, 'sendMessage')
    .mockResolvedValue({ content: 'ok', turnId: 't', done: true });
  const fd = createFlowDropInstance({ id: 'chat-bus' });
  fd.workflow.initialize(start);
  mounted = mount(AIChatPanel, {
    target: document.body,
    context: new Map<unknown, unknown>([[FLOWDROP_INSTANCE_KEY, fd]]),
    props: { nodeTypes: [], workflowId: 'w', endpointConfig: defaultEndpointConfig }
  });
  flushSync();
  const input = document.querySelector<HTMLTextAreaElement>('textarea')!;
  input.value = 'hello';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await vi.waitFor(() => expect(sent).toHaveBeenCalled());
  return (sent.mock.calls[0][2] as unknown as { workflowState: Record<string, unknown> })
    .workflowState;
}

const nodes = [
  node('a.1', { outputs: ['one'] }),
  node('b.1', { inputs: ['in'] }),
  node('c.1', { inputs: ['in'] })
];

it('says which wires are on a bus and what the bus carries', async () => {
  const state = await stateSent(
    workflow(
      nodes,
      [
        edge('a.1', 'one', 'b.1', 'in', { bus: 'bus', line: 'one' }),
        edge('a.1', 'one', 'c.1', 'in')
      ],
      {
        bus: {
          label: 'Shared',
          path: [
            [0, 0],
            [0, 200]
          ],
          lines: { one: 'a.1-output-one' }
        }
      }
    )
  );
  expect(state.buses).toEqual([
    {
      busId: 'bus',
      name: 'Shared',
      lines: [{ line: 'one', from: 'a.1:one', to: ['b.1:in'] }],
      plugged: []
    }
  ]);
  const [on, off] = state.edges as Array<Record<string, unknown>>;
  expect(on).toMatchObject({ bus: 'bus', line: 'one' });
  expect(off).not.toHaveProperty('bus');
});

it('sends no buses when there are none', async () => {
  const state = await stateSent(workflow(nodes, [edge('a.1', 'one', 'b.1', 'in')]));
  expect(state).not.toHaveProperty('buses');
});
