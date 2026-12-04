/**
 * E2E Test: wire hit area
 *
 * xyflow draws an invisible interaction path along each wire so a click near
 * the line still selects it. The editor's 2px stroke rule must not shrink
 * that path to the visible line's width.
 */

import { test, expect } from '@playwright/test';

test.describe('Wire hit area', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  });

  test('a click 5px beside a wire selects it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // ?workflow=straight: two nodes joined by two wires.
    await page.goto('/test/editor?workflow=straight');
    await page.waitForSelector('.svelte-flow__edge-interaction');
    const hit = page.locator('.svelte-flow__edge-interaction').first();

    // The interaction path keeps xyflow's interactionWidth (20 by default).
    expect(parseFloat(await hit.evaluate((p) => getComputedStyle(p).strokeWidth))).toBeGreaterThan(
      10
    );

    // Screen point 5px off the wire's midpoint, perpendicular to it.
    const point = await hit.evaluate((p) => {
      const path = p as SVGPathElement;
      const half = path.getTotalLength() / 2;
      const matrix = path.getScreenCTM() as DOMMatrix;
      const at = (n: number) => {
        const q = path.getPointAtLength(n);
        return new DOMPoint(q.x, q.y).matrixTransform(matrix);
      };
      const [a, b, m] = [at(half - 1), at(half + 1), at(half)];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      return { x: m.x - (5 * (b.y - a.y)) / len, y: m.y + (5 * (b.x - a.x)) / len };
    });
    const target = await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest('.svelte-flow__edge')?.getAttribute('data-id') ??
        null,
      point
    );
    expect(target).not.toBeNull();
  });
});
