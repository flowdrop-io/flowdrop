import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkflowAdapter } from '$lib/adapters/WorkflowAdapter.js';
import type { ApiContext } from '$lib/api/index.js';
import { WorkflowOperationsHelper } from '$lib/helpers/workflowEditorHelper.js';
import { plugBus } from '$lib/utils/bus/edits.js';
import type { Workflow } from '$lib/types/index.js';
import { withBus } from './fixtures.js';

const plugged = () => plugBus(withBus(), { busId: 'bus', nodeId: 'merge.1' });
const data = (workflow: { edges: Workflow['edges'] }) =>
  workflow.edges.map((e) => [e.data?.bus, e.data?.line, e.data?.cable]);

describe('buses survive', () => {
  afterEach(() => vi.restoreAllMocks());

  it('saveWorkflow', async () => {
    const document = plugged();
    const updateWorkflow = vi.fn(async (_id: string, body: Workflow) => body);
    const api = { client: { updateWorkflow } } as unknown as ApiContext;
    await WorkflowOperationsHelper.saveWorkflow(api, document);
    const sent = updateWorkflow.mock.calls[0][1];
    expect(sent.metadata.buses).toEqual(document.metadata.buses);
    expect(data(sent)).toEqual(data(document));
  });

  it('exportWorkflow', async () => {
    let blob: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
      blob = value as Blob;
      return 'blob:x';
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const document = plugged();
    WorkflowOperationsHelper.exportWorkflow(document);
    const written = JSON.parse(await blob!.text()) as Workflow;
    expect(written.metadata.buses).toEqual(document.metadata.buses);
    expect(data(written)).toEqual(data(document));
  });

  it('WorkflowAdapter, there, through JSON and back', () => {
    const adapter = new WorkflowAdapter();
    const document = plugged();
    const standard = adapter.fromSvelteFlow(document);
    const back = adapter.toSvelteFlow(adapter.importWorkflow(adapter.exportWorkflow(standard)));
    expect(back.metadata.buses).toEqual(document.metadata.buses);
    expect(data(back)).toEqual(data(document));
  });

  it('importWorkflow, with every other metadata member', () => {
    const adapter = new WorkflowAdapter();
    const standard = adapter.fromSvelteFlow(plugged());
    Object.assign(standard.metadata!, { format: 'agentspec', host_key: 1, version: '1.0.0' });
    const metadata = adapter.importWorkflow(JSON.stringify(standard)).metadata!;
    expect(metadata).toMatchObject({ format: 'agentspec', host_key: 1 });
    expect(metadata).not.toHaveProperty('version');
  });
});
