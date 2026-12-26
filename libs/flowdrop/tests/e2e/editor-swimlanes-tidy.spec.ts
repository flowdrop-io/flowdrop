/**
 * E2E Test: Tidy up and Auto layout with drawn lanes.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  laneName,
  listed,
  openLanes,
  position,
  saved,
  title,
  undo,
  wires,
  type SavedLanes
} from './helpers/lane-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

const toast = (page: Page, text: string) =>
  page.locator('.flowdrop-toast-row').filter({ hasText: text }).last();

const sizes = (document: SavedLanes, setId = 'order') =>
  document.metadata.swimlanes![setId].lanes.map((lane) => lane.size);

/** What is saved: places and lanes. */
const drawing = (document: SavedLanes) => ({
  places: document.nodes.map((node) => node.position),
  lanes: document.metadata.swimlanes
});

/** Every listed card is still where its lane lists it, and no wire changed. */
function expectKept(before: SavedLanes, after: SavedLanes): void {
  expect(listed(after)).toEqual(listed(before));
  expect(listed(after, 'notify')).toEqual(listed(before, 'notify'));
  expect(wires(after)).toEqual(wires(before));
}

for (const [how, start] of [
  ['the broom', (page: Page) => page.getByRole('button', { name: 'Tidy up' }).click()],
  ['Shift+Alt+T', (page: Page) => page.keyboard.press('Shift+Alt+T')]
] as const) {
  test(`${how} tidies the lanes, keeps each card in its lane, and one undo restores`, async ({
    page
  }) => {
    await openLanes(page);
    const before = await saved(page);
    await start(page);
    await expect(toast(page, 'Tidied up')).toContainText('lanes resized');
    const after = await saved(page);
    expectKept(before, after);
    expect(sizes(after)).not.toEqual(sizes(before));

    await undo(page);
    expect(drawing(await saved(page))).toEqual(drawing(before));
  });
}

test('a second tidy up changes nothing', async ({ page }) => {
  await openLanes(page);
  await page.keyboard.press('Shift+Alt+T');
  await expect(toast(page, 'Tidied up')).toBeVisible();
  await page.waitForTimeout(400);
  const once = await saved(page);
  await page.keyboard.press('Shift+Alt+T');
  await expect(toast(page, 'Layout is already tidy')).toBeVisible();
  expect(drawing(await saved(page))).toEqual(drawing(once));
});

test('auto layout places cards and lanes, and Undo in the toast restores both', async ({
  page
}) => {
  await openLanes(page);
  const before = await saved(page);
  const auto = page.getByRole('button', { name: 'Auto layout' });
  await auto.click();
  await expect(toast(page, 'Undo')).toBeVisible();
  const after = await saved(page);
  expectKept(before, after);
  expect(drawing(after)).not.toEqual(drawing(before));
  await undo(page);
  expect(drawing(await saved(page))).toEqual(drawing(before));

  // And the Undo in the toast, pressed while it is there.
  await auto.click();
  await toast(page, 'Undo').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => drawing(await saved(page))).toEqual(drawing(before));
});

test('"Tidy this lane" tidies and shrinks that lane only', async ({ page }) => {
  await openLanes(page);
  const before = await saved(page);
  await laneName(page, 'Sales').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Tidy this lane' }).click();
  await expect(toast(page, 'Tidied up')).toBeVisible();
  const after = await saved(page);
  expectKept(before, after);
  const [sales, warehouse, finance] = sizes(after);
  expect([warehouse, finance]).toEqual(sizes(before).slice(1));
  expect(sales).not.toBe(sizes(before)[0]);
  // The lanes below move up or down with their cards.
  expect(position(after, 'pick.1').x).toBe(position(before, 'pick.1').x);
  expect(position(after, 'pick.1').y - position(before, 'pick.1').y).toBe(sales - sizes(before)[0]);

  await undo(page);
  expect(drawing(await saved(page))).toEqual(drawing(before));
});

test('"Tidy these lanes" tidies the lanes of one set, and no other', async ({ page }) => {
  await openLanes(page);
  const before = await saved(page);
  await title(page, 'Order handling').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Tidy these lanes' }).click();
  await expect(toast(page, 'Tidied up')).toBeVisible();
  const after = await saved(page);
  expectKept(before, after);
  expect(sizes(after)).not.toEqual(sizes(before));
  expect(sizes(after, 'notify')).toEqual(sizes(before, 'notify'));
  expect(position(after, 'mail.1')).toEqual(position(before, 'mail.1'));

  await undo(page);
  expect(drawing(await saved(page))).toEqual(drawing(before));
});
