/**
 * E2E Test: switching the canvas between buses and the plain wires they stand
 * for. It is a way of looking: nothing of it is saved.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';
import { echoSaves, save, savedDocument } from './helpers/bus-helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const toWires = (page: Page) => button(page, 'Show plain wires');
const toBuses = (page: Page) => button(page, 'Show buses');
const bus = (page: Page) => page.getByTestId('bus');
const edges = (page: Page) => page.locator('.svelte-flow__edge');

/** Of the nine wires of `?workflow=bus`, seven run through the bus. */
const ALL = 9;
const PLAIN = 2;

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await echoSaves(page);
});

test('shows every wire from port to port and back, and changes nothing', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await expect(edges(page)).toHaveCount(PLAIN);
  const before = await save(page);

  await toWires(page).click();
  await expect(edges(page)).toHaveCount(ALL);
  await expect(bus(page)).toHaveCount(0);
  await expect(toBuses(page)).toBeFocused();
  const wires = await save(page);
  expect(wires.edges).toEqual(before.edges);
  expect(wires.metadata.buses).toEqual(before.metadata.buses);

  await toBuses(page).click();
  await expect(edges(page)).toHaveCount(PLAIN);
  await expect(bus(page)).toHaveCount(1);
  expect((await save(page)).edges).toEqual(before.edges);
});

test('an edit among plain wires keeps the bus of the others', async ({ page }) => {
  await gotoEditor(page, 'bus');
  const before = await save(page);
  await toWires(page).click();
  page.on('dialog', (dialog) => void dialog.accept());
  await page.locator('.svelte-flow__edge[data-id="user.1-author-email.1-to"]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Backspace');
  await expect(edges(page)).toHaveCount(ALL - 1);

  // A canvas edit also stores how each edge is drawn, so this compares the wires and the bus.
  const [was, is] = [savedDocument(before), savedDocument(await save(page))];
  expect(is.edges).toEqual(was.edges.filter((wire) => !wire.includes('email.1-input-to')));
  expect(is.edges).toHaveLength(ALL - 1);
  // The deleted wire is off the bus's list, and nothing else of the bus changed.
  const { article } = was.buses!;
  const { to: _to, ...author } = article.lines!.author;
  expect(is.buses).toEqual({ article: { ...article, lines: { ...article.lines, author } } });
  await expect(bus(page)).toHaveCount(0);

  await toBuses(page).click();
  await expect(bus(page)).toHaveCount(1);
  await expect(edges(page)).toHaveCount(PLAIN);
});

test('menus offer no bus that is not shown', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await toWires(page).click();
  await page.locator('[data-handleid="email.1-input-to"]').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: /bus/i })).toHaveCount(0);
});

test('the Bus tool shows the buses again', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await toWires(page).click();
  await expect(bus(page)).toHaveCount(0);
  await button(page, 'Bus').click();
  await expect(bus(page)).toHaveCount(1);
  await expect(toWires(page)).toHaveCount(1);
});

test('is not offered without a bus', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await expect(page.getByTestId('bus-view')).toHaveCount(0);
});

for (const [name, query] of [
  ['a locked editor', 'lock=1'],
  ['a read-only editor', 'mode=readonly'],
  ['Test mode', 'editorMode=test']
]) {
  test(`${name} can switch too`, async ({ page }) => {
    await page.goto(`/test/editor?workflow=bus&${query}`);
    await expect(edges(page)).toHaveCount(PLAIN);
    await toWires(page).click();
    await expect(edges(page)).toHaveCount(ALL);
    await expect(bus(page)).toHaveCount(0);
  });
}
