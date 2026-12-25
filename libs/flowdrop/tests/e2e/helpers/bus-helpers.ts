/**
 * The drawn bus's sketch, as both the pointer and the keyboard build it from
 * `?workflow=bus-start`, and what is saved.
 */
import type { Page } from '@playwright/test';

export type Point = [number, number];

export const PATH: Point[] = [
  [420, -60],
  [420, 620],
  [960, 620],
  [960, 40]
];

export interface Saved {
  nodes: Array<{ id: string; data: { config: Record<string, unknown> } }>;
  edges: Array<{
    sourceHandle: string;
    targetHandle: string;
    data?: { bus?: string; line?: string };
  }>;
  metadata: { buses?: Record<string, unknown> };
}

/** The wires from the bus into the inputs of the Merge. */
export const mergeWires = (page: Page) =>
  page.locator('[data-testid="bus-wire"][data-for^="merge.1-input-"]');

/** Answer every save with what was sent, so a test can read it. */
export async function echoSaves(page: Page): Promise<void> {
  await page.route('**/api/flowdrop/workflows**', async (route) => {
    if (!['POST', 'PUT'].includes(route.request().method())) return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: route.request().postDataJSON() })
    });
  });
}

/**
 * The next save, as the backend gets it, asked for by click or by `trigger`.
 * Waits for the answer: a save asked for while one is running joins it and
 * sends nothing.
 */
export async function save(page: Page, trigger?: () => Promise<void>): Promise<Saved> {
  const request = page.waitForRequest(
    (r) => /\/api\/flowdrop\/workflows/.test(r.url()) && ['POST', 'PUT'].includes(r.method())
  );
  await (trigger?.() ??
    page.locator('.flowdrop-navbar__primary-action', { hasText: 'Save' }).click());
  const sent = await request;
  await (await sent.response())?.finished();
  return sent.postDataJSON();
}

/** What matters of a save: the wires, the drawing and the node configs. */
export function savedDocument(saved: Saved) {
  return {
    edges: saved.edges
      .map(
        ({ sourceHandle, targetHandle, data }) =>
          `${sourceHandle} > ${targetHandle}${data?.line ? ` (${data.bus}.${data.line})` : ''}`
      )
      .sort(),
    buses: saved.metadata.buses,
    merge: saved.nodes.find((n) => n.id === 'merge.1')!.data.config
  };
}

/** The finished sketch. */
export function sketch(path: Point[]): ReturnType<typeof savedDocument> {
  const lines = ['title', 'body', 'author', 'tags'];
  const sources = [
    'read.1-output-title',
    'read.1-output-body',
    'user.1-output-author',
    'tags.1-output-tags'
  ];
  return {
    edges: [
      'merge.1-output-merged > save.1-input-article',
      'merge.1-output-merged > sum.1-input-content',
      'user.1-output-author > email.1-input-to (bus.author)',
      'read.1-output-title > email.1-input-subject (bus.title)',
      ...lines.map((line, i) => `${sources[i]} > merge.1-input-${line} (bus.${line})`),
      'sum.1-output-summary > save.1-input-summary (bus.summary)'
    ].sort(),
    buses: {
      bus: {
        label: 'Bus',
        path,
        lines: {
          ...Object.fromEntries(lines.map((line, i) => [line, sources[i]])),
          summary: 'sum.1-output-summary'
        },
        plugs: ['merge.1']
      }
    },
    merge: {
      output_mode: 'object',
      dynamicInputs: lines.map((line) => ({
        name: line,
        label: line,
        dataType: line === 'tags' ? 'array' : 'string'
      }))
    }
  };
}
