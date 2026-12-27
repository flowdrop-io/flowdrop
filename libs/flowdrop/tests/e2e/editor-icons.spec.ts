/**
 * E2E Test: Icons without the Iconify API
 *
 * The library's icons ship with it, so the editor shows them where the API cannot be reached.
 */

import { test, expect } from '@playwright/test';
import { bundledIcons } from '../../src/lib/icons/bundledIcons';
import { gotoEditor } from './helpers/editor-helpers';

const bundled = new Set(
  bundledIcons.flatMap(({ prefix, icons }) => Object.keys(icons).map((name) => `${prefix}:${name}`))
);

test.describe('Editor icons with the Iconify API blocked', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  });

  test('shows the library icons and asks for none of them', async ({ page }) => {
    const requested: string[] = [];
    await page.route(/api\.(iconify\.design|simplesvg\.com|unisvg\.com)\//, (route) => {
      const url = new URL(route.request().url());
      const prefix = url.pathname.slice(1).replace(/\.json$/, '');
      for (const name of url.searchParams.get('icons')?.split(',') ?? []) {
        requested.push(`${prefix}:${name}`);
      }
      return route.abort();
    });

    await gotoEditor(page, 'complex');
    await expect(page.locator('svg.iconify').first()).toBeVisible();
    // Iconify queues its requests; give a late one the time to show up.
    await page.waitForTimeout(1500);

    expect(requested.filter((name) => bundled.has(name))).toEqual([]);
    // The test page's own data names this one and the library does not, so it is fetched
    // like any host's icon.
    expect([...new Set(requested)]).toEqual(['mdi:text-box-check']);

    // It cannot be had, so a placeholder stands in.
    await expect(page.locator('[data-icon-missing="mdi:text-box-check"]').first()).toBeAttached({
      timeout: 15_000
    });

    // A blank icon draws no element, so an icon-only button would be left empty.
    const emptyButtons = await page
      .locator('button:visible')
      .evaluateAll((buttons) =>
        buttons
          .filter((b) => !b.textContent?.trim() && !b.querySelector('svg, img, span, input'))
          .map((b) => b.getAttribute('aria-label') ?? b.getAttribute('title') ?? b.outerHTML)
      );
    expect(emptyButtons).toEqual([]);

    const drawn = await page
      .locator('svg.iconify:visible')
      .evaluateAll((icons) => icons.map((icon) => icon.childElementCount > 0));
    expect(drawn.length).toBeGreaterThan(10);
    expect(drawn).not.toContain(false);
  });
});
