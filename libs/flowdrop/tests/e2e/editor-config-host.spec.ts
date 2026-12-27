/**
 * E2E: a host keeps config panels closed (?configOpen=never on the fixture), and
 * every way in is asked. Selecting still works.
 */
import { test, expect, type Page } from '@playwright/test';

const asked = (page: Page) => page.evaluate(() => (window as { __asked?: string[] }).__asked ?? []);

test.describe('Config panel kept closed by the host', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  });

  test('gear, double-click, keyboard and menu ask, and open nothing', async ({ page }) => {
    await page.goto('/test/editor?workflow=simple&configOpen=never');
    const node = page.locator('.svelte-flow__node').first();
    await expect(node).toBeVisible();
    const panel = page.locator('.config-panel');

    await node.hover();
    await node.locator('.flowdrop-node-config-btn').click();
    await expect.poll(async () => (await asked(page)).length).toBe(1);

    await node.dblclick({ position: { x: 60, y: 20 } });
    await expect.poll(async () => (await asked(page)).length).toBe(2);

    await node.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await asked(page)).length).toBe(3);

    await node.click({ button: 'right', position: { x: 60, y: 20 } });
    await page.getByRole('menuitem', { name: /Configure/ }).click();
    await expect.poll(async () => (await asked(page)).length).toBe(4);

    await expect(panel).toHaveCount(0);
    await node.click({ position: { x: 60, y: 20 } });
    await expect(node).toHaveClass(/selected/);
  });

  test('a click in Test mode asks too', async ({ page }) => {
    await page.goto('/test/editor?workflow=simple&editorMode=test&configOpen=never');
    const node = page.locator('.svelte-flow__node').first();
    await expect(node).toBeVisible();
    await node.click();
    await expect.poll(async () => (await asked(page)).length).toBeGreaterThan(0);
    await expect(page.locator('.inspector-sheet')).toHaveCount(0);
  });

  test('a type with hidePanel has no gear', async ({ page }) => {
    await page.goto('/test/editor?workflow=simple&configOpen=hidden');
    const node = page.locator('.svelte-flow__node').first();
    await expect(node).toBeVisible();
    await expect(page.locator('.flowdrop-node-config-btn')).toHaveCount(0);
    await node.dblclick();
    await expect(page.locator('.config-panel')).toHaveCount(0);
  });

  test('leaving the swap picker closes the panel and does not ask', async ({ page }) => {
    await page.goto('/test/editor?workflow=simple&configOpen=never');
    const node = page.locator('.svelte-flow__node').first();
    await expect(node).toBeVisible();
    await node.click({ button: 'right', position: { x: 60, y: 20 } });
    await page.getByRole('menuitem', { name: /Swap/ }).click();
    const back = page.getByRole('button', { name: /back to config/i });
    await back.click();
    await expect(back).toHaveCount(0);
    await expect(page.locator('.config-panel')).toHaveCount(0);
    expect(await asked(page)).toEqual([]);
  });
});
