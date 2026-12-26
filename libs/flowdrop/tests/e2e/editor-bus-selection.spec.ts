/**
 * E2E Test: a wire a bus draws is never selected on the canvas, so Backspace
 * cannot delete what nobody sees is selected.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { echoSaves, save } from './helpers/bus-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';
import { boxSelect, card, still, undo } from './helpers/lane-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
  await echoSaves(page);
  page.on('dialog', (dialog) => void dialog.accept());
});

const selectedWires = (page: Page) => page.locator('.svelte-flow__edge.selected');
const view = (page: Page, name: 'Show plain wires' | 'Show buses') =>
  page.getByRole('button', { name, exact: true }).click();
const edgeIds = async (page: Page) => (await save(page)).edges.map((edge) => edge.id).sort();

async function open(page: Page): Promise<string[]> {
  await page.goto('/test/editor?workflow=bus');
  await expect(card(page, 'email.1')).toBeVisible();
  await still(page);
  return edgeIds(page);
}

/** Click the empty canvas, which drops the selection. */
async function clickPane(page: Page): Promise<void> {
  const spot = await page.evaluate(() => {
    const rect = document.querySelector('.svelte-flow')!.getBoundingClientRect();
    for (let y = rect.y + 80; y < rect.bottom - 80; y += 20) {
      for (let x = rect.x + 90; x < rect.right - 100; x += 20) {
        if (document.elementFromPoint(x, y)?.classList.contains('svelte-flow__pane')) {
          return { x, y };
        }
      }
    }
  });
  await page.mouse.click(spot!.x, spot!.y);
  await expect(page.locator('.svelte-flow__node.selected')).toHaveCount(0);
}

/** Press Backspace with the keyboard on nothing in particular. */
async function backspace(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
}

async function selectWire(page: Page): Promise<void> {
  await view(page, 'Show plain wires');
  await page.locator('.svelte-flow__edge[data-id="user.1-author-email.1-to"]').focus();
  await page.keyboard.press('Enter');
  await expect(selectedWires(page)).toHaveCount(1);
}

test('a wire selected in the plain view is let go of when its bus draws it', async ({ page }) => {
  const before = await open(page);
  await selectWire(page);
  await view(page, 'Show buses');
  await backspace(page);
  expect(await edgeIds(page)).toEqual(before);
  await view(page, 'Show plain wires');
  await expect(selectedWires(page)).toHaveCount(0);
});

test('a box around a card selects none of the wires its bus draws', async ({ page }) => {
  await open(page);
  await boxSelect(page, 'email.1');
  await view(page, 'Show plain wires');
  await expect(selectedWires(page)).toHaveCount(0);
});

test('a wire selection that was saved with a move does not come back', async ({ page }) => {
  const before = await open(page);
  await view(page, 'Show plain wires');
  await boxSelect(page, 'email.1');
  await expect(selectedWires(page)).not.toHaveCount(0);
  await page.locator('.svelte-flow__selection-wrapper').focus();
  await page.keyboard.press('ArrowDown');
  await clickPane(page);
  await expect(selectedWires(page)).toHaveCount(0);

  await view(page, 'Show buses');
  await view(page, 'Show plain wires');
  await expect(selectedWires(page)).toHaveCount(0);
  await view(page, 'Show buses');
  await backspace(page);
  expect(await edgeIds(page)).toEqual(before);
});

test('undo brings back no wire selection', async ({ page }) => {
  await open(page);
  await view(page, 'Show plain wires');
  await boxSelect(page, 'email.1');
  await expect(selectedWires(page)).not.toHaveCount(0);
  await page.locator('.svelte-flow__selection-wrapper').focus();
  await page.keyboard.press('ArrowDown');
  await clickPane(page);
  await card(page, 'email.1').click({ position: { x: 100, y: 12 } });
  await page.keyboard.press('ArrowDown');
  await clickPane(page);
  // The step this returns to was made while wires were selected.
  await undo(page);
  await page.waitForTimeout(200);
  await expect(selectedWires(page)).toHaveCount(0);
});

test('deleting a card deletes its wires, drawn by a bus or not', async ({ page }) => {
  const before = await open(page);
  await card(page, 'email.1').click({ position: { x: 100, y: 12 } });
  await page.keyboard.press('Backspace');
  await expect(card(page, 'email.1')).toHaveCount(0);
  const left = await edgeIds(page);
  expect(left.length).toBeLessThan(before.length);
  expect(left.filter((id) => id.includes('email.1'))).toEqual([]);
});

test('a card an undo brings back is not selected beside the one that is', async ({ page }) => {
  await open(page);
  await card(page, 'email.1').click({ position: { x: 100, y: 12 } });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Backspace');
  await expect(card(page, 'email.1')).toHaveCount(0);
  await card(page, 'user.1').click({ position: { x: 100, y: 12 } });
  await undo(page);
  await expect(card(page, 'email.1')).toBeVisible();
  await expect(page.locator('.svelte-flow__node.selected')).toHaveCount(1);
  await expect(card(page, 'user.1')).toHaveClass(/selected/);
});
