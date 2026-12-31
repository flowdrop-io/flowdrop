/**
 * A backend for the Playground of Test mode, stubbed at the network edge: one
 * session whose run fails at the `node-input` node, and the chat endpoint.
 */

import type { Page } from '@playwright/test';

export const RUN_ID = '4711';

const SESSION = {
  id: 'sess-1',
  workflowId: 'test-workflow-simple',
  name: 'Session 1',
  status: 'idle',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
};

const json = (data: unknown, extra: Record<string, unknown> = {}) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ success: true, data, ...extra })
});

export interface Backend {
  /** The bodies of the chat requests the stub received. */
  chatRequests: Array<Record<string, unknown>>;
}

export async function stubBackend(
  page: Page,
  options: { runsEndpoint?: boolean } = {}
): Promise<Backend> {
  const chatRequests: Array<Record<string, unknown>> = [];
  let sent = false;
  await page.route('**/api/flowdrop/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/flowdrop', '');
    const method = request.method();

    if (/^\/workflows\/[^/]+\/chat\/messages$/.test(path) && method === 'POST') {
      chatRequests.push(request.postDataJSON());
      return route.fulfill(json({ content: 'I can see the run.', turnId: 't-1', done: true }));
    }
    if (/^\/workflows\/[^/]+$/.test(path) && method === 'PUT') {
      return route.fulfill(json({ id: 'wf-1' }));
    }
    if (/\/workflows\/[^/]+\/playground\/sessions$/.test(path)) {
      // A session the Playground created, for the history (`?sessions=1`).
      const marked = { ...SESSION, thirdPartySettings: { flowdrop_playground: { created: true } } };
      return route.fulfill(method === 'POST' ? json(SESSION) : json([marked]));
    }
    if (path === '/sessions/sess-1' && method === 'GET') {
      return route.fulfill(json(SESSION));
    }
    if (path === '/sessions/sess-1/messages' && method === 'GET') {
      return route.fulfill(json([], { hasMore: false, sessionStatus: 'idle' }));
    }
    if (/\/sessions\/sess-1\/runs$/.test(path)) {
      if (options.runsEndpoint === false) return route.fulfill({ status: 404, body: '' });
      return route.fulfill(
        json({
          workflowVersion: 'v1',
          runs: [
            {
              id: RUN_ID,
              startedAt: '2026-01-01T00:00:01Z',
              completedAt: '2026-01-01T00:00:02Z',
              status: 'failed',
              workflowVersion: 'v1',
              message: 'hi',
              inputs: {},
              inputsTruncated: false
            }
          ]
        })
      );
    }
    if (/\/playground\/sessions\/sess-1\/messages$/.test(path) && method === 'POST') {
      sent = true;
      return route.fulfill(
        json({
          id: 'm1',
          sessionId: 'sess-1',
          role: 'user',
          content: 'hi',
          timestamp: '2026-01-01T00:00:01Z',
          sequenceNumber: 1,
          executionId: RUN_ID
        })
      );
    }
    if (/\/playground\/sessions\/sess-1\/messages$/.test(path)) {
      return route.fulfill(
        json(
          sent
            ? [
                {
                  id: 'm2',
                  sessionId: 'sess-1',
                  role: 'assistant',
                  content: 'Failed',
                  timestamp: '2026-01-01T00:00:02Z',
                  sequenceNumber: 2,
                  executionId: RUN_ID,
                  nodeId: 'node-input',
                  metadata: { nodeLabel: 'Text Input' }
                }
              ]
            : [],
          { hasMore: false, sessionStatus: sent ? 'failed' : 'idle' }
        )
      );
    }
    if (new RegExp(`/pipeline/${RUN_ID}$`).test(path)) {
      return route.fulfill(
        json({
          jobs: [
            {
              id: 'job-1',
              node_id: 'node-input',
              status: 'failed',
              started: '2026-01-01T00:00:01Z',
              completed: '2026-01-01T00:00:02Z',
              error: 'Fetch failed: url has no scheme',
              input_data: { text: 'drupal.org' }
            }
          ],
          node_statuses: { 'node-input': { status: 'failed', executions: 1 } }
        })
      );
    }
    return route.fallback();
  });
  return { chatRequests };
}
