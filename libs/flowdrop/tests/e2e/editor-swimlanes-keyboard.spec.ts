/**
 * E2E Test: editing drawn lanes from the keyboard.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { setupEditorApiMocks } from './helpers/editor-helpers';
import { card, listed, openLanes, position, saved, undo, wires } from './helpers/lane-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

const said = (page: Page) => page.locator('.fd-swimlane-said');

/** Select a card from the keyboard. */
async function choose(page: Page, id: string): Promise<void> {
  await card(page, id).focus();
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
    await page.getByRole('menuitemradio', { name: 'Order handling: Warehouse' }).focus();
    await page.keyboard.press('Enter');
    await expect(said(page)).toHaveText('Moved to Warehouse.');
    expect(listed(await saved(page)).warehouse).toContain('take.1');
    await undo(page);
    expect(listed(await saved(page)).sales).toEqual(['take.1']);
  });
});
