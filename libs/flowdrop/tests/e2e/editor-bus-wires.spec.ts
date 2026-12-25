/**
 * E2E Test: putting wires that are there already on a drawn bus, and taking
 * them off again.
 *
 * `?workflow=bus-wires` has a bus with one wire on it (Read's title into the
 * plugged Merge) and the rest plain, one of them a trigger.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';
import { echoSaves, save, type Saved } from './helpers/bus-helpers';

const TITLE = 'read.1-title-email.1-subject';
const AUTHOR = 'user.1-author-email.1-to';
const BODY = 'read.1-body-merge.1-body';
const TRIGGER = 'sum.1-done-save.1-go';

const edge = (page: Page, id: string) => page.locator(`.svelte-flow__edge[data-id="${id}"]`);
const menu = (page: Page) => page.getByRole('menu');
const item = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name });
const tap = (page: Page, handle: string) =>
  page.locator(`[data-testid="bus-wire"][data-for="${handle}"]`);
const count = (page: Page) => page.getByTestId('bus-count');
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const redo = (page: Page) => page.keyboard.press('ControlOrMeta+Shift+z');

/** A screen point where a press meets this wire, and not a card or another wire. */
async function onWire(page: Page, id: string): Promise<{ x: number; y: number }> {
  let found: { x: number; y: number } | null = null;
  // Asked again while the view is still being fitted.
  await expect(async () => {
    found = await edge(page, id)
      .locator('path.svelte-flow__edge-path')
      .evaluate((path: SVGPathElement) => {
        for (let step = 0; step < 40; step++) {
          const share = 0.5 + (step % 2 ? -1 : 1) * Math.ceil(step / 2) * 0.02;
          const at = path.getPointAtLength(path.getTotalLength() * share);
          const spot = new DOMPoint(at.x, at.y).matrixTransform(path.getScreenCTM()!);
          const under = document.elementFromPoint(spot.x, spot.y);
          if (under?.closest('.svelte-flow__edge') === path.closest('.svelte-flow__edge')) {
            return { x: spot.x, y: spot.y };
          }
        }
        return null;
      });
    expect(found, `a free spot on ${id}`).not.toBeNull();
  }).toPass();
  return found!;
}

async function rightClick(page: Page, id: string): Promise<void> {
  const spot = await onWire(page, id);
  await page.mouse.click(spot.x, spot.y, { button: 'right' });
}

/** The canvas reads the browser's platform, which is not always the runner's. */
const multiKey = (page: Page) =>
  page.evaluate(() => (navigator.userAgent.includes('Mac') ? 'Meta' : 'Control'));

/** Click wires with the multi-selection key held. */
async function pick(page: Page, ...ids: string[]): Promise<void> {
  const key = await multiKey(page);
  await page.keyboard.down(key);
  // Dispatched, since Control and a real click are a right-click on a Mac.
  for (const id of ids) await edge(page, id).dispatchEvent('click');
  await page.keyboard.up(key);
}

/** The saved edges, and each one's bus and line apart from the rest of it. */
function wires(saved: Saved) {
  const on: Record<string, string> = {};
  const rest = (saved.edges as Array<Saved['edges'][number] & { id: string }>).map((entry) => {
    const { bus, line, ...data } = (entry.data ?? {}) as Record<string, string>;
    if (bus) on[entry.id] = `${bus}.${line}`;
    const { data: _data, ...other } = entry;
    return Object.keys(data).length ? { ...other, data } : other;
  });
  return { on, rest };
}

/** Where the wires that split off the Merge's cable end, on screen. */
const feedEnds = (page: Page) =>
  page.getByTestId('bus-feeds').evaluate((path: SVGPathElement) =>
    path
      .getAttribute('d')!
      .split('M')
      .slice(1)
      .map((d) => {
        const [x, y] = d
          .match(/-?[\d.]+/g)!
          .slice(-2)
          .map(Number);
        const spot = new DOMPoint(x, y).matrixTransform(path.getScreenCTM()!);
        return [Math.round(spot.x), Math.round(spot.y)];
      })
  );

