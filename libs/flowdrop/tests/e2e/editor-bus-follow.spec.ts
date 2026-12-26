/**
 * E2E Test: following one line through a drawn bus. Pointing at a wire lights its
 * output, its part of the bus and every input that takes it; a click keeps it.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
});

const TITLE = 'read.1-output-title';

/** The ports whose wires are lit; a cable is named by its node. */
const lit = (page: Page) =>
  page.locator('[data-lit]').evaluateAll((runs) =>
    runs
      .map((run) => {
        const part = run.querySelector<SVGElement>('[data-testid^="bus-"]')!;
        return part.dataset.for ?? part.dataset.node;
      })
      .sort()
  );

/** A spot on a wire, on screen. */
async function spotOn(page: Page, testId: string): Promise<{ x: number; y: number }> {
  return page
    .locator(`[data-testid="${testId}"][data-for="${TITLE}"]`)
    .evaluate((path: SVGPathElement) => {
      const { x, y } = path
        .getPointAtLength(path.getTotalLength() * 0.4)
        .matrixTransform(path.getScreenCTM()!);
      return { x, y };
    });
}

const LINE = ['email.1-input-subject', 'merge.1', TITLE];
/** A plain wire that is not of the followed line. */
const plainWires = (page: Page) => page.locator('.svelte-flow__edge:not([data-fd-lit])').first();

test('pointing at a wire lights its whole line and fades the rest', async ({ page }) => {
  await gotoEditor(page, 'bus');
  const spot = await spotOn(page, 'bus-wire-hit');
  await page.mouse.move(spot.x, spot.y);
  await expect.poll(() => lit(page)).toEqual(LINE);
  await expect(page.getByTestId('bus-trace')).toHaveCount(1);
  await expect(plainWires(page)).toHaveCSS('opacity', '0.2');

  await page.mouse.move(700, 880);
  await expect.poll(() => lit(page)).toEqual([]);
  await expect(plainWires(page)).toHaveCSS('opacity', '1');
});

test('a click keeps the line after its menu is closed, until Esc', async ({ page }) => {
  await gotoEditor(page, 'bus');
  const spot = await spotOn(page, 'bus-wire-hit');
  await page.mouse.click(spot.x, spot.y);
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.mouse.move(700, 880);
  await expect.poll(() => lit(page)).toEqual(LINE);

  await page.keyboard.press('Escape');
  await expect.poll(() => lit(page)).toEqual([]);
});

test('works on a canvas that is read only, and lets go on the empty canvas', async ({ page }) => {
  await page.goto('/test/editor?workflow=bus&mode=readonly');
  await expect(page.getByTestId('bus-wire-follow')).not.toHaveCount(0);
  const spot = await spotOn(page, 'bus-wire-follow');
  await page.mouse.click(spot.x, spot.y);
  await page.mouse.move(700, 880);
  await expect.poll(() => lit(page)).toEqual(LINE);
  await page.locator('.svelte-flow__pane').click({ position: { x: 20, y: 300 } });
  await expect.poll(() => lit(page)).toEqual([]);
});
