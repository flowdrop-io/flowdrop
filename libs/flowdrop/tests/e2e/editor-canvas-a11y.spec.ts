/**
 * E2E Test: drawn lanes and the bus for screen readers, small targets, and
 * without a drag or a keyboard.
 */

import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { gotoEditor, setupEditorApiMocks } from './helpers/editor-helpers';
import {
  box,
  laneName,
  lanes,
  openLanes,
  saved,
  sets,
  shape,
  title,
  undo,
  zoomOf
} from './helpers/lane-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

const said = (page: Page) => page.locator('.fd-swimlane-said');
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });

async function openBus(page: Page): Promise<void> {
  await gotoEditor(page, 'bus');
  await expect(page.getByTestId('bus-name')).toBeVisible();
}

/** Whether a point on screen belongs to an element. */
function hits(target: Locator, x: number, y: number): Promise<boolean> {
  return target.evaluate(
    (element, [px, py]) => element.contains(document.elementFromPoint(px, py)),
    [x, y]
  );
}

test('the names, line names and counts are read once', async ({ page }) => {
  await openLanes(page);
  for (const copy of await page.locator('.fd-swimlanes__name, .fd-swimlanes__text').all()) {
    await expect(copy).toHaveAttribute('aria-hidden', 'true');
  }
  await openBus(page);
  await expect(page.getByTestId('bus-line-name').first()).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByTestId('bus-count').first()).toBeVisible();
  for (const count of await page.locator('.fd-bus__count').all()) {
    await expect(count).toHaveAttribute('aria-hidden', 'true');
  }
});

test('the bus name and the lines button take a press over 24 px', async ({ page }) => {
  await openBus(page);
  expect(await zoomOf(page)).toBeLessThan(1);
  const name = page.getByTestId('bus-name');
  const at = await box(name);
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  expect(await hits(name, x, y - 11.5)).toBe(true);
  expect(await hits(name, x, y + 11.5)).toBe(true);

  const button = page.locator('.fd-bus__lines button').first();
  const found = await box(button);
  // Downwards only: above it runs the cable.
  expect(await hits(button, found.x + found.width / 2, found.y + 23.5)).toBe(true);
  expect(await hits(button, found.x + found.width / 2, found.y - 2)).toBe(false);
});

test('the menu sizes a lane one step, as the keys do', async ({ page }) => {
  await openLanes(page);
  const before = shape(await saved(page));
  await laneName(page, 'Warehouse').focus();
  await page.keyboard.press('Enter');
  await item(page, 'Taller').click();
  const taller = shape(await saved(page));
  expect(taller.lanes[1][1]).toBe(Number(before.lanes[1][1]) + 20);
  await expect(said(page)).toHaveText(`Warehouse is ${taller.lanes[1][1]} high.`);
  await undo(page);
  expect(shape(await saved(page))).toEqual(before);

  // Down to the smallest the card allows, where the entry has nothing to do.
  await laneName(page, 'Warehouse').focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowUp');
  await expect(said(page)).toHaveText('Cannot go further.');
  await page.keyboard.press('Enter');
  await expect(item(page, 'Shorter')).toHaveAttribute('aria-disabled', 'true');
});

test('the menu of a set makes it longer and shorter', async ({ page }) => {
  await openLanes(page);
  const before = shape(await saved(page));
  await title(page, 'Order handling').focus();
  await page.keyboard.press('Enter');
  await item(page, 'Longer').click();
  const longer = shape(await saved(page));
  expect(longer.length).toBe(before.length + 20);
  await expect(said(page)).toHaveText(`The lanes are ${longer.length} long.`);
  await title(page, 'Order handling').focus();
  await page.keyboard.press('Enter');
  await item(page, 'Shorter').click();
  expect(shape(await saved(page))).toEqual(before);
  await undo(page);
  expect(shape(await saved(page))).toEqual(longer);
});

test('lanes are drawn with two clicks', async ({ page }) => {
  await openLanes(page);
  const tool = page.getByRole('button', { name: 'Lanes', exact: true });
  await tool.click();
  // Clear of both sets.
  const corner = await box(page.locator('[data-set="order"]'));
  const zoom = await zoomOf(page);
  const from = { x: corner.x + corner.width + 40 * zoom, y: corner.y };
  const to = { x: from.x + 240 * zoom, y: from.y + 200 * zoom };
  await page.mouse.click(from.x, from.y);
  await expect(page.getByRole('tooltip')).toHaveText('Click the other corner');
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await expect(page.getByTestId('lane-pen-box')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('lane-pen-box')).toHaveCount(0);
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(from.x, from.y);
  await page.mouse.click(to.x, to.y);
  await expect(sets(page)).toHaveCount(3);
  await expect(tool).toHaveAttribute('aria-pressed', 'false');
});

test('each menu is named after what it is for', async ({ page }) => {
  await openLanes(page);
  await laneName(page, 'Warehouse').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toHaveAccessibleName('Warehouse');
  await page.keyboard.press('Escape');
  await title(page, 'Order handling').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toHaveAccessibleName('Order handling');
  await openBus(page);
  await page.getByTestId('bus-name').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toHaveAccessibleName('Article fields');
});

test('far out, a lane or set with the keyboard shows its name', async ({ page }) => {
  await openLanes(page);
  const out = page.getByRole('button', { name: 'zoom out' });
  await expect(async () => {
    await out.click();
    expect(await zoomOf(page)).toBeLessThan(0.45);
  }).toPass();
  const name = lanes(page).nth(1).locator('.fd-swimlanes__name');
  await expect(name).toBeHidden();
  await laneName(page, 'Sales').focus();
  await page.keyboard.press('Tab');
  await expect(laneName(page, 'Warehouse')).toBeFocused();
  await expect(name).toBeVisible();
  // At its size on screen, not the view's.
  expect((await box(name)).height).toBeGreaterThan(12);

  const heading = page.locator('[data-set="order"] .fd-swimlanes__text');
  await title(page, 'Order handling').focus();
  await expect(heading).toBeVisible();
  expect((await box(heading)).height).toBeGreaterThan(12);
});

test('axe finds nothing in the lanes and the bus', async ({ page }) => {
  await openLanes(page);
  const lanesFound = await new AxeBuilder({ page }).include('[data-testid="swimlanes"]').analyze();
  expect(lanesFound.violations).toEqual([]);
  await openBus(page);
  const busFound = await new AxeBuilder({ page })
    .include('.fd-bus__name')
    .include('.fd-bus__lines')
    .include('[data-testid="bus-line-name"]')
    .analyze();
  expect(busFound.violations).toEqual([]);
});
