/**
 * E2E Test: lanes from the command line. What belongs where is said; the editor
 * places the cards.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { laneName, listed, openLanes, saved, wires } from './helpers/lane-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

async function say(page: Page, line: string): Promise<void> {
  const input = page.locator('.console-input__field');
  if (!(await input.isVisible())) await page.getByRole('button', { name: 'Console' }).click();
  await input.fill(line);
  await input.press('Enter');
}

const answer = (page: Page, text: string) => expect(page.getByText(text).last()).toBeVisible();

test('a card put in another lane is moved there, and one undo brings it back', async ({ page }) => {
  await openLanes(page);
  const before = await saved(page);
  await say(page, 'lanes put take.1 in Warehouse');
  await answer(page, 'take.1 is now in "Warehouse".');
  const after = await saved(page);
  expect(listed(after)).not.toEqual(listed(before));
  expect(wires(after)).toEqual(wires(before));

  await say(page, 'undo');
  await expect.poll(async () => listed(await saved(page))).toEqual(listed(before));
});

test('a set said as a whole is drawn, listed, renamed and removed', async ({ page }) => {
  await openLanes(page);
  const before = await saved(page);
  await say(page, 'lanes set "After sales" with "Post": mail.1; "Returns":');
  await answer(page, 'Set "After sales": Post, Returns, with 1 step.');
  await expect(laneName(page, 'Returns')).toBeVisible();

  await say(page, 'lanes rename Returns to Claims');
  await expect(laneName(page, 'Claims')).toBeVisible();
  await say(page, 'lanes');
  await answer(page, '"Claims": no steps');

  await say(page, 'lanes remove After sales');
  await answer(page, 'Removed the lanes of "After sales". The steps stay where they were.');
  await expect(laneName(page, 'Claims')).toHaveCount(0);
  expect(wires(await saved(page))).toEqual(wires(before));
});
