import { describe, it, expect, vi, afterEach } from 'vitest';
import { listRuns, runsSupport } from '$lib/services/runsService.js';
import { hasMoreRuns } from '$lib/utils/runsList.js';
import type { EndpointConfig } from '$lib/config/endpoints.js';

const config = {
  baseUrl: 'http://backend.test',
  endpoints: { pipelines: { list: '/workflow/{workflow_id}/pipelines' } }
} as unknown as EndpointConfig;

const rows = [
  { id: '2', status: 'running', createdAt: '2026-10-09T11:00:00+00:00' },
  { id: '1', status: 'completed', createdAt: '2026-10-09T10:00:00+00:00' }
];

/** The older answers keep the rows under `data.pipelines`; API-5 makes `data` the rows. */
const shapes: [string, unknown][] = [
  ['the API-5 envelope', rows],
  ['data.pipelines', { workflow_id: 'wf', pipelines: rows, count: rows.length }]
];

async function list(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    )
  );
  return listRuns(config, 'wf', { offset: 0, limit: 2 });
}

afterEach(() => vi.unstubAllGlobals());

describe.each(shapes)('listRuns with %s', (_name, data) => {
  it('reads the rows', async () => {
    const page = await list({ success: true, data });
    expect(page.runs.map((run) => run.id)).toEqual(['2', '1']);
    expect(page.hasMore).toBeUndefined();
    expect(hasMoreRuns(page.runs.length, 2, page.hasMore)).toBe(true);
  });

  it.each([true, false])('takes has_more %s from the pagination block', async (hasMore) => {
    const pagination = { total: hasMore ? 3 : 2, limit: 2, offset: 0, has_more: hasMore };
    const page = await list({ success: true, data, pagination });
    expect(page.hasMore).toBe(hasMore);
    expect(hasMoreRuns(page.runs.length, 2, page.hasMore)).toBe(hasMore);
  });
});

it('lists no runs where the configuration has no list endpoint', () => {
  expect(runsSupport(config).list).toBe(true);
  for (const pipelines of [{ list: '' }, {}]) {
    const without = { ...config, endpoints: { pipelines } } as unknown as EndpointConfig;
    expect(runsSupport(without).list).toBe(false);
  }
});
