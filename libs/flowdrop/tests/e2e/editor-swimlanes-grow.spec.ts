/**
 * E2E Test: a card that becomes taller where it is takes its lane with it.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { card, openLanes, saved, still, undo } from './helpers/lane-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

interface Saved {
  nodes: { id: string; position: { x: number; y: number } }[];
  metadata: {
    swimlanes: Record<string, { at: number[]; lanes: { size: number; nodes: string[] }[] }>;
  };
}

/** The gateways workflow, with two lanes around the first two switches. */
async function open(page: Page): Promise<(line: string) => Promise<void>> {
  await page.goto('/test/editor?workflow=config');
  await expect(card(page, 'switch_gateway.1')).toBeVisible();
  await still(page);
  await page.getByRole('button', { name: 'Console' }).click();
  const input = page.locator('.console-input__field');
  const run = async (line: string) => {
    await input.fill(line);
    await input.press('Enter');
    await still(page);
  };
  await run('lanes set "X" with A: switch_gateway.1; B: switch_gateway.2');
  return run;
}

/** The first lane's size and nodes, and whether the card ends inside it. */
async function firstLane(page: Page) {
  const document = (await saved(page)) as unknown as Saved;
  const [set] = Object.values(document.metadata.swimlanes);
  const [lane] = set.lanes;
  const [id] = lane.nodes;
  const at = document.nodes.find((node) => node.id === id)!.position;
  const height = await card(page, id).evaluate((element) => (element as HTMLElement).offsetHeight);
  // Forty for the title bar.
  return { id, size: lane.size, holds: at.y + height <= set.at[1] + 40 + lane.size };
}

const many = JSON.stringify(
  Array.from({ length: 9 }, (_, i) => ({ name: `b${i}`, label: `B${i}` }))
);

test('settings that add ports grow the lane, in the same undo step', async ({ page }) => {
  const run = await open(page);
  const before = await firstLane(page);
  expect(before.holds).toBe(true);

  await run(`set switch_gateway.1:branches ${many}`);
  await expect.poll(async () => (await firstLane(page)).holds).toBe(true);
  const grown = await firstLane(page);
  expect(grown.size).toBeGreaterThan(before.size);
  expect(grown.id).toBe('switch_gateway.1');

  await run('undo');
  expect((await firstLane(page)).size).toBe(before.size);
  await run('redo');
  expect((await firstLane(page)).size).toBe(grown.size);
});

test('a swap to a taller node grows the lane, in the same undo step', async ({ page }) => {
  const run = await open(page);
  await run('lanes set "X" with A: http_request.1; B: switch_gateway.2');
  const before = await firstLane(page);
  await run('swap http_request.1 with chat_output');
  await expect.poll(async () => (await firstLane(page)).holds).toBe(true);
  const grown = await firstLane(page);
  expect(grown.id).not.toBe('http_request.1');
  expect(grown.size).toBeGreaterThan(before.size);

  await undo(page);
  await expect.poll(async () => (await firstLane(page)).id).toBe('http_request.1');
  expect((await firstLane(page)).size).toBe(before.size);
});

test('a load stays clean', async ({ page }) => {
  await openLanes(page);
  await page.waitForTimeout(500);
  await expect(page.locator('[data-dirty="true"]')).toHaveCount(0);
});
