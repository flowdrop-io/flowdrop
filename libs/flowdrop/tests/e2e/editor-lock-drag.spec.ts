/**
 * E2E Test: a lock that arrives while a card is dragged. The store refuses the
 * move, so the canvas does not show it either, then or after unlocking.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { box, card, cardGrip, grab, openLanes, saved, still } from './helpers/lane-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

const setLock = (page: Page, on: boolean) =>
  page.evaluate(
    (value) => (window as unknown as { __setLock: (on: boolean) => void }).__setLock(value),
    on
  );

test('a card dropped on a locked canvas goes back, and stays back', async ({ page }) => {
  await openLanes(page);
  const before = await saved(page);
  const from = await box(card(page, 'take.1'));

  await grab(page, await cardGrip(page, 'take.1'), 120, 220);
  await setLock(page, true);
  await expect(page.getByTestId('lock-banner')).toBeVisible();
  await page.mouse.up();
  await setLock(page, false);
  await expect(page.getByTestId('lock-banner')).toHaveCount(0);
  await still(page);

  await expect.poll(async () => (await box(card(page, 'take.1'))).x).toBeCloseTo(from.x, 0);
  await expect(page.getByTestId('swimlane-from')).toHaveCount(0);
  expect((await saved(page)).nodes).toEqual(before.nodes);
});
