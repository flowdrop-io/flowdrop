/**
 * E2E: one text font in the whole editor, overlays included.
 *
 * A theme that names no font takes the one of the page. The page here is in Georgia while its
 * body is in Courier New, so a text that decides for itself, or an overlay on <body> that takes the
 * body's font, shows.
 */
import { test, expect, type Page } from '@playwright/test';

/** Every visible text and field that has neither the wanted font nor the one for code. */
function strays(page: Page, wanted: string): Promise<string[]> {
  return page.evaluate((font) => {
    const roots = '.flowdrop-root, .flowdrop-scope, .flowdrop-portal';
    const found = new Set<string>();
    const check = (element: Element, text: string) => {
      if (!element.closest(roots) || element.getClientRects().length === 0) return;
      const family = getComputedStyle(element).fontFamily;
      if (family.replace(/^"/, '').startsWith(font) || /mono|menlo/i.test(family)) return;
      found.add(`${text.trim().slice(0, 30)} (${element.className}): ${family.slice(0, 40)}`);
    };
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const { parentElement, textContent } = texts.currentNode;
      if (parentElement && textContent?.trim()) check(parentElement, textContent);
    }
    for (const field of document.querySelectorAll('input, textarea, select, button')) {
      check(field, field.tagName);
    }
    return [...found];
  }, wanted);
}

test.describe('Text font', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  });

  for (const [theme, font] of [
    ['classic', 'Georgia'],
    ['minimal', 'Georgia'],
    ['drafter', 'Georgia'],
    ['graphite', 'Inter Variable']
  ]) {
    test(`${theme}: ${font} everywhere`, async ({ page }) => {
      await page.goto(`/test/editor?workflow=config&theme=${theme}`);
      await expect(page.locator('.svelte-flow__node').first()).toBeVisible({ timeout: 15_000 });
      await page.addStyleTag({
        content: `body { font-family: 'Courier New' !important; } body > div:has(.flowdrop-root) { font-family: Georgia; }`
      });
      const expectOneFont = async (where: string) =>
        expect.soft(await strays(page, font), where).toEqual([]);
      await expectOneFont('the editor');

      const node = page.locator('.svelte-flow__node').first();
      await node.dblclick();
      await expect(page.locator('.config-panel').first()).toBeVisible();
      await expectOneFont('the config panel');
      const ports = page.getByRole('tab', { name: 'Ports' });
      await ports.click();
      await expectOneFont('the ports tab');

      await page.getByRole('button', { name: 'Pop out configuration' }).first().click();
      await expect(page.locator('body > .flowdrop-portal').first()).toBeVisible();
      await expectOneFont('the config panel in its dialog');
      await page.getByRole('dialog').first().press('Escape');
      await expect(page.locator('body > .flowdrop-portal')).toHaveCount(0);

      await node.click({ button: 'right', position: { x: 60, y: 12 } });
      await expect(page.getByRole('menu').first()).toBeVisible();
      await expectOneFont('the canvas menu');
      await page.keyboard.press('Escape');

      await page.getByRole('tab', { name: 'AI Assistant' }).click();
      await expectOneFont('the assistant');
      await page.getByRole('button', { name: 'Workflow', exact: true }).click();
      await expectOneFont('the workflow settings');
      await page.locator('.flowdrop-navbar button').last().click();
      await expectOneFont('the settings menu');
      await page.getByText('All settings').click();
      await expect(page.getByRole('dialog').first()).toBeVisible();
      await expectOneFont('the settings dialog');
    });
  }

  test('a dialog follows a theme switched while it is open', async ({ page }) => {
    await page.goto('/test/editor?workflow=config&theme=graphite');
    await page.addStyleTag({ content: `body > div:has(.flowdrop-root) { font-family: Georgia; }` });
    await page.locator('.svelte-flow__node').first().dblclick();
    await page.getByRole('button', { name: 'Pop out configuration' }).first().click();
    const dialog = page.locator('body > .flowdrop-portal');
    await expect(dialog).toHaveCSS('font-family', /^"?Inter Variable/);
    const scope = await dialog.getAttribute('data-fd-scope');
    // What a theme without a font does to the skin's stylesheet: its font rule goes.
    await page.evaluate((id) => {
      for (const style of document.querySelectorAll('style')) {
        if (style.textContent?.includes(`[data-fd-scope="${id}"]`)) {
          style.textContent = style.textContent.replace(
            /font-family: var\(--fd-font-sans\);?/g,
            ''
          );
        }
      }
    }, scope);
    await expect(dialog).toHaveCSS('font-family', /^Georgia/);
  });

  test('without an editor the components have the system font on a page that has none', async ({
    page
  }) => {
    await page.goto('/test/editor?workflow=config&theme=classic');
    await expect(page.locator('.svelte-flow__node').first()).toBeVisible({ timeout: 15_000 });
    const fonts = await page.evaluate(() => {
      const wrapper = document.createElement('div');
      wrapper.style.fontFamily = 'Times';
      wrapper.innerHTML = [
        'playground',
        'config-modal-backdrop',
        'flowdrop-ui-card',
        'flowdrop-ui-field',
        'flowdrop-ui-tabs',
        'flowdrop-ui-notice'
      ]
        .map((name) => `<div class="flowdrop-scope"><div class="${name}">text</div></div>`)
        .join('');
      document.body.append(wrapper);
      const wanted = getComputedStyle(document.documentElement).getPropertyValue('--fd-font-sans');
      const first = (value: string) => value.split(',')[0].replace(/"|'/g, '').trim();
      const found = [...wrapper.querySelectorAll('.flowdrop-scope > div')].map(
        (element) => `${element.className}: ${first(getComputedStyle(element).fontFamily)}`
      );
      wrapper.remove();
      return { found, wanted: first(wanted) };
    });
    for (const found of fonts.found) expect(found).toMatch(new RegExp(`: ${fonts.wanted}$`));
  });

  for (const theme of ['classic', 'minimal', 'drafter']) {
    test(`${theme}: no serif on a page that sets no font, and a chosen one is kept`, async ({
      page
    }) => {
      const open = async (css: string) => {
        await page.route('**/test/editor**', async (route) => {
          const response = await route.fetch();
          const body = (await response.text()).replace('</head>', `<style>${css}</style></head>`);
          await route.fulfill({ response, body });
        });
        await page.goto(`/test/editor?workflow=config&theme=${theme}`);
        await expect(page.locator('.svelte-flow__node').first()).toBeVisible({ timeout: 15_000 });
        await page.locator('.svelte-flow__node').first().dblclick();
        await page.getByRole('button', { name: 'Pop out configuration' }).first().click();
        await expect(page.locator('body > .flowdrop-portal')).toBeVisible();
        await page.unrouteAll();
      };
      await open('html, body, body > div:has(.flowdrop-root) { font-family: initial !important; }');
      expect(await strays(page, 'Inter Variable')).toEqual([]);
      await open('html, body { font-family: Georgia !important; }');
      expect(await strays(page, 'Georgia')).toEqual([]);
    });
  }

  test('a font that comes with a late stylesheet of the page is taken', async ({ page }) => {
    await page.goto('/test/editor?workflow=config&theme=classic');
    await expect(page.locator('.svelte-flow__node').first()).toBeVisible({ timeout: 15_000 });
    const around = 'html, body, body > div:has(.flowdrop-root)';
    const addSheet = (css: string) =>
      page.evaluate((text) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = `data:text/css,${encodeURIComponent(text)}`;
        document.head.append(link);
      }, css);
    const search = page.getByPlaceholder('Search components');
    await addSheet(`${around} { font-family: initial !important; }`);
    await expect(search).toHaveCSS('font-family', /^"?Inter Variable/);
    await addSheet(`${around} { font-family: Georgia !important; }`);
    await expect(search).toHaveCSS('font-family', /^Georgia/);
  });
});
