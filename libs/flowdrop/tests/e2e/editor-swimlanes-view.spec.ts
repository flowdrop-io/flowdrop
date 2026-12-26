/**
 * E2E Test: what belongs to the lanes stays in the view and out of the way.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  box,
  cardGrip,
  grab,
  laneName,
  nameInput,
  openLanes,
  still,
  title
} from './helpers/lane-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

/** Pan by dragging the empty canvas. */
async function pan(page: Page, dx: number, dy: number): Promise<void> {
  const from = { x: 1500, y: 250 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
  await page.mouse.up();
  await still(page);
}

const inView = async (page: Page, found: { x: number; y: number; width: number }) => {
  const canvas = await box(page.locator('.svelte-flow'));
  expect(found.x).toBeGreaterThanOrEqual(canvas.x);
  expect(found.x + found.width).toBeLessThanOrEqual(canvas.x + canvas.width);
  expect(found.y).toBeGreaterThanOrEqual(canvas.y);
  expect(found.y).toBeLessThanOrEqual(canvas.y + canvas.height);
};

test('the name field opens in the view when the left edge is panned away', async ({ page }) => {
  await openLanes(page);
  const name = await box(laneName(page, 'Sales'));
  await pan(page, -(name.x + name.width + 80), 0);
  await page.getByTestId('swimlane-tag').filter({ hasText: 'Sales' }).waitFor();
  await laneName(page, 'Sales').evaluate((part: HTMLElement) =>
    part.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
  );
  await expect(nameInput(page)).toBeVisible();
  await inView(page, await box(nameInput(page)));
});

for (const side of ['above', 'below']) {
  test(`the keys reaching "+ Lane" ${side} the view bring it in`, async ({ page }) => {
    await openLanes(page);
    const add = page.getByRole('button', { name: 'Add lane' }).first();
    const found = await box(add);
    await pan(page, 0, side === 'above' ? -(found.y + 200) : 1000 - found.y);
    await title(page, 'Order handling').evaluate((part: HTMLElement) =>
      part.focus({ preventScroll: true })
    );
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      if (await add.evaluate((button) => button === document.activeElement)) break;
    }
    await expect(add).toBeFocused();
    await still(page);
    await inView(page, await box(add));
    // Moved by the viewport, not by the browser scrolling the clipped canvas.
    const scrolled = () =>
      page.locator('.svelte-flow').evaluate((root) => [root.scrollLeft, root.scrollTop]);
    await expect.poll(scrolled).toEqual([0, 0]);
  });
}

test('a long lane name in the drag label stays in the window', async ({ page }) => {
  await openLanes(page);
  await laneName(page, 'Finance and accounting').dblclick();
  await nameInput(page).fill('Finance and accounting '.repeat(8).trim());
  await page.keyboard.press('Enter');
  await still(page);
  await grab(page, await cardGrip(page, 'take.1'), 0, 400);
  const tip = await box(page.getByRole('tooltip', { name: /^Into / }));
  expect(tip.width).toBeLessThanOrEqual(420);
  expect(tip.x).toBeGreaterThanOrEqual(0);
  await page.mouse.up();
});

test.describe('on touch', () => {
  test.use({ hasTouch: true, isMobile: true });

  const shown = (page: Page, set: string) => page.locator(`[data-set="${set}"] .fd-swimlanes__add`);

  test('"+ Lane" shows only for the set last touched', async ({ page }) => {
    await openLanes(page);
    await expect(shown(page, 'order')).toHaveCSS('opacity', '0');
    const sales = await box(laneName(page, 'Sales'));
    await page.touchscreen.tap(sales.x + 10, sales.y + 10);
    await expect(shown(page, 'order')).toHaveCSS('opacity', '1');
    const others = page.locator('[data-set]:not([data-set="order"]) .fd-swimlanes__add');
    await expect(others).toHaveCSS('opacity', '0');
  });
});