const inputSpots = (page: Page, ...inputs: string[]) =>
  Promise.all(
    inputs.map((input) =>
      page.locator(`[data-handleid="merge.1-input-${input}"]`).evaluate((handle) => {
        const box = handle.getBoundingClientRect();
        return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
      })
    )
  );

const START = { [`read.1-title-merge.1-title`]: 'article.title' };

/** Remember whether the last right-click was taken from the browser. */
async function watchRightClicks(page: Page): Promise<() => Promise<boolean | null>> {
  await page.evaluate(() => {
    const seen = window as unknown as { taken: boolean | null };
    seen.taken = null;
    window.addEventListener('contextmenu', (event) => (seen.taken = event.defaultPrevented));
  });
  return () => page.evaluate(() => (window as unknown as { taken: boolean | null }).taken);
}

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await echoSaves(page);
});

test('puts one wire on the bus and takes it off again', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');
  const before = wires(await save(page));
  expect(before.on).toEqual(START);

  await rightClick(page, TITLE);
  await item(page, 'Put on bus').click();
  await expect(edge(page, TITLE)).toHaveCount(0);
  await expect(tap(page, 'email.1-input-subject')).toHaveCount(1);
  const on = wires(await save(page));
  expect(on.on).toEqual({ ...START, [TITLE]: 'article.title' });
  expect(on.rest).toEqual(before.rest);

  // The menu of the wire at the bus.
  await page.locator('[data-testid="bus-name"]').click();
  await item(page, 'Wires').click();
  await item(page, /^title → Send email/).click();
  await expect(item(page, 'Remove wire')).toBeVisible();
  await item(page, 'Take off the bus').click();
  await expect(edge(page, TITLE)).toHaveCount(1);
  await expect(tap(page, 'email.1-input-subject')).toHaveCount(0);
  const off = wires(await save(page));
  expect(off.on).toEqual(START);
  expect(off.rest).toEqual(before.rest);

  await undo(page);
  await expect(edge(page, TITLE)).toHaveCount(0);
  await undo(page);
  await expect(edge(page, TITLE)).toHaveCount(1);
  await redo(page);
  await expect(edge(page, TITLE)).toHaveCount(0);
  expect(wires(await save(page))).toEqual(on);
});

test('puts every selected wire on in one step, and none stays selected', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');
  const before = wires(await save(page));

  await pick(page, TITLE, AUTHOR);
  await expect(page.locator('.svelte-flow__edge.selected')).toHaveCount(2);
  await rightClick(page, AUTHOR);
  await item(page, 'Put on bus').click();
  await expect(edge(page, TITLE)).toHaveCount(0);
  await expect(edge(page, AUTHOR)).toHaveCount(0);
  const on = wires(await save(page));
  expect(on.on).toEqual({ ...START, [TITLE]: 'article.title', [AUTHOR]: 'article.author' });
  expect(on.rest).toEqual(before.rest);

  // A wire that is not drawn must not be left selected, for Backspace to remove.
  page.on('dialog', (dialog) => void dialog.accept());
  await page.keyboard.press('Backspace');
  expect(wires(await save(page)).on).toEqual(on.on);

  await undo(page);
  await expect(edge(page, TITLE)).toHaveCount(1);
  await expect(edge(page, AUTHOR)).toHaveCount(1);
});

test('a selected wire that went on the bus is not deleted by Backspace', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');
  await pick(page, TITLE, AUTHOR);
  await rightClick(page, AUTHOR);
  await item(page, 'Put on bus').click();
  await expect(edge(page, TITLE)).toHaveCount(0);
  page.on('dialog', (dialog) => void dialog.accept());
  await page.keyboard.press('Backspace');
  expect(Object.keys(wires(await save(page)).on)).toHaveLength(3);
});

