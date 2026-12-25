/**
 * E2E Test: the drawn bus on the canvas.
 *
 * `?workflow=bus` has a bus with four line sources on three cards and one on
 * the Summarise node, a merge node plugged in by one cable, two taps into Send
 * email, a result taken off again by Save article, and two plain wires.
 */

import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';
import { stubRuns } from './helpers/runs-stub';

/** Edges of the workflow, and the two of them the bus does not draw. */
const EDGES = 9;
const PLAIN = 2;

const wire = (page: Page, handle: string): Locator =>
  page.locator(`[data-testid="bus-wire"][data-for="${handle}"]`);
const edges = (page: Page) => page.locator('.svelte-flow__edge');
const node = (page: Page, id: string) => page.locator(`.svelte-flow__node[data-id="${id}"]`);
const tally = (page: Page) => page.locator('.fd-zoom-status__count');

async function drag(page: Page, id: string, dx: number, dy: number): Promise<void> {
  const box = await node(page, id).boundingBox();
  if (!box) throw new Error(`node ${id} not found`);
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + 20 + dy, { steps: 8 });
  await page.mouse.up();
}

/** The edges of the next save, as the backend gets them. */
async function savedEdges(page: Page): Promise<Array<Record<string, unknown>>> {
  const request = page.waitForRequest(
    (r) => /\/api\/flowdrop\/workflows/.test(r.url()) && ['POST', 'PUT'].includes(r.method())
  );
  await page.locator('.flowdrop-navbar__primary-action', { hasText: 'Save' }).click();
  return (await request).postDataJSON().edges;
}

