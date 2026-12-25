/**
 * E2E Test: a drawn bus from the keyboard alone, and what a screen reader gets.
 */

import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { gotoEditor } from './helpers/editor-helpers';
import { echoSaves, PATH, save, savedDocument, sketch } from './helpers/bus-helpers';
import type { Point } from './helpers/bus-helpers';

const bus = (page: Page) => page.getByTestId('bus');
const busName = (page: Page) => page.getByTestId('bus-name');
const wires = (page: Page) => page.getByTestId('bus-wire');
const menu = (page: Page) => page.getByRole('menu');
const item = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name });
const node = (page: Page, id: string) => page.locator(`.svelte-flow__node[data-id="${id}"]`);
const cursor = (page: Page) => page.getByTestId('bus-cursor');
const said = (page: Page) => page.locator('.fd-bus-said');
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const redo = (page: Page) => page.keyboard.press('ControlOrMeta+Shift+z');

/**
 * Focus by script, once it holds. After a change the canvas hides each card for
 * a frame while it measures it again, and a hidden card does not take the focus.
 * A card or port that has the focus keeps it; only a script is that quick.
 */
async function focus(target: Locator): Promise<void> {
  await expect(async () => {
    await target.focus();
    await expect(target).toBeFocused({ timeout: 100 });
  }).toPass();
}

const saveByKey = (page: Page) =>
  save(page, async () => {
    await focus(page.locator('.flowdrop-navbar__primary-action', { hasText: 'Save' }));
    await page.keyboard.press('Enter');
  });

/** Arrow down the open menu to an entry, as a person would, and press Enter. */
async function choose(page: Page, name: string | RegExp): Promise<void> {
  const wanted = item(page, name);
  await expect(wanted).toBeVisible();
  for (let i = 0; i < 40; i++) {
    if (await wanted.evaluate((el) => el === document.activeElement)) {
      await page.keyboard.press('Enter');
      return;
    }
    await page.keyboard.press('ArrowDown');
  }
  throw new Error(`The arrows do not reach ${name}`);
}

/** Pick the Bus tool from the keyboard. */
async function pickBusTool(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Move view', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('bus-pen')).toBeFocused();
}

async function cursorAt(page: Page): Promise<Point> {
  const of = async (name: string) => Number(await cursor(page).getAttribute(name));
  return [await of('data-x'), await of('data-y')];
}

/** Arrows from where the cursor is to a point: Shift for the long way, then single steps. */
async function arrowTo(page: Page, [x, y]: Point): Promise<void> {
  const [fromX, fromY] = await cursorAt(page);
  for (const [distance, back, on] of [
    [x - fromX, 'ArrowLeft', 'ArrowRight'],
    [y - fromY, 'ArrowUp', 'ArrowDown']
  ] as const) {
    const key = distance < 0 ? back : on;
    const steps = Math.abs(distance) / 10;
    for (let i = 0; i < Math.floor(steps / 5); i++) await page.keyboard.press(`Shift+${key}`);
    for (let i = 0; i < steps % 5; i++) await page.keyboard.press(key);
  }
  await expect.poll(() => cursorAt(page)).toEqual([x, y]);
}

async function drawByKeys(page: Page): Promise<void> {
  await pickBusTool(page);
  const [first, ...rest] = PATH;
  await arrowTo(page, first);
  await page.keyboard.press('Enter');
  for (const point of rest) await arrowTo(page, point);
  await page.keyboard.press('Enter');
  await expect(bus(page)).toHaveCount(1);
}

/** Open the menu of a port: its node is selected first, which makes the pins tab stops. */
async function portMenu(page: Page, id: string): Promise<void> {
  const nodeId = id.split('-')[0];
  await focus(node(page, nodeId));
  await page.keyboard.press('Enter');
  const pin = page.locator(`.svelte-flow__handle[data-handleid="${id}"]`);
  await expect(pin).toHaveAttribute('tabindex', '0');
  await focus(pin);
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeVisible();
}

async function nodeMenu(page: Page, id: string): Promise<void> {
  await focus(node(page, id));
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
}

async function busMenu(page: Page): Promise<void> {
  await busName(page).focus();
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeVisible();
}

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await echoSaves(page);
});