test('a wire into the plugged card joins its cable, and comes off with it', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');
  const before = wires(await save(page));
  await expect(count(page)).toHaveText('1 line');

  await rightClick(page, BODY);
  await item(page, 'Put on bus').click();
  await expect(count(page)).toHaveText('2 lines');
  await expect(tap(page, 'merge.1-input-body')).toHaveCount(0);
  // The cable splits up in front of the card: the input still shows its wire.
  await expect.poll(() => feedEnds(page)).toEqual(await inputSpots(page, 'title', 'body'));
  const on = wires(await save(page));
  expect(on.on).toEqual({ ...START, [BODY]: 'article.body' });
  expect(on.rest).toEqual(before.rest);

  await count(page).click();
  await item(page, 'Take off the bus').click();
  await expect(edge(page, BODY)).toHaveCount(1);
  await expect(count(page)).toHaveCount(0);
  const off = wires(await save(page));
  expect(off.on).toEqual({});
  expect(off.rest).toEqual(before.rest);
});

test('asks which bus when there are two', async ({ page }) => {
  await gotoEditor(page, 'bus-wires-two');
  await rightClick(page, TITLE);
  await expect(item(page, 'Put on bus Article fields')).toBeVisible();
  await item(page, 'Put on bus Second').click();
  await expect(edge(page, TITLE)).toHaveCount(0);
  expect(wires(await save(page)).on).toEqual({ ...START, [TITLE]: 'second.title' });
});

test('lists a trigger wire with the reason', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');
  await rightClick(page, TRIGGER);
  await expect(item(page, /^Put on bus/)).toBeDisabled();
  await expect(menu(page)).toContainText('Only data can go on a bus');
});

test('works from the keyboard', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');

  await edge(page, TITLE).focus();
  await page.keyboard.press('Shift+F10');
  await expect(item(page, 'Put on bus')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(edge(page, TITLE)).toBeFocused();

  await page.keyboard.press('ContextMenu');
  await expect(item(page, 'Put on bus')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(edge(page, TITLE)).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Wire put on the bus.' })).toHaveCount(1);
  await expect(page.getByRole('region', { name: /canvas/i }).first()).toBeFocused();

  await undo(page);
  await expect(edge(page, TITLE)).toHaveCount(1);
  await redo(page);
  await expect(edge(page, TITLE)).toHaveCount(0);
});

test('without a bus a wire has no menu of its own', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  const taken = await watchRightClicks(page);
  const id = 'merge.1-merged-sum.1-content';
  await rightClick(page, id);
  expect(await taken()).toBe(false);
  await expect(menu(page)).toHaveCount(0);

  // Shift+F10 opens what it always did: the menu of the canvas.
  await edge(page, id).focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await expect(item(page, /bus/i)).toHaveCount(0);
});

for (const [name, query] of [
  ['a locked editor', 'lock=1'],
  ['a read-only editor', 'mode=readonly'],
  ['Test mode', 'editorMode=test']
]) {
  test(`${name} leaves a right-click on a wire alone`, async ({ page }) => {
    await page.goto(`/test/editor?workflow=bus-wires&${query}`);
    await expect(edge(page, TITLE)).toHaveCount(1);
    await expect(page.getByTestId('bus')).toHaveCount(1);
    // The view is fitted once the cards are measured.
    await page.waitForTimeout(500);
    const taken = await watchRightClicks(page);
    await rightClick(page, TITLE);
    expect(await taken()).toBe(false);
    await expect(menu(page)).toHaveCount(0);
  });
}

test('wires selected with cards are left to the menu of the selection', async ({ page }) => {
  await gotoEditor(page, 'bus-wires');
  await page.locator('.svelte-flow__node[data-id="user.1"]').click();
  await pick(page, TITLE);
  await expect(page.locator('.svelte-flow__node.selected')).toHaveCount(1);
  await expect(page.locator('.svelte-flow__edge.selected')).toHaveCount(1);
  const taken = await watchRightClicks(page);
  await rightClick(page, TITLE);
  expect(await taken()).toBe(false);
  await expect(item(page, /^Put on bus/)).toHaveCount(0);
});
