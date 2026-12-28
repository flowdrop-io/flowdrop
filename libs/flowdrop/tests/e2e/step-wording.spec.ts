/**
 * E2E: the editor says step, note, caption and wire to people, in every theme.
 *
 * Fails on "node", "edge" or "connection" in a text that is shown, or in one that a screen reader
 * says. The console is left out: its commands use the words of the graph. So are the names a
 * backend or a person gave.
 */
import { test, expect, type Page } from '@playwright/test';
import { setupEditorApiMocks } from './helpers/editor-helpers';

const WORDS = '\\b(nodes?|edges?|connections?)\\b';

/** Texts that may say it. */
const ALLOWED = [
  // To a server, not a wire.
  /^Connection failed$/i,
  // The border of the sidebar.
  /Drag its edge/,
  // The id of a type of the test page.
  /^(Inputs · )?node-input$/,
  // The name of a console command.
  /layout node beautify/
];

/** Every text of the editor, shown or spoken, with one of the words. */
async function leftovers(page: Page): Promise<string[]> {
  const found = await page.evaluate((words) => {
    const says = new RegExp(words, 'i');
    const roots = '.flowdrop-root, .flowdrop-scope, .flowdrop-portal, .fd-webmcp-confirm-host';
    // The console, and the names and descriptions a backend sent.
    const skip = '.command-console, script, style, [data-fd-backend-text]';
    const out = new Set<string>();
    const add = (element: Element, how: string, text: string | null | undefined) => {
      if (!text || !says.test(text)) return;
      if (!element.closest(roots) || element.closest(skip)) return;
      out.add(`${how}: ${text.trim().replace(/\s+/g, ' ')}`);
    };
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const { parentElement, textContent } = texts.currentNode;
      if (!parentElement) continue;
      const shown = parentElement.getClientRects().length > 0;
      // What `aria-describedby` points to is spoken though it is not shown.
      const spoken = parentElement.closest('[id]');
      const described =
        spoken && document.querySelector(`[aria-describedby~="${CSS.escape(spoken.id)}"]`);
      if (shown || described) add(parentElement, 'text', textContent);
    }
    for (const name of ['aria-label', 'aria-roledescription', 'title', 'placeholder', 'alt']) {
      for (const element of document.querySelectorAll(`[${name}]`)) {
        add(element, name, element.getAttribute(name));
      }
    }
    return [...out];
  }, WORDS);
  return found.filter((line) => !ALLOWED.some((is) => is.test(line.replace(/^[\w-]+: /, ''))));
}

test.describe('Step wording', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
    await setupEditorApiMocks(page);
  });

  for (const theme of ['classic', 'minimal', 'drafter', 'graphite']) {
    test(`${theme}: no node, edge or connection`, async ({ page }) => {
      await page.goto(`/test/editor?workflow=caption&theme=${theme}`);
      const node = page.locator('.svelte-flow__node').first();
      await expect(node).toBeVisible({ timeout: 15_000 });
      const clean = async (where: string) => expect.soft(await leftovers(page), where).toEqual([]);
      await clean('the editor');

      for (const target of [node, page.locator('.svelte-flow__node').nth(1)]) {
        await target.click({ button: 'right', position: { x: 40, y: 10 } });
        await expect(page.getByRole('menu').first()).toBeVisible();
        await clean('the canvas menu');
        await page.keyboard.press('Escape');
      }

      await node.click({ button: 'right', position: { x: 40, y: 10 } });
      await page.getByRole('menuitem', { name: /Swap step/ }).click();
      await expect(page.getByRole('heading', { name: 'Swap step' })).toBeVisible();
      await clean('the swap picker');
      await page.locator('.swap-picker').getByRole('button').nth(1).click();
      await clean('the swap mapping');
      await page.goto(`/test/editor?workflow=caption&theme=${theme}`);

      await node.dblclick();
      await expect(page.locator('.config-panel').first()).toBeVisible();
      await clean('the config panel');
      for (const name of ['Ports', 'Appearance']) {
        const tab = page.getByRole('tab', { name, exact: true });
        if (await tab.count()) {
          await tab.click();
          await clean(`the ${name} tab`);
        }
      }
      await page.getByRole('button', { name: 'Pop out configuration' }).first().click();
      await expect(page.locator('body > .flowdrop-portal').first()).toBeVisible();
      await clean('the config panel in its dialog');
      await page.getByRole('dialog').first().press('Escape');

      await page.getByRole('tab', { name: 'AI Assistant' }).click();
      await clean('the assistant');
      await page.getByRole('button', { name: 'Workflow', exact: true }).click();
      await clean('the workflow settings');
      for (const name of ['Interface', 'Playground']) {
        const tab = page.getByRole('tab', { name, exact: true });
        if (await tab.count()) {
          await tab.first().click();
          await clean(`the ${name} settings`);
        }
      }

      await page.locator('.flowdrop-navbar button').last().click();
      await clean('the settings menu');
      await page.getByText('All settings').click();
      const dialog = page.getByRole('dialog').first();
      await expect(dialog).toBeVisible();
      for (const tab of await dialog.getByRole('tab').all()) {
        await tab.click();
        await clean(`the settings: ${await tab.textContent()}`);
      }
    });
  }

  test('a wire is named by the steps it joins, not by their ids', async ({ page }) => {
    await page.goto('/test/editor?workflow=bus-plain');
    const wire = page.locator('.svelte-flow__edge').first();
    await expect(wire).toHaveAttribute('aria-label', /^Wire from [^.]+ to [^.]+$/);
    await expect(wire).toHaveAttribute('aria-roledescription', 'wire');
    await expect(page.locator('.svelte-flow__node').first()).toHaveAttribute(
      'aria-roledescription',
      'step'
    );
  });
});
