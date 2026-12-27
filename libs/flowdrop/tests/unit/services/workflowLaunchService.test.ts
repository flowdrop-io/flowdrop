import { describe, it, expect, vi, afterEach } from 'vitest';
import { WorkflowLaunchService } from '$lib/services/workflowLaunchService.js';
import { describeLaunchResult } from '$lib/playground/commands/dispatch.js';
import { defaultMessages } from '$lib/messages/defaults.js';
import type { EndpointConfig } from '$lib/config/endpoints.js';

const config = {
  baseUrl: 'http://backend.test',
  endpoints: { workflows: { run: '/workflow/{workflowId}/run' } }
} as unknown as EndpointConfig;

function mockFetch() {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify({ data: { pipelineId: '7', status: 'running', queued: true } }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' }
      })
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('WorkflowLaunchService: where the run started', () => {
  it('sends the origin when the editor names itself', async () => {
    const fetchMock = mockFetch();
    const result = await new WorkflowLaunchService().launch(config, 'wf', { origin: 'editor' });
    expect(result).toMatchObject({ status: 'launched', pipelineId: '7', queued: true });
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(String(init.body))).toEqual({ origin: 'editor' });
  });

  it('sends no origin by default', async () => {
    const fetchMock = mockFetch();
    await new WorkflowLaunchService().launch(config, 'wf', {});
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(String(init.body))).toEqual({});
  });
});

describe('WorkflowLaunchService: the launch answer', () => {
  it('reads the API-10 answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: { execution_id: '9', status: 'queued' } }), {
            status: 202,
            headers: { 'Content-Type': 'application/json' }
          })
      )
    );
    const result = await new WorkflowLaunchService().launch(config, 'wf', {});
    expect(result).toMatchObject({
      status: 'launched',
      pipelineId: '9',
      runStatus: 'queued'
    });
    expect(result).not.toHaveProperty('queued', true);
  });
});

describe('WorkflowLaunchService: a refused launch', () => {
  async function refused(status: number, body: Record<string, unknown>) {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ success: false, ...body }), {
            status,
            headers: { 'Content-Type': 'application/json' }
          })
      )
    );
    return new WorkflowLaunchService().launch(config, 'wf', {});
  }

  const message = 'Unknown input "topik". The workflow accepts: topic.';

  it.each([400, 422])('reads %i INVALID_INPUTS as refused inputs', async (status) => {
    const result = await refused(status, { error: message, error_code: 'INVALID_INPUTS' });
    expect(result).toEqual({ status: 'invalid-input', message });
    expect(describeLaunchResult(result, defaultMessages.playground.commands).message).toBe(
      `Cannot start: ${message}`
    );
  });

  it.each([
    [400, 'INVALID_INPUTS', 'invalid-input'],
    [422, 'INVALID_INPUTS', 'invalid-input'],
    [422, 'VALIDATION_FAILED', 'invalid-workflow']
  ])('shows the message of a %i %s whose details are an object', async (status, code, outcome) => {
    const result = await refused(status, {
      error: message,
      error_code: code,
      details: { topik: 'unknown' }
    });
    expect(result).toMatchObject({ status: outcome, message });
  });

  it('reads a 400 without a code as refused inputs', async () => {
    expect(await refused(400, { error: message })).toEqual({ status: 'invalid-input', message });
  });

  it.each([
    ['VALIDATION_FAILED', 'VALIDATION_FAILED'],
    ['an unknown code', 'SOMETHING_ELSE'],
    ['no code', undefined]
  ])('reads a 422 with %s as an invalid workflow', async (_name, code) => {
    const details = [{ code: 'x', message: 'No start node', locator: 'nodes' }];
    const result = await refused(422, {
      error: 'Workflow validation failed',
      error_code: code,
      details
    });
    expect(result).toEqual({
      status: 'invalid-workflow',
      message: 'Workflow validation failed',
      errors: details
    });
  });
});
