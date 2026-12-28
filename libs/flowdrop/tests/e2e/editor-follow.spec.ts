/**
 * E2E Test: following a line. Pointing at any wire lights every wire that leaves
 * the same output, plain or on a bus, and fades the rest.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

/** The wires of this page by the ids of their steps; a wire's own name has the names of the steps. */
const NAMES: Record<string, string> = {
  'read.1': 'Read article',
  'merge.1': 'Merge',
  'sum.1': 'Summarise',
  'user.1': 'Load user',
  'email.1': 'Send email'
};

/** The wires of the canvas that are lit, by name. */
const lit = (page: Page) =>
  page
    .locator('.svelte-flow__edge[data-fd-lit]')
    .evaluateAll((edges) =>
      edges.map((edge) => edge.getAttribute('aria-label')!.replace('Wire from ', '')).sort()
    );

const edge = (page: Page, from: string, to: string) =>
  page.locator(
    `.svelte-flow__edge[aria-label="Wire from ${NAMES[from] ?? from} to ${NAMES[to] ?? to}"]`
  );

/** A spot on a wire, on screen, where nothing else lies over it. */
async function spot(page: Page, from: string, to: string): Promise<{ x: number; y: number }> {
  return edge(page, from, to)
    .locator('path.svelte-flow__edge-path')
    .evaluate((path: SVGPathElement) => {
      const own = path.closest('.svelte-flow__edge');
      for (let share = 0.5; share < 0.95; share += 0.05) {
        const { x, y } = path
          .getPointAtLength(path.getTotalLength() * share)
          .matrixTransform(path.getScreenCTM()!);
        if (document.elementFromPoint(x, y)?.closest('.svelte-flow__edge') === own) {
          return { x, y };
        }
      }
      throw new Error('the wire is covered');
    });
}

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/test/editor?${query}`);
  await expect(page.locator('.svelte-flow__edge').first()).toBeAttached();
  await page.waitForTimeout(800);
}

/** A spot on the empty canvas, low on the left. */
const EMPTY = { x: 500, y: 800 };
const away = (page: Page) => page.mouse.move(EMPTY.x, EMPTY.y);

const FROM_TITLE = ['Read article to Merge', 'Read article to Send email'];

test('a plain wire lights every wire of its output, without a bus', async ({ page }) => {
  await open(page, 'workflow=bus-plain');
  const at = await spot(page, 'read.1', 'email.1');
  await page.mouse.move(at.x, at.y);
  await expect.poll(() => lit(page)).toEqual(FROM_TITLE);
  await expect(edge(page, 'user.1', 'email.1')).toHaveCSS('opacity', '0.2');
  await expect(edge(page, 'read.1', 'merge.1').first()).toHaveCSS('opacity', '1');

  await away(page);
  await expect.poll(() => lit(page)).toEqual([]);
  await expect(edge(page, 'user.1', 'email.1')).toHaveCSS('opacity', '1');
});

test('a click selects and keeps the line until Esc, and deleting still works', async ({ page }) => {
  await open(page, 'workflow=bus-plain');
  const at = await spot(page, 'read.1', 'email.1');
  await page.mouse.click(at.x, at.y);
  await away(page);
  await expect(edge(page, 'read.1', 'email.1')).toHaveClass(/selected/);
  await page.waitForTimeout(200);
  expect(await lit(page)).toEqual(FROM_TITLE);

  await page.keyboard.press('Escape');
  await expect.poll(() => lit(page)).toEqual([]);

  // A click on it again follows it again; a click on the empty canvas lets go.
  await page.mouse.click(at.x, at.y);
  await away(page);
  await expect.poll(() => lit(page)).toEqual(FROM_TITLE);
  expect(
    await page.evaluate((at) => document.elementFromPoint(at.x, at.y)?.getAttribute('class'), EMPTY)
  ).toContain('svelte-flow__pane');
  await page.mouse.click(EMPTY.x, EMPTY.y);
  await expect.poll(() => lit(page)).toEqual([]);

  await page.mouse.click(at.x, at.y);
  await page.keyboard.press('Backspace');
  await expect(edge(page, 'read.1', 'email.1')).toHaveCount(0);
});

test('a port that was clicked once does not stop following', async ({ page }) => {
  await open(page, 'workflow=bus-plain');
  await page
    .locator('.svelte-flow__node[data-id="tags.1"] .svelte-flow__handle.source')
    .first()
    .click();
  const at = await spot(page, 'read.1', 'email.1');
  await page.mouse.move(at.x, at.y);
  await expect.poll(() => lit(page)).toEqual(FROM_TITLE);
});

test('Esc in a field elsewhere on the page keeps the line', async ({ page }) => {
  await open(page, 'workflow=bus-plain&mode=readonly');
  const at = await spot(page, 'read.1', 'email.1');
  await page.mouse.click(at.x, at.y);
  await away(page);
  await page.evaluate(() => {
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  expect(await lit(page)).toEqual(FROM_TITLE);
});

test('a read-only canvas keeps a clicked line too', async ({ page }) => {
  await open(page, 'workflow=bus-plain&mode=readonly');
  const at = await spot(page, 'read.1', 'email.1');
  await page.mouse.click(at.x, at.y);
  await away(page);
  await page.waitForTimeout(200);
  expect(await lit(page)).toEqual(FROM_TITLE);
  await page.keyboard.press('Escape');
  await expect.poll(() => lit(page)).toEqual([]);
});

test('a line is followed on every bus that carries it and on plain wires', async ({ page }) => {
  await open(page, 'workflow=bus-shared');
  const at = await spot(page, 'read.1', 'sum.1');
  await page.mouse.move(at.x, at.y);
  await expect.poll(() => lit(page)).toEqual(['Read article to Summarise']);
  await expect(page.getByTestId('bus')).toHaveCount(2);
  for (const bus of await page.getByTestId('bus').all()) {
    await expect(bus.locator('[data-lit]').first()).toBeAttached();
  }
});

test('nothing is followed with another tool, or while something is dragged', async ({ page }) => {
  await open(page, 'workflow=bus-plain');
  const at = await spot(page, 'read.1', 'email.1');
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => lit(page)).toEqual(FROM_TITLE);

  const card = (await page.locator('.svelte-flow__node[data-id="tags.1"]').boundingBox())!;
  await page.mouse.move(card.x + card.width / 2, card.y + 10);
  await page.mouse.down();
  await page.mouse.move(card.x + card.width / 2 + 40, card.y + 40, { steps: 5 });
  expect(await lit(page)).toEqual([]);
  await page.mouse.up();

  await page.locator('[data-canvas-tool="select"]').click();
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(200);
  expect(await lit(page)).toEqual([]);
});

test('Test mode follows a line too', async ({ page }) => {
  await open(page, 'workflow=bus-plain&editorMode=test');
  const at = await spot(page, 'read.1', 'email.1');
  await page.mouse.move(at.x, at.y);
  await expect.poll(() => lit(page)).toEqual(FROM_TITLE);
});
