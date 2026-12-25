/**
 * E2E Test: buses from the command line, which the assistant shares, and the
 * Auto layout button. What goes on a bus is said; the editor finds the path.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
});

const path = (page: Page) => page.getByTestId('bus-path');
const transforms = (page: Page) =>
  page
    .locator('.svelte-flow__node')
    .evaluateAll((nodes: HTMLElement[]) => nodes.map((node) => node.style.transform));

async function say(page: Page, line: string): Promise<void> {
  const input = page.locator('.console-input__field');
  if (!(await input.isVisible())) await page.getByRole('button', { name: 'Console' }).click();
  await input.fill(line);
  await input.press('Enter');
}

test('a bus made by command is drawn, moves no card and is one undo step', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');
  await expect(path(page)).toHaveCount(1);
  const cards = await transforms(page);
  await say(page, 'bus create "People" with user.1:author');
  await expect(
    page.getByText("Created bus 'People' (bus) with 1 output and 2 wires.")
  ).toBeVisible();
  await expect(path(page)).toHaveCount(2);
  expect(await transforms(page)).toEqual(cards);

  await say(page, 'bus take user.1:author>email.1:to off');
  await expect(page.getByText('Took 1 wire off the bus.')).toBeVisible();
  await say(page, 'undo');
  await say(page, 'undo');
  await expect(path(page)).toHaveCount(1);
});

test('Auto layout places every card anew, and one undo brings them back', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');
  await expect(path(page)).toHaveCount(1);
  const cards = await transforms(page);
  const drawn = await path(page).getAttribute('d');
  await page.getByRole('button', { name: 'Auto layout' }).click();
  await expect(page.getByText('Laid out anew').first()).toBeVisible();
  expect(await transforms(page)).not.toEqual(cards);
  expect(await path(page).getAttribute('d')).not.toBe(drawn);
  // Every card is in view.
  const pane = (await page.locator('.svelte-flow').first().boundingBox())!;
  await expect
    .poll(() =>
      page.locator('.svelte-flow__node').evaluateAll(
        (nodes, box) =>
          nodes.every((node) => {
            const at = node.getBoundingClientRect();
            return (
              at.left >= box.x &&
              at.right <= box.x + box.width &&
              at.top >= box.y &&
              at.bottom <= box.y + box.height
            );
          }),
        pane
      )
    )
    .toBe(true);

  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect.poll(() => transforms(page)).toEqual(cards);
  await expect(path(page)).toHaveAttribute('d', drawn!);
});

test('a read-only canvas has no Auto layout button', async ({ page }) => {
  await page.goto('/test/editor?workflow=bus-wires&mode=readonly');
  await expect(path(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Zoom In' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Auto layout' })).toHaveCount(0);
});
