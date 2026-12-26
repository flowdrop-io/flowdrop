/**
 * E2E Test: drawn lanes on the canvas. A picture behind the cards that never
 * takes the pointer, whose names stay in view.
 */

import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { echoSaves, save } from './helpers/bus-helpers';

const sets = (page: Page) => page.getByTestId('swimlanes');
const lanes = (page: Page) => page.getByTestId('swimlane');
const tags = (page: Page) => page.getByTestId('swimlane-tag');
const card = (page: Page, id: string) => page.locator(`.svelte-flow__node[data-id="${id}"]`);
const saveButton = (page: Page) => page.getByRole('button', { name: /^Save/ });

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/test/editor?workflow=swimlanes${query}`);
  await expect(card(page, 'take.1')).toBeVisible();
  await expect(sets(page)).toHaveCount(2);
  // The cards are on their lanes once they are measured.
  await expect(page.getByRole('group', { name: 'Finance and accounting, 1 step' })).toBeAttached();
}

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

/** Drag the empty canvas by `dx`, `dy`, starting right of every lane. */
async function pan(page: Page, dx: number, dy: number): Promise<void> {
  const canvas = await box(page.locator('.svelte-flow'));
  const x = canvas.x + canvas.width - 30;
  const y = canvas.y + canvas.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await echoSaves(page);
});

for (const [name, query] of [
  ['edit', ''],
  ['a locked editor', '&lock=1'],
  ['a read-only editor', '&mode=readonly'],
  ['Test mode', '&editorMode=test']
]) {
  test(`the lanes are drawn in ${name}`, async ({ page }) => {
    await page.goto(`/test/editor?workflow=swimlanes${query}`);
    await expect(sets(page)).toHaveCount(2);
    await expect(lanes(page)).toHaveCount(4);
    await expect(page.getByRole('group', { name: 'Order handling' })).toBeAttached();
    await expect(tags(page)).toHaveCount(0);
  });
}

test('a load with a card on another lane puts it there and stays clean', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('group', { name: 'Sales, 1 step' })).toBeAttached();
  await expect(saveButton(page)).toHaveAttribute('aria-label', 'Save');
  await page.keyboard.press('ControlOrMeta+z');
  const saved = (await save(page)) as unknown as {
    metadata: { swimlanes: { order: { lanes: Array<{ nodes: string[] }> } } };
  };
  expect(saved.metadata.swimlanes.order.lanes.map((lane) => lane.nodes)).toEqual([
    ['take.1'],
    ['pick.1', 'pack.1'],
    ['invoice.1']
  ]);
});

test('clicks and card drags go through the lanes', async ({ page }) => {
  await open(page);
  const lane = await box(lanes(page).first());
  const onTop = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.classList.contains('svelte-flow__pane'),
    // The surface, clear of the name strip and the cards.
    [lane.x + lane.width * 0.6, lane.y + 10]
  );
  expect(onTop).toBe(true);

  const before = await box(card(page, 'take.1'));
  await page.mouse.move(before.x + before.width / 2, before.y + 10);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 60, before.y + 30, { steps: 8 });
  await page.mouse.up();
  expect((await box(card(page, 'take.1'))).x).toBeGreaterThan(before.x + 30);
  await expect(card(page, 'take.1')).toHaveClass(/selected/);

  // The canvas ignores a click within some milliseconds of a drop, with or
  // without lanes; a person's next click is later than that.
  await page.waitForTimeout(200);
  await page.mouse.click(lane.x + lane.width * 0.6, lane.y + 10);
  await expect(card(page, 'take.1')).not.toHaveClass(/selected/);
});

test('the names stay in view after a pan', async ({ page }) => {
  await open(page);
  await expect(tags(page)).toHaveCount(0);
  await pan(page, -500, 0);
  await expect(tags(page).filter({ hasText: 'Warehouse' })).toBeVisible();
  await expect(tags(page).filter({ hasText: 'Order handling' })).toBeVisible();
  const toolbox = await box(page.getByTestId('canvas-toolbox'));
  const lane = await box(page.getByRole('group', { name: /^Warehouse/ }));
  const tag = await box(tags(page).filter({ hasText: 'Warehouse' }));
  expect(tag.x).toBeGreaterThanOrEqual(toolbox.x + toolbox.width);
  expect(tag.x + tag.width).toBeLessThanOrEqual(lane.x + lane.width);
  expect(tag.y).toBeGreaterThanOrEqual(lane.y);
  expect(tag.y + tag.height).toBeLessThanOrEqual(lane.y + lane.height);

  await pan(page, 500, 0);
  await expect(tags(page)).toHaveCount(0);
});

test('the title stays in view when its bar is above the canvas', async ({ page }) => {
  await open(page);
  const bar = await box(sets(page).filter({ hasText: 'Order handling' }));
  const canvas = await box(page.locator('.svelte-flow'));
  await pan(page, 0, canvas.y - bar.y - 120);
  const title = tags(page).filter({ hasText: 'Order handling' });
  await expect(title).toBeVisible();
  expect((await box(title)).y).toBeGreaterThanOrEqual(canvas.y);
  await expect(tags(page)).toHaveCount(1);
});

test('fit view covers the lanes', async ({ page }) => {
  await open(page);
  await pan(page, -700, -300);
  await page.getByRole('button', { name: 'fit view' }).click();
  const canvas = await box(page.locator('.svelte-flow'));
  await expect(async () => {
    for (const set of await sets(page).all()) {
      const found = await box(set);
      expect(found.x).toBeGreaterThanOrEqual(canvas.x);
      expect(found.y).toBeGreaterThanOrEqual(canvas.y);
      expect(found.x + found.width).toBeLessThanOrEqual(canvas.x + canvas.width);
      expect(found.y + found.height).toBeLessThanOrEqual(canvas.y + canvas.height);
    }
  }).toPass();
});

test('a title bar in view beside the toolbar keeps its own name', async ({ page }) => {
  await open(page);
  // Up to the top of the canvas, clear of the toolbar's right end.
  const toolbar = await box(page.locator('.flowdrop-canvas-toolbar'));
  const set = await box(page.locator('[data-set="order"]'));
  expect(set.x).toBeGreaterThan(toolbar.x + toolbar.width);
  await pan(page, 0, toolbar.y + 4 - set.y);
  await expect.poll(async () => (await box(sets(page).first())).y).toBeLessThan(toolbar.y + 16);
  await expect(tags(page)).toHaveCount(0);
});
