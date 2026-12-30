/**
 * E2E Test: how a wire is drawn is no part of the workflow.
 *
 * The canvas styles a new wire; the save carries no `style`, `class` or `markerEnd`.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';
import { echoSaves, save } from './helpers/bus-helpers';

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await echoSaves(page);
});

async function centre(page: Page, handle: string): Promise<{ x: number; y: number }> {
  const box = (await page
    .locator(`.svelte-flow__handle[data-handleid="${handle}"]`)
    .boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('a dragged wire is styled on the canvas and saved without its style', async ({ page }) => {
  await gotoEditor(page, 'disconnected');
  const wires = page.locator('.svelte-flow__edge');
  await expect(wires).toHaveCount(0);

  // The first output and the first input of another card, whatever they are called.
  const handles = await page.locator('.svelte-flow__handle').evaluateAll((all) =>
    all.map((h) => ({
      node: h.getAttribute('data-nodeid'),
      id: h.getAttribute('data-handleid')!
    }))
  );
  const from = handles.find((h) => h.id.includes('-output-'))!;
  const to = handles.find((h) => h.id.includes('-input-') && h.node !== from.node)!;
  const start = await centre(page, from.id);
  const end = await centre(page, to.id);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();

  await expect(wires).toHaveCount(1);
  await expect(wires).toHaveClass(/flowdrop--edge--(data|trigger|tool)/);

  const [edge, ...others] = (await save(page)).edges;
  expect(others).toEqual([]);
  expect(edge.data).toHaveProperty('metadata.edgeType');
  for (const key of ['style', 'class', 'markerEnd']) expect(edge).not.toHaveProperty(key);
  // Saving did not take the style off the canvas.
  await expect(wires).toHaveClass(/flowdrop--edge--(data|trigger|tool)/);
});