test('the whole sketch by keyboard: the same saved wires as with the pointer', async ({ page }) => {
  // One long story of about sixty actions: more than 30 s on a busy machine.
  test.slow();
  await gotoEditor(page, 'bus-start');
  const before = savedDocument(await saveByKey(page));

  await drawByKeys(page);
  await expect(busName(page)).toBeFocused();
  await expect(said(page)).toHaveText('Bus added.');

  for (const port of [
    'read.1-output-title',
    'read.1-output-body',
    'user.1-output-author',
    'tags.1-output-tags'
  ]) {
    await portMenu(page, port);
    await choose(page, 'Put on bus');
    await expect(page.locator(`[data-testid="bus-wire"][data-for="${port}"]`)).toHaveCount(1);
  }

  for (const [input, line] of [
    ['email.1-input-to', 'author'],
    ['email.1-input-subject', 'title']
  ]) {
    await portMenu(page, input);
    await choose(page, 'Take a line from bus');
    await choose(page, new RegExp(`^${line} `));
    await expect(said(page)).toHaveText(`Send email takes ${line}.`);
  }

  await nodeMenu(page, 'merge.1');
  await choose(page, 'Plug into bus');
  await expect(page.getByTestId('bus-count')).toHaveText('4 lines');

  await portMenu(page, 'sum.1-output-summary');
  await choose(page, 'Put on bus');
  await portMenu(page, 'save.1-input-summary');
  await choose(page, 'Take a line from bus');
  await choose(page, /^summary /);

  const expected = sketch(PATH);
  expect(savedDocument(await saveByKey(page))).toEqual(expected);

  await busName(page).focus();
  for (let i = 0; i < 10; i++) await undo(page);
  await expect(bus(page)).toHaveCount(0);
  expect(savedDocument(await saveByKey(page))).toEqual(before);
  for (let i = 0; i < 10; i++) await redo(page);
  await expect(page.getByTestId('bus-count')).toHaveText('4 lines');
  expect(savedDocument(await saveByKey(page))).toEqual(expected);
});

test('the cursor starts in the middle, the view follows it, Escape cancels', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await pickBusTool(page);
  const canvas = (await page.locator('.svelte-flow').boundingBox())!;
  const spot = (await cursor(page).boundingBox())!;
  expect(Math.abs(spot.x + spot.width / 2 - (canvas.x + canvas.width / 2))).toBeLessThan(10);
  expect(Math.abs(spot.y + spot.height / 2 - (canvas.y + canvas.height / 2))).toBeLessThan(10);

  await page.keyboard.press('Space');
  await expect(said(page)).toHaveText(/^Arrows draw and turn/);
  for (let i = 0; i < 60; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(async () => {
    const now = (await cursor(page).boundingBox())!;
    expect(now.x).toBeGreaterThan(canvas.x);
    expect(now.x + now.width).toBeLessThan(canvas.x + canvas.width);
  }).toPass();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('bus-preview')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('bus-pen')).toHaveCount(0);
  await expect(bus(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Move view', exact: true })).toBeFocused();
});

test('a mouse pick shows no keyboard cursor until an arrow is pressed', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await page.getByRole('button', { name: 'Bus', exact: true }).click();
  await expect(page.getByTestId('bus-pen')).toBeFocused();
  await expect(cursor(page)).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await expect(cursor(page)).toHaveCount(1);
});

test('a bus is one tab stop that says what is on it', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await expect(busName(page)).toHaveAccessibleName('Bus Article fields');
  await expect(busName(page)).toHaveAccessibleDescription(
    /title: from Read article title to .*Send email subject.*\. body: .*Press Enter for the bus menu\./
  );

  const stops: string[] = [];
  await page.locator('.flowdrop-navbar__primary-action').first().focus();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    stops.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        if (el.closest('.fd-bus-plug, .fd-bus__lines, .fd-bus__name')) {
          return `bus:${el.dataset.busName ?? el.className}`;
        }
        return el.classList.contains('svelte-flow__node') ? `node:${el.dataset.id}` : '';
      })
    );
  }
  const onCanvas = stops.filter(Boolean);
  expect(onCanvas.slice(0, 2)).toEqual(['bus:article', 'node:read.1']);
  expect(onCanvas.filter((stop) => stop.startsWith('bus:'))).toHaveLength(1);
});

test('the bus menu, Delete and Escape on the focused bus', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await busName(page).focus();
  for (const key of ['Space', 'Shift+F10', 'ContextMenu']) {
    await page.keyboard.press(key);
    await expect(item(page, 'Reshape')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(busName(page)).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(busName(page)).not.toBeFocused();

  page.on('dialog', (dialog) => void dialog.accept());
  await busName(page).focus();
  await page.keyboard.press('Delete');
  await expect(bus(page)).toHaveCount(0);
  await expect(said(page)).toHaveText('Bus deleted. Its wires stay.');
  await undo(page);
  await expect(bus(page)).toHaveCount(1);
});

test('Reshape: ends and pieces by arrows, Enter keeps one change, Escape puts back', async ({
  page
}) => {
  await gotoEditor(page, 'bus');
  const path = async () =>
    (await saveByKey(page)).metadata.buses!.article as { path: Point[]; pins?: unknown[] };
  const before = (await path()).path;

  await busMenu(page);
  await choose(page, 'Reshape');
  await expect(page.getByTestId('bus-part')).toHaveCount(1);
  await expect(said(page)).toHaveText(
    'Arrows move. Tab picks the next part. Enter keeps, Esc puts back. Last end'
  );
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+Tab');
  await expect(said(page)).toHaveText('Piece 3 of 3');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('bus-part')).toHaveCount(0);
  await expect(busName(page)).toBeFocused();

  const [a, b, c, d] = before;
  expect((await path()).path).toEqual([a, b, [c[0] + 50, c[1]], [d[0] + 50, d[1] - 50]]);
  await busName(page).focus();
  await undo(page);
  expect((await path()).path).toEqual(before);

  await busMenu(page);
  await choose(page, 'Reshape');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Escape');
  await expect(said(page)).toHaveText('Bus put back.');
  expect((await path()).path).toEqual(before);
});