test.describe('Drawn bus', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
    await page.route('**/api/flowdrop/workflows**', async (route) => {
      if (!['POST', 'PUT'].includes(route.request().method())) return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: route.request().postDataJSON() })
      });
    });
  });

  test('draws the path, its name, a wire for every source and tap, and one cable', async ({
    page
  }) => {
    await gotoEditor(page, 'bus');

    await expect(page.getByTestId('bus-path')).toHaveCount(1);
    await expect(page.getByTestId('bus-name')).toHaveText('Article fields');
    // Five line sources and three taps (email twice, save once).
    await expect(page.getByTestId('bus-wire')).toHaveCount(8);
    await expect(page.getByTestId('bus-cable')).toHaveCount(1);
    await expect(page.getByTestId('bus-count')).toHaveText('4 lines');
    // Named only where the port is called something else.
    await expect(page.getByTestId('bus-line-name')).toHaveText(['author', 'title']);
  });

  test('draws no edge of the bus a second time, and still counts it', async ({ page }) => {
    await gotoEditor(page, 'bus');

    await expect(edges(page)).toHaveCount(PLAIN);
    await expect(tally(page)).toHaveAttribute('aria-label', `7 nodes · ${EDGES} connections`);
  });

  test('a wire starts at its port', async ({ page }) => {
    await gotoEditor(page, 'bus');
    const handle = await page
      .locator('.svelte-flow__handle[data-handleid="read.1-output-title"]')
      .boundingBox();
    const start = await wire(page, 'read.1-output-title').evaluate((path: SVGPathElement) => {
      const point = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!);
      return { x: point.x, y: point.y };
    });

    expect(Math.abs(start.x - (handle!.x + handle!.width / 2))).toBeLessThan(2);
    expect(Math.abs(start.y - (handle!.y + handle!.height / 2))).toBeLessThan(2);
  });

  test('wires follow a card that has one, and only then', async ({ page }) => {
    await gotoEditor(page, 'bus');
    const all = () =>
      page.getByTestId('bus-wire').evaluateAll((paths) => paths.map((p) => p.getAttribute('d')));
    const title = wire(page, 'read.1-output-title');

    const before = await all();
    await drag(page, 'save.1', 0, 40);
    // Save takes a line, so its wire moved.
    await expect.poll(all).not.toEqual(before);

    const d = await title.getAttribute('d');
    await drag(page, 'read.1', 0, 40);
    await expect(title).not.toHaveAttribute('d', d!);
  });

  test('stays off the canvas edges through a connection, a move, a tidy, undo and save', async ({
    page
  }) => {
    await gotoEditor(page, 'bus');

    // A new plain wire.
    const from = await page
      .locator('.svelte-flow__handle[data-handleid="tags.1-output-tags"]')
      .boundingBox();
    const to = await page
      .locator('.svelte-flow__handle[data-handleid="save.1-input-article"]')
      .boundingBox();
    await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
    await page.mouse.down();
    await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect(edges(page)).toHaveCount(PLAIN + 1);

    await drag(page, 'email.1', 30, 30);
    await expect(edges(page)).toHaveCount(PLAIN + 1);

    await page.locator('.svelte-flow__pane').click({ position: { x: 20, y: 200 } });
    await page.keyboard.press('Shift+Alt+T');
    await expect(edges(page)).toHaveCount(PLAIN + 1);

    await page.keyboard.press('ControlOrMeta+z');
    await expect(edges(page)).toHaveCount(PLAIN + 1);

    const saved = await savedEdges(page);
    expect(saved).toHaveLength(EDGES + 1);
    expect(saved.filter((edge) => 'hidden' in edge)).toEqual([]);
  });

  test('deleting a card takes its lines off the bus, and undo brings them back', async ({
    page
  }) => {
    await gotoEditor(page, 'bus');

    await node(page, 'read.1').click({ position: { x: 100, y: 20 } });
    await page.keyboard.press('Backspace');

    await expect(node(page, 'read.1')).toHaveCount(0);
    await expect(wire(page, 'read.1-output-title')).toHaveCount(0);
    await expect(page.getByTestId('bus-count')).toHaveText('2 lines');

    await page.keyboard.press('ControlOrMeta+z');
    await expect(wire(page, 'read.1-output-title')).toHaveCount(1);
    await expect(page.getByTestId('bus-count')).toHaveText('4 lines');
    await expect(edges(page)).toHaveCount(PLAIN);
    const saved = await savedEdges(page);
    expect(saved).toHaveLength(EDGES);
    expect(saved.filter((edge) => 'hidden' in edge)).toEqual([]);
  });

  for (const [name, query] of [
    ['a locked editor', 'lock=1'],
    ['a read-only editor', 'mode=readonly'],
    ['Test mode', 'editorMode=test']
  ]) {
    test(`is drawn in ${name}`, async ({ page }) => {
      await page.goto(`/test/editor?workflow=bus&${query}`);
      await expect(page.getByTestId('bus-wire')).toHaveCount(8);
      await expect(page.getByTestId('bus-cable')).toHaveCount(1);
      await expect(edges(page)).toHaveCount(PLAIN);
    });
  }

  test('heats the wires a run passed', async ({ page }) => {
    await stubRuns(page, [
      {
        id: 1,
        status: 'running',
        createdAt: new Date().toISOString(),
        lastExecuted: null,
        nodes: { 'read.1': 'completed', 'user.1': 'completed', 'email.1': 'running' }
      }
    ]);
    await gotoEditor(page, 'bus');
    await page
      .getByRole('radiogroup', { name: 'Editor mode' })
      .getByRole('radio', { name: 'Test' })
      .click();
    await page.getByTestId('runs-trigger').click();
    await page.getByTestId('run-row').click();

    // The source wire of a line with a passed edge, and the tap; not a line nothing passed.
    await expect(wire(page, 'read.1-output-title')).toHaveAttribute('data-hot', 'true');
    await expect(wire(page, 'email.1-input-subject')).toHaveAttribute('data-hot', 'true');
    await expect(wire(page, 'read.1-output-body')).not.toHaveAttribute('data-hot');
    await expect(page.getByTestId('bus-cable')).not.toHaveAttribute('data-hot');
  });
});
