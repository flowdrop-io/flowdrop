/**
 * E2E Test: a card drag that ends without a drop leaves nothing behind, and the
 * cards are where they are saved.
 */

import { test, expect } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import {
  box,
  card,
  cardGrip,
  grab,
  openLanes,
  position,
  saved,
  still
} from './helpers/lane-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 }, hasTouch: true });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

/** No outline, lit lane or words at the pointer. */
async function expectNoDragLeft(page: Page): Promise<void> {
  await expect(page.getByTestId('swimlane-from')).toHaveCount(0);
  await expect(page.getByTestId('swimlane-lit')).toHaveCount(0);
  await expect(page.getByText(/^Into |^Out of the lanes$/)).toHaveCount(0);
}

test('an undo that takes the dragged card away leaves nothing behind', async ({ page }) => {
  await openLanes(page);
  const before = await saved(page);
  await page.getByRole('button', { name: 'Console' }).click();
  const input = page.locator('.console-input__field');
  await input.fill('duplicate mail.1');
  await input.press('Enter');
  const copy = page.locator('.svelte-flow__node').last();
  await expect(page.locator('.svelte-flow__node')).toHaveCount(before.nodes.length + 1);
  await page.getByRole('button', { name: 'Console' }).click();
  await page
    .getByRole('button', { name: /fit view/i })
    .first()
    .click();
  await still(page);
  const found = await box(copy);
  await grab(page, { x: found.x + found.width / 2, y: found.y + 12 }, 0, -200);
  await expect(page.getByTestId('swimlane-from')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.svelte-flow__node')).toHaveCount(before.nodes.length);
  await page.mouse.move(700, 300, { steps: 4 });
  await page.mouse.up();

  await expectNoDragLeft(page);
  expect((await saved(page)).nodes).toEqual(before.nodes);
});

test('an undo of something else during a drag leaves nothing behind after the drop', async ({
  page
}) => {
  await openLanes(page);
  const before = await saved(page);
  await card(page, 'pick.1').click({ position: { x: 100, y: 12 } });
  await page.keyboard.press('ArrowRight');
  await grab(page, await cardGrip(page, 'take.1'), 0, 220);
  await page.keyboard.press('ControlOrMeta+z');
  await page.mouse.up();

  await expectNoDragLeft(page);
  const after = await saved(page);
  expect(position(after, 'pick.1')).toEqual(position(before, 'pick.1'));
});

/** Drag a card and end the drag with a second finger. */
async function giveUpByASecondFinger(page: Page, context: BrowserContext): Promise<void> {
  const touch = await context.newCDPSession(page);
  const from = await cardGrip(page, 'take.1');
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id }))
    });

  await send('touchStart', [[from.x, from.y]]);
  for (let dy = 20; dy <= 120; dy += 20) await send('touchMove', [[from.x, from.y + dy]]);
  await expect(page.getByTestId('swimlane-from')).toBeVisible();
  const second: [number, number] = [from.x + 500, from.y + 300];
  await send('touchStart', [[from.x, from.y + 120], second]);
  await send('touchMove', [[from.x, from.y + 140], second]);
  await send('touchEnd', []);
}

test('a second finger ends a card drag: nothing stays, nothing moved', async ({
  page,
  context
}) => {
  await openLanes(page);
  const before = await saved(page);
  const was = await box(card(page, 'take.1'));
  await giveUpByASecondFinger(page, context);

  await expectNoDragLeft(page);
  await expect.poll(async () => (await box(card(page, 'take.1'))).y).toBeCloseTo(was.y, 0);
  expect(position(await saved(page), 'take.1')).toEqual(position(before, 'take.1'));
});

test('the drag after one that was given up moves the card to its new lane', async ({
  page,
  context
}) => {
  await openLanes(page);
  await giveUpByASecondFinger(page, context);
  await expectNoDragLeft(page);
  await still(page);
  // No sooner than a person could: the canvas ignores a press right after a drag.
  await page.waitForTimeout(500);

  await grab(page, await cardGrip(page, 'take.1'), 0, 220);
  await expect(page.getByText(/^Into /)).toBeVisible();
  const into = (await page.getByText(/^Into /).textContent())!.trim().slice('Into '.length);
  await page.mouse.up();

  await expectNoDragLeft(page);
  const lane = Object.values((await saved(page)).metadata.swimlanes!)
    .flatMap((set) => set.lanes)
    .find((entry) => entry.nodes.includes('take.1'));
  expect(lane?.label).toBe(into);
});

test('a second finger while the canvas pans by itself leaves no outline', async ({
  page,
  context
}) => {
  await openLanes(page);
  const touch = await context.newCDPSession(page);
  const from = await cardGrip(page, 'take.1');
  const canvas = await box(page.locator('.svelte-flow'));
  // At the lower edge the canvas pans for as long as the finger rests there.
  const edge = { x: from.x, y: canvas.y + canvas.height - 5, id: 0 };
  const second = { x: from.x + 400, y: from.y + 100, id: 1 };
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: (typeof edge)[]) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints });

  await send('touchStart', { ...edge, y: from.y });
  for (let step = 1; step <= 6; step++) {
    await send('touchMove', { ...edge, y: from.y + ((edge.y - from.y) * step) / 6 });
  }
  await expect(page.getByTestId('swimlane-from')).toBeVisible();
  await send('touchStart', edge, second);
  await send('touchMove', { ...edge, x: edge.x + 2 }, { ...second, y: second.y + 2 });
  // The second finger goes first, then the one on the card.
  await send('touchEnd', second);
  await send('touchEnd');
  // The canvas still pans; what it says of the drag must not bring it back.
  await page.waitForTimeout(500);

  await expectNoDragLeft(page);
});