test('wires are pinned, moved, unpinned and removed from the bus menu', async ({ page }) => {
  await gotoEditor(page, 'bus');
  const pins = async () =>
    ((await saveByKey(page)).metadata.buses!.article as { pins?: Array<{ for: string }> }).pins ??
    [];
  const tap = 'email.1-input-subject';
  const point = page.locator(`[data-testid="bus-point"][data-for="${tap}"]`);
  const wireMenu = async () => {
    await busMenu(page);
    await choose(page, /^Wires$/);
    await choose(page, 'title → Send email.subject');
    await expect(menu(page)).toHaveAccessibleName('title → Send email.subject');
  };

  await wireMenu();
  await choose(page, 'Pin here');
  await expect(said(page)).toHaveText('Wire pinned.');
  await expect(point).toHaveAttribute('data-pinned', 'true');
  await expect(busName(page)).toBeFocused();
  const [placed] = await pins();

  // In Reshape, the wire point slides along the bus.
  await busMenu(page);
  await choose(page, 'Reshape');
  for (let i = 0; i < 30; i++) {
    if ((await said(page).textContent()) === 'Wire point: title → Send email.subject') break;
    await page.keyboard.press('Tab');
  }
  await expect(said(page)).toHaveText('Wire point: title → Send email.subject');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Enter');
  const [moved] = await pins();
  expect(moved).not.toEqual(placed);

  await wireMenu();
  await choose(page, 'Unpin');
  expect(await pins()).toEqual([]);

  await wireMenu();
  await choose(page, 'Remove wire');
  await expect(said(page)).toHaveText('Wire removed.');
  expect((await saveByKey(page)).edges).toHaveLength(8);
});

test('what cannot be chosen is reached by the arrows, with its reason', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await portMenu(page, 'read.1-output-title');
  const put = item(page, 'Put on bus Already on the bus');
  await expect(put).toBeDisabled();
  await page.keyboard.press('End');
  await expect(put).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(put).toBeVisible();
  await page.keyboard.press('Escape');

  await busName(page).focus();
  await nodeMenu(page, 'merge.1');
  await choose(page, 'Lines from bus');
  await expect(menu(page)).toHaveAccessibleName('Lines for Merge');
  await page.keyboard.press('Home');
  await expect(item(page, /^title /)).toBeFocused();
});

test('More closes the list it opened', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 300 });
  await gotoEditor(page, 'bus-start');
  const more = page.getByRole('button', { name: 'More', exact: true });
  await more.click();
  await expect(menu(page)).toBeVisible();
  await more.click();
  await expect(menu(page)).toHaveCount(0);
});

test('a read-only bus is still read out', async ({ page }) => {
  await page.goto('/test/editor?workflow=bus&mode=readonly');
  await expect(wires(page)).toHaveCount(8);
  await expect(busName(page)).toHaveRole('group');
  await expect(busName(page)).toHaveAccessibleDescription(/^Lines: title: from Read article/);
  await busName(page).focus();
  await expect(busName(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu(page)).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`axe finds nothing in what the bus adds, ${scheme}`, async ({ page }) => {
    // Nine full scans: more than 30 s on a busy machine.
    test.slow();
    await gotoEditor(page, 'bus');
    await page.evaluate((theme) => {
      for (const el of document.querySelectorAll('html, .flowdrop-root')) {
        el.setAttribute('data-theme', theme);
      }
    }, scheme);
    const check = async (include: string) => {
      const { violations } = await new AxeBuilder({ page }).include(include).analyze();
      expect(
        violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
        include
      ).toEqual([]);
    };

    await check('.svelte-flow__viewport-back');
    await check('.svelte-flow__viewport-front');
    await check('[data-testid="canvas-toolbox"]');

    await busMenu(page);
    await check('[role="menu"]');
    await choose(page, /^Wires$/);
    await check('[role="menu"]');
    await page.keyboard.press('Escape');

    await portMenu(page, 'read.1-output-title');
    await check('[role="menu"]');
    await page.keyboard.press('Escape');
    await nodeMenu(page, 'merge.1');
    await choose(page, 'Lines from bus');
    await check('[role="menu"]');
    await page.keyboard.press('Escape');

    await pickBusTool(page);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Shift+ArrowRight');
    await check('.svelte-flow__zoom');
    await check('.svelte-flow__viewport-front');
  });
}
