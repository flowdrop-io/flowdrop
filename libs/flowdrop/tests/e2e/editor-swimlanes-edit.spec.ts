/**
 * E2E Test: editing drawn lanes with the pointer.
 */

import { test, expect } from '@playwright/test';
import {
  card,
  cardGrip,
  grab,
  listed,
  openLanes,
  position,
  saved,
  undo,
  wires,
  box,
  boxSelect,
  pick
} from './helpers/lane-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

test.describe('cards', () => {
  test('a drag into another lane says so, moves the card there and is one undo step', async ({
    page
  }) => {
    await openLanes(page);
    const before = await saved(page);
    await grab(page, await cardGrip(page, 'take.1'), 0, 400);
    await expect(page.getByRole('tooltip')).toHaveText('Into Finance and accounting');
    await expect(page.getByTestId('swimlane-lit')).toBeVisible();
    await expect(page.getByTestId('swimlane-from')).toBeVisible();
    await page.mouse.up();
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await expect(page.getByTestId('swimlane-from')).toHaveCount(0);

    const after = await saved(page);
    expect(listed(after).finance).toEqual(['invoice.1', 'take.1']);
    expect(listed(after).sales).toEqual([]);
    expect(wires(after)).toEqual(wires(before));

    await undo(page);
    const undone = await saved(page);
    expect(listed(undone)).toEqual(listed(before));
    expect(position(undone, 'take.1')).toEqual(position(before, 'take.1'));
  });

  test('a drag inside its lane says nothing', async ({ page }) => {
    await openLanes(page);
    await grab(page, await cardGrip(page, 'take.1'), 120, 20);
    await expect(page.getByTestId('swimlane-from')).toBeVisible();
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await expect(page.getByTestId('swimlane-lit')).toHaveCount(0);
    await page.mouse.up();
    expect(listed(await saved(page)).sales).toEqual(['take.1']);
  });

  test('a drag to the empty canvas takes it out', async ({ page }) => {
    await openLanes(page);
    await grab(page, await cardGrip(page, 'pack.1'), 500, 0);
    await expect(page.getByRole('tooltip')).toHaveText('Out of the lanes');
    await page.mouse.up();
    expect(listed(await saved(page)).warehouse).toEqual(['pick.1']);
  });

  test('a card dropped on another goes to a free place and its lane grows', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    const under = position(before, 'pick.1');
    const take = position(before, 'take.1');
    await grab(page, await cardGrip(page, 'take.1'), under.x - take.x, under.y - take.y);
    await page.mouse.up();
    const after = await saved(page);
    expect(listed(after).warehouse).toEqual(['pick.1', 'pack.1', 'take.1']);
    const [a, b] = [await box(card(page, 'take.1')), await box(card(page, 'pick.1'))];
    expect(a.y >= b.y + b.height || b.y >= a.y + a.height).toBe(true);
    expect(after.metadata.swimlanes!.order.lanes[1].size).toBeGreaterThan(200);
    await undo(page);
    expect((await saved(page)).metadata.swimlanes!.order.lanes[1].size).toBe(200);
  });

  test('a selection moves as one and keeps its arrangement', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await pick(page, 'pick.1', 'pack.1');
    await grab(page, await cardGrip(page, 'pick.1'), 0, 200);
    await expect(page.getByRole('tooltip')).toHaveText('Into Finance and accounting');
    await page.mouse.up();
    const after = await saved(page);
    expect(listed(after).finance).toEqual(['invoice.1', 'pick.1', 'pack.1']);
    expect(position(after, 'pack.1').x - position(after, 'pick.1').x).toBe(
      position(before, 'pack.1').x - position(before, 'pick.1').x
    );
    await undo(page);
    expect(listed(await saved(page))).toEqual(listed(before));
  });

  test('a box selection is dragged into another lane', async ({ page }) => {
    await openLanes(page);
    await boxSelect(page, 'pick.1', 'pack.1');
    const wrapper = await box(page.locator('.svelte-flow__selection-wrapper'));
    await grab(page, { x: wrapper.x + wrapper.width / 2, y: wrapper.y + 6 }, 0, 200);
    await page.mouse.up();
    expect(listed(await saved(page)).finance).toEqual(['invoice.1', 'pick.1', 'pack.1']);
  });

  test('the menu moves a card and takes it out', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await card(page, 'take.1').click({ button: 'right', position: { x: 100, y: 12 } });
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitemradio', { name: 'Order handling: Sales' })).toBeChecked();
    await menu.getByRole('menuitemradio', { name: 'Order handling: Warehouse' }).click();
    expect(listed(await saved(page)).warehouse).toEqual(['pick.1', 'pack.1', 'take.1']);
    await undo(page);
    expect(listed(await saved(page))).toEqual(listed(before));

    await card(page, 'take.1').click({ button: 'right', position: { x: 100, y: 12 } });
    await menu.getByRole('menuitem', { name: 'Take out of the lanes' }).click();
    const out = await saved(page);
    expect(listed(out).sales).toEqual([]);
    expect(wires(out)).toEqual(wires(before));
  });

  test('the menu of a selection moves every card', async ({ page }) => {
    await openLanes(page);
    await boxSelect(page, 'pick.1', 'pack.1');
    await page.locator('.svelte-flow__selection-wrapper').click({ button: 'right' });
    await page.getByRole('menuitemradio', { name: 'Order handling: Sales' }).click();
    expect(listed(await saved(page)).sales).toEqual(['take.1', 'pick.1', 'pack.1']);
  });

  test('a copy joins the lane it lands on, in one step', async ({ page }) => {
    await openLanes(page);
    await card(page, 'take.1').click({ button: 'right', position: { x: 100, y: 12 } });
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(page.locator('.svelte-flow__node')).toHaveCount(6);
    await expect
      .poll(async () => (await page.getByRole('group', { name: 'Sales, 2 steps' }).count()) === 1)
      .toBe(true);
    await undo(page);
    await expect(page.locator('.svelte-flow__node')).toHaveCount(5);
    await expect(page.getByRole('group', { name: 'Sales, 1 step' })).toBeAttached();
  });

  for (const way of ['clicked', 'dragged'] as const) {
    test(`a step ${way} from the sidebar joins its lane, in one step`, async ({ page }) => {
      await openLanes(page);
      await page.locator('.flowdrop-details', { hasText: 'Processing' }).locator('summary').click();
      const item = page.locator('.flowdrop-node-item:visible').first();
      if (way === 'clicked') {
        // Right of the selected card, so in its lane.
        await card(page, 'take.1').click({ position: { x: 100, y: 12 } });
        await item.click();
      } else {
        const lane = await box(page.getByRole('group', { name: /^Sales/ }));
        const pane = await box(page.locator('.svelte-flow__pane'));
        await item.dragTo(page.locator('.svelte-flow__pane'), {
          targetPosition: { x: lane.x - pane.x + lane.width * 0.7, y: lane.y - pane.y + 20 }
        });
      }
      await expect(page.getByRole('group', { name: 'Sales, 2 steps' })).toBeAttached();
      await undo(page);
      await expect(page.locator('.svelte-flow__node')).toHaveCount(5);
      await expect(page.getByRole('group', { name: 'Sales, 1 step' })).toBeAttached();
    });
  }

  test('a new caption joins the lane when it is saved', async ({ page }) => {
    await openLanes(page, '&caption=1');
    const lane = await box(page.getByRole('group', { name: /^Sales/ }));
    await page.mouse.click(lane.x + lane.width * 0.7, lane.y + 20, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Add caption' }).click();
    await page.keyboard.type('Orders');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('group', { name: 'Sales, 2 steps' })).toBeAttached();
    await undo(page);
    await expect(page.locator('.svelte-flow__node')).toHaveCount(5);
  });

  test('a locked or read-only canvas has no lane entries', async ({ page }) => {
    await openLanes(page, '&editorMode=test');
    await card(page, 'take.1').click({ button: 'right', position: { x: 100, y: 12 } });
    await expect(page.getByRole('menuitemradio')).toHaveCount(0);
  });
});
