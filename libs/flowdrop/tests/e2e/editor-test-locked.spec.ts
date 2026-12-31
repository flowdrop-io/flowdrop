/**
 * E2E Test: Test mode on a canvas the host keeps unchanged (`testWhenLocked`).
 *
 * With `mode` `locked` or `readonly` and `testWhenLocked`, the Edit | Test
 * switch and the Playground work, while the canvas, the config forms and Save
 * refuse every change. Without the option there is no switch, as before.
 */

import { test, expect, type Page } from '@playwright/test';
import { waitForEditor } from './helpers/editor-helpers';
import { stubBackend } from './helpers/playground-backend';

const modeSwitch = (page: Page) => page.getByRole('radiogroup', { name: 'Editor mode' });

async function goto(page: Page, query: string): Promise<void> {
  await page.goto(`/test/editor?${query}`);
  await page.waitForSelector('[data-testid="editor-test"]', { timeout: 15000 });
  await waitForEditor(page);
  await page.waitForSelector('.svelte-flow__node', { timeout: 15000 });
}

const firstNode = (page: Page) => page.locator('.svelte-flow__node').first();

test.describe('Test mode on a locked canvas', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  });

  for (const mode of ['locked', 'readonly']) {
    test(`mode=${mode}: Test works and nothing can be changed`, async ({ page }) => {
      await stubBackend(page);
      let saves = 0;
      page.on('request', (r) => {
        if (r.method() === 'PUT' && r.url().includes('/workflows/')) saves++;
      });
      await goto(page, `mode=${mode}&testWhenLocked=1`);
      await expect(modeSwitch(page)).toBeVisible();

      // Edit: the node does not move, its config is read-only, Save is disabled.
      const transform = () => firstNode(page).evaluate((el) => (el as HTMLElement).style.transform);
      const before = await transform();
      const box = await firstNode(page).boundingBox();
      if (!box) throw new Error('node has no box');
      await page.mouse.move(box.x + box.width / 2, box.y + 12);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 120, box.y + 90, { steps: 8 });
      await page.mouse.up();
      expect(await transform()).toBe(before);

      await firstNode(page).dblclick({ position: { x: 40, y: 20 } });
      const panel = page.locator('.config-panel').first();
      await expect(panel.locator('.flowdrop-lock-fence[data-locked]')).toBeVisible();
      for (const field of await panel.locator('.flowdrop-lock-fence input:visible').all()) {
        await expect(field).not.toBeEditable();
      }
      await expect(
        page.locator('.flowdrop-navbar__primary-action', { hasText: 'Save' })
      ).toHaveAttribute('aria-disabled', 'true');

      // Test: the Playground runs the workflow.
      await modeSwitch(page).getByRole('radio', { name: 'Test' }).click();
      const playground = page.getByTestId('docked-playground');
      await expect(playground).toBeVisible();
      const input = playground.getByPlaceholder('Type your message...');
      await input.fill('hi');
      await input.press('Enter');
      await expect(page.getByTestId('message-node-link')).toHaveCount(1, { timeout: 10000 });

      // The run's details open; there is no Assistant to take them to.
      await page.getByTestId('message-node-link').click();
      await expect(page.getByTestId('node-last-run-error')).toContainText('url has no scheme');
      await expect(page.getByTestId('last-run-ask-assistant')).toHaveCount(0);
      await page.keyboard.press('n');
      await expect(page.getByTestId('node-library-popover')).toHaveCount(0);
      expect(saves).toBe(0);
    });
  }

  test('mode=locked without testWhenLocked: no switch, as before', async ({ page }) => {
    await goto(page, 'mode=locked&editorMode=test');
    await expect(modeSwitch(page)).toHaveCount(0);
    await expect(page.getByTestId('docked-playground')).toHaveCount(0);
  });

  test('a lock keeps Test, and removing it does not make the canvas editable', async ({ page }) => {
    await goto(page, 'lock=1&mode=locked&testWhenLocked=1');
    await expect(modeSwitch(page)).toBeVisible();
    await page.getByTestId('lock-action-edit').click();
    await expect(page.getByTestId('lock-banner')).toHaveCount(0);
    await expect(modeSwitch(page)).toBeVisible();
    await expect(page.locator('.svelte-flow__node.draggable')).toHaveCount(0);
  });
});
