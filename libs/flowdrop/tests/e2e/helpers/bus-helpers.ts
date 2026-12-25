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
  edges: Array<{ id: string; sourceHandle: string; targetHandle: string; data?: object }>;
  metadata: { buses?: Record<string, SavedBus> };
}

export interface SavedBus {
  label: string;
  path: Point[];
  lines?: Record<string, { from: string; to?: string[] }>;
  plugs?: Array<{ node: string; inputs: Record<string, string> }>;
  pins?: unknown[];
}

/** The bus and line of each wire the saved buses list, by `source > target`. */
export function wiresOnBuses(saved: Saved): Map<string, string> {
  const on = new Map<string, string>();
  for (const [id, { lines = {}, plugs = [] }] of Object.entries(saved.metadata.buses ?? {})) {
    for (const [line, { from, to = [] }] of Object.entries(lines)) {
      for (const end of to) on.set(`${from} > ${end}`, `${id}.${line}`);
    }
    for (const { inputs } of plugs) {
      for (const [line, end] of Object.entries(inputs)) {
        on.set(`${lines[line].from} > ${end}`, `${id}.${line}`);
      }
    }
  }
  return on;
}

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
  const on = wiresOnBuses(saved);
  return {
    edges: saved.edges
      .map(({ sourceHandle, targetHandle }) => {
        const wire = `${sourceHandle} > ${targetHandle}`;
        return on.has(wire) ? `${wire} (${on.get(wire)})` : wire;
      })
      .sort(),
    buses: saved.metadata.buses,
    merge: saved.nodes.find((n) => n.id === 'merge.1')!.data.config
  };
}

/** The finished sketch. */
export function sketch(path: Point[]): ReturnType<typeof savedDocument> {
  const lines = ['title', 'body', 'author', 'tags'];
  const takers: Record<string, string[]> = {
    title: ['email.1-input-subject'],
    author: ['email.1-input-to']
  };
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
          ...Object.fromEntries(
            lines.map((line, i) => [
              line,
              { from: sources[i], ...(takers[line] && { to: takers[line] }) }
            ])
          ),
          summary: { from: 'sum.1-output-summary', to: ['save.1-input-summary'] }
        },
        plugs: [
          {
            node: 'merge.1',
            inputs: Object.fromEntries(lines.map((line) => [line, `merge.1-input-${line}`]))
          }
        ]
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
