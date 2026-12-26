/**
 * E2E Test: editing drawn lanes from the keyboard.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { setupEditorApiMocks } from './helpers/editor-helpers';
import {
  card,
  laneName,
  listed,
  nameInput,
  openLanes,
  position,
  saved,
  sets,
  shape,
  title,
  undo,
  wires
} from './helpers/lane-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

const said = (page: Page) => page.locator('.fd-swimlane-said');

/** Select a card from the keyboard. */
async function choose(page: Page, id: string): Promise<void> {
  // The canvas is still rendering just after a load, which can drop the focus.
  await expect(async () => {
    await card(page, id).focus();
    await expect(card(page, id)).toBeFocused({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('Enter');
  await expect(card(page, id)).toHaveClass(/selected/);
}

test.describe('cards', () => {
  test('arrows move a card from lane to lane, each press one undo step', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await choose(page, 'take.1');
    await page.keyboard.press('Shift+ArrowDown');
    expect(position(await saved(page), 'take.1').y).toBeGreaterThan(position(before, 'take.1').y);

    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowDown');
    await expect(said(page)).toHaveText('Moved to Warehouse.');
    const after = await saved(page);
    expect(listed(after).warehouse).toContain('take.1');
    expect(after.metadata.swimlanes!.order.lanes[0].size).toBe(200);
    expect(wires(after)).toEqual(wires(before));

    for (let i = 0; i < 4; i++) await undo(page);
    const undone = await saved(page);
    expect(listed(undone)).toEqual(listed(before));
    expect(position(undone, 'take.1')).toEqual(position(before, 'take.1'));
  });

  test('the card menu moves a card with no pointer', async ({ page }) => {
    await openLanes(page);
    await choose(page, 'take.1');
    await page.keyboard.press('Shift+F10');
    await page.getByRole('menuitemradio', { name: 'Warehouse (Order handling)' }).focus();
    await page.keyboard.press('Enter');
    await expect(said(page)).toHaveText('Moved to Warehouse.');
    expect(listed(await saved(page)).warehouse).toContain('take.1');
    await undo(page);
    expect(listed(await saved(page)).sales).toEqual(['take.1']);
  });
});

test.describe('lanes', () => {
  test('the names and titles are tab stops in order', async ({ page }) => {
    await openLanes(page);
    await title(page, 'Order handling').focus();
    for (const name of ['Sales', 'Warehouse', 'Finance and accounting']) {
      await page.keyboard.press('Tab');
      await expect(laneName(page, name)).toBeFocused();
    }
  });

  test('arrows on a title move the set, refused over another', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await title(page, 'Order handling').focus();
    await page.keyboard.press('ArrowUp');
    await expect(said(page)).toHaveText('Lanes moved.');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(title(page, 'Order handling')).toBeFocused();
    const after = await saved(page);
    expect(shape(after).at).toEqual([100, -20]);
    expect(position(after, 'take.1').x - position(before, 'take.1').x).toBe(100);
    expect(wires(after)).toEqual(wires(before));
    await undo(page);
    await undo(page);
    expect(shape(await saved(page))).toEqual(shape(before));

    await title(page, 'Order handling').focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
    await expect(said(page)).toHaveText('Lanes cannot overlap');
  });

  test('F2, Alt and Shift with arrows on a name', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await laneName(page, 'Sales').focus();
    await page.keyboard.press('F2');
    await page.keyboard.type('Orders');
    await page.keyboard.press('Enter');
    await expect(laneName(page, 'Orders')).toBeFocused();
    await expect(said(page)).toHaveText('Renamed to Orders.');

    await page.keyboard.press('Alt+ArrowDown');
    await expect(said(page)).toHaveText('Orders is now lane 2 of 3.');
    await expect(laneName(page, 'Orders')).toBeFocused();
    await page.keyboard.press('Shift+ArrowDown');
    await expect(said(page)).toHaveText('Orders is 220 high.');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(said(page)).toHaveText('The lanes are 1120 long.');
    const after = await saved(page);
    expect(shape(after).lanes[1]).toEqual(['Orders', 220]);
    expect(shape(after).length).toBe(1120);
    expect(wires(after)).toEqual(wires(before));
    for (let i = 0; i < 4; i++) await undo(page);
    expect(shape(await saved(page))).toEqual(shape(before));
  });

  test('Delete removes a lane, then the set', async ({ page }) => {
    await openLanes(page);
    await laneName(page, 'Warehouse').focus();
    await page.keyboard.press('Delete');
    await expect(said(page)).toHaveText('Lane removed. The steps stay.');
    expect(shape(await saved(page)).lanes).toHaveLength(2);
    await undo(page);
    await title(page, 'Order handling').focus();
    await page.keyboard.press('Delete');
    await expect(sets(page)).toHaveCount(1);
    await expect(page.locator('.svelte-flow__node')).toHaveCount(5);
    await undo(page);
    await expect(sets(page)).toHaveCount(2);
  });

  test('Shift+F10 opens the menu, and Escape gives the focus back', async ({ page }) => {
    await openLanes(page);
    await laneName(page, 'Sales').focus();
    await page.keyboard.press('Shift+F10');
    await expect(page.getByRole('menuitem', { name: 'Add lane below' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(laneName(page, 'Sales')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Add lane below' }).focus();
    await page.keyboard.press('Enter');
    await expect(nameInput(page)).toBeFocused();
    await page.keyboard.type('Support');
    await page.keyboard.press('Enter');
    expect(shape(await saved(page)).lanes[1]).toEqual(['Support', 100]);
  });

  test('the Lanes tool draws with keys only', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await page.getByRole('button', { name: 'Lanes', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('lane-pen')).toBeFocused();
    const cursor = page.getByTestId('lane-cursor');
    // To the right of both sets.
    for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowRight');
    const x = Number(await cursor.getAttribute('data-x'));
    for (let i = x; i < 1300; i += 100) await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Enter');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
    for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowDown');
    await expect(said(page)).toHaveText('300 by 200, 0 steps.');
    await page.keyboard.press('Enter');
    await expect(nameInput(page)).toBeFocused();
    await page.keyboard.press('Enter');
    expect(Object.keys((await saved(page)).metadata.swimlanes!)).toHaveLength(3);
    await undo(page);
    await undo(page);
    expect(Object.keys((await saved(page)).metadata.swimlanes!)).toEqual(
      Object.keys(before.metadata.swimlanes!)
    );
  });
});
