/**
 * E2E Test: reshaping, pinning, renaming and deleting a drawn bus.
 *
 * `?workflow=bus` has the path (420,-60) (420,620) (960,620) (960,40), named
 * "Article fields".
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';

type Point = [number, number];

const PATH: Point[] = [
  [420, -60],
  [420, 620],
  [960, 620],
  [960, 40]
];

const bus = (page: Page) => page.getByTestId('bus');
const name = (page: Page) => page.getByTestId('bus-name');
const end = (page: Page, index: 0 | 1) =>
  page.locator(`[data-testid="bus-end"][data-end="${index}"]`);
const point = (page: Page, handle: string) =>
  page.locator(`[data-testid="bus-point-area"][data-for="${handle}"]`);
const dot = (page: Page, handle: string) =>
  page.locator(`[data-testid="bus-point"][data-for="${handle}"]`);
const edges = (page: Page) => page.locator('.svelte-flow__edge');
const selectedNodes = (page: Page) => page.locator('.svelte-flow__node.selected');
const view = (page: Page) => page.locator('.svelte-flow__viewport').getAttribute('style');
const cards = (page: Page) =>
  page.locator('.svelte-flow__node').evaluateAll((all) => all.map((n) => n.style.transform));
const menu = (page: Page) => page.getByRole('menu');
const item = (page: Page, label: string) => page.getByRole('menuitem', { name: label });
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

/** The corners of the drawn path, in flow coordinates. */
async function corners(page: Page): Promise<Point[]> {
  const d = await page
    .getByTestId('bus-piece')
    .evaluateAll((pieces) => pieces.map((piece) => piece.getAttribute('d')!));
  const pairs = d.map((piece) =>
    piece
      .replace('M ', '')
      .split(' L ')
      .map((pair) => pair.split(',').map(Number) as Point)
  );
  return [pairs[0][0], ...pairs.map((pair) => pair[1])];
}

/** Where a flow point is on screen. */
async function onScreen(page: Page, [x, y]: Point): Promise<{ x: number; y: number }> {
  return bus(page)
    .first()
    .evaluate(
      (svg: SVGSVGElement, at) => {
        const spot = new DOMPoint(at.x, at.y).matrixTransform(svg.getScreenCTM()!);
        return { x: spot.x, y: spot.y };
      },
      { x, y }
    );
}

async function press(page: Page, at: Point): Promise<void> {
  const from = await onScreen(page, at);
  await page.mouse.click(from.x, from.y);
}

async function drag(page: Page, ...points: Point[]): Promise<void> {
  const screen = await Promise.all(points.map((at) => onScreen(page, at)));
  await page.mouse.move(screen[0].x, screen[0].y);
  await page.mouse.down();
  for (const to of screen.slice(1)) await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

interface Saved {
  edges: unknown[];
  metadata: { buses?: Record<string, { label: string; path: Point[]; pins?: unknown[] }> };
}

/** The next save, as the backend gets it. */
async function save(page: Page): Promise<Saved> {
  const request = page.waitForRequest(
    (r) => /\/api\/flowdrop\/workflows/.test(r.url()) && ['POST', 'PUT'].includes(r.method())
  );
  await page.locator('.flowdrop-navbar__primary-action', { hasText: 'Save' }).click();
  return (await request).postDataJSON();
}

test.describe('Editing a bus', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
    await page.route('**/api/flowdrop/workflows**', async (route) => {
      if (!['POST', 'PUT'].includes(route.request().method())) return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: route.request().postDataJSON() })
      });
    });
    await gotoEditor(page, 'bus');
    await expect(end(page, 1)).toBeAttached();
  });

  test('an end lengthens and shortens the bus, turning corners, as one edit each', async ({
    page
  }) => {
    const before = await save(page);

    await drag(page, [960, 40], [960, -60]);
    expect(await corners(page)).toEqual([...PATH.slice(0, 3), [960, -60]]);
    await drag(page, [960, -60], [960, 200]);
    expect(await corners(page)).toEqual([...PATH.slice(0, 3), [960, 200]]);
    // Sideways from the end: a corner.
    await drag(page, [960, 200], [960, 150], [1150, 150]);
    expect(await corners(page)).toEqual([...PATH.slice(0, 3), [960, 150], [1150, 150]]);
    // The first end too.
    await drag(page, [420, -60], [420, 40]);
    expect((await corners(page))[0]).toEqual([420, 40]);

    const after = await save(page);
    expect(after.edges).toEqual(before.edges);
    expect(after.metadata.buses!.article.path).toEqual(await corners(page));

    for (let i = 0; i < 4; i++) await undo(page);
    await expect.poll(() => corners(page)).toEqual(PATH);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(() => corners(page)).toEqual([...PATH.slice(0, 3), [960, -60]]);
  });

  test('a drag that would leave too little keeps the bus as it was', async ({ page }) => {
    await page.getByRole('button', { name: 'Bus', exact: true }).click();
    await drag(page, [500, 500], [700, 500]);
    const piece = page.locator('[data-testid="bus"]').last().getByTestId('bus-piece');
    await expect(piece).toHaveAttribute('d', 'M 500,500 L 700,500');

    await drag(page, [700, 500], [520, 500]);
    await expect(piece).toHaveAttribute('d', 'M 500,500 L 700,500');
    // Nothing was added to the history: one undo takes the drawing itself away.
    await undo(page);
    await expect(bus(page)).toHaveCount(1);
  });

  test('a straight piece moves sideways and neighbours follow, without panning or selecting', async ({
    page
  }) => {
    const before = await save(page);
    const transform = await view(page);
    const places = await cards(page);
    const from = await onScreen(page, [420, 220]);
    const to = await onScreen(page, [480, 260]);

    await page.mouse.move(from.x, from.y);
    await expect(page.getByTestId('bus-piece').first()).toHaveCSS('cursor', 'ew-resize');
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await expect(page.locator('.svelte-flow__selection')).toHaveCount(0);
    // Shown while dragging, not yet saved.
    await expect.poll(() => corners(page)).toEqual([[480, -60], [480, 620], ...PATH.slice(2)]);
    await page.mouse.up();

    expect(await view(page)).toBe(transform);
    expect(await cards(page)).toEqual(places);
    await expect(selectedNodes(page)).toHaveCount(0);
    await expect(bus(page)).not.toHaveAttribute('data-selected');

    // A level piece moves up and down.
    await expect(page.getByTestId('bus-piece').nth(1)).toHaveCSS('cursor', 'ns-resize');
    await drag(page, [600, 620], [650, 560]);
    expect((await corners(page)).slice(1, 3)).toEqual([
      [480, 560],
      [960, 560]
    ]);

    // A double-click on the bus does not zoom.
    const still = await view(page);
    const spot = await onScreen(page, [480, 220]);
    await page.mouse.dblclick(spot.x, spot.y);
    await page.waitForTimeout(400);
    expect(await view(page)).toBe(still);

    expect((await save(page)).edges).toEqual(before.edges);
    await undo(page);
    await undo(page);
    await expect.poll(() => corners(page)).toEqual(PATH);
  });

  test('Esc during a drag puts everything back', async ({ page }) => {
    const from = await onScreen(page, [420, 220]);
    const to = await onScreen(page, [480, 220]);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await expect.poll(async () => (await corners(page))[0]).toEqual([480, -60]);
    await page.keyboard.press('Escape');
    await expect.poll(() => corners(page)).toEqual(PATH);
    await page.mouse.move(to.x + 40, to.y, { steps: 4 });
    await page.mouse.up();
    expect(await corners(page)).toEqual(PATH);
    await undo(page);
    expect(await corners(page)).toEqual(PATH);
  });

  test('a point dragged along the bus pins the wire; a double-click unpins it', async ({
    page
  }) => {
    const before = await save(page);
    const title = 'read.1-output-title';
    const transform = await view(page);
    const at = async (): Promise<Point> => [
      Number(await dot(page, title).getAttribute('cx')),
      Number(await dot(page, title).getAttribute('cy'))
    ];
    const free = await at();

    await point(page, title).hover();
    await expect(page.getByRole('tooltip')).toHaveText('Drag to pin this wire in place');
    await drag(page, free, [420, 300]);
    await expect(dot(page, title)).toHaveAttribute('data-pinned', 'true');
    expect(await at()).toEqual([420, 300]);
    expect(await view(page)).toBe(transform);
    await point(page, title).hover();
    await expect(page.getByRole('tooltip')).toHaveText('Pinned here. Double-click to unpin.');

    let saved = await save(page);
    expect(saved.edges).toEqual(before.edges);
    expect(saved.metadata.buses!.article.pins).toEqual([{ for: title, at: [420, 300] }]);

    // The pin stays on the path when the path moves.
    await drag(page, [420, 220], [380, 220]);
    expect(await at()).toEqual([380, 300]);
    expect((await save(page)).metadata.buses!.article.pins).toEqual([
      { for: title, at: [380, 300] }
    ]);
    await undo(page);
    await expect.poll(at).toEqual([420, 300]);

    await point(page, title).dblclick();
    await expect(dot(page, title)).not.toHaveAttribute('data-pinned');
    expect(await at()).toEqual(free);
    expect(await view(page)).toBe(transform);
    saved = await save(page);
    expect(saved.edges).toEqual(before.edges);
    expect(saved.metadata.buses!.article.pins).toBeUndefined();
    await undo(page);
    await expect(dot(page, title)).toHaveAttribute('data-pinned', 'true');
  });

  test('the wire of a plugged card is pinned the same way, and Unpin all lets every wire follow', async ({
    page
  }) => {
    await drag(
      page,
      [420, Number(await dot(page, 'merge.1-input-title').getAttribute('cy'))],
      [420, 250]
    );
    await drag(
      page,
      [420, Number(await dot(page, 'read.1-output-body').getAttribute('cy'))],
      [420, 500]
    );
    await expect(dot(page, 'merge.1-input-title')).toHaveAttribute('data-pinned', 'true');
    await expect(dot(page, 'read.1-output-body')).toHaveAttribute('data-pinned', 'true');

    const spot = await onScreen(page, [600, 620]);
    await page.mouse.click(spot.x, spot.y, { button: 'right' });
    await item(page, 'Unpin all wires').click();
    await expect(page.locator('[data-testid="bus-point"][data-pinned]')).toHaveCount(0);
    await page.mouse.click(spot.x, spot.y, { button: 'right' });
    await expect(menu(page)).toBeVisible();
    await expect(item(page, 'Unpin all wires')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await undo(page);
    await expect(page.locator('[data-testid="bus-point"][data-pinned]')).toHaveCount(2);
  });

  test('a press selects the bus; a card, the empty canvas and Esc let it go', async ({ page }) => {
    const card = page.locator('.svelte-flow__node[data-id="read.1"]');
    await card.click({ position: { x: 100, y: 20 } });
    await expect(selectedNodes(page)).toHaveCount(1);

    await press(page, [420, 220]);
    await expect(bus(page)).toHaveAttribute('data-selected', 'true');
    await expect(selectedNodes(page)).toHaveCount(0);

    await card.click({ position: { x: 100, y: 20 } });
    await expect(bus(page)).not.toHaveAttribute('data-selected');

    await press(page, [420, 220]);
    await page.keyboard.press('Escape');
    await expect(bus(page)).not.toHaveAttribute('data-selected');

    await press(page, [420, 220]);
    await press(page, [700, 250]);
    await expect(bus(page)).not.toHaveAttribute('data-selected');
    // Nothing of this was an edit.
    await expect(page.getByTestId('bus-path')).toHaveCount(1);
    await undo(page);
    await expect.poll(() => corners(page)).toEqual(PATH);
  });

  test('renames from the menu of the name, inline', async ({ page }) => {
    const before = await save(page);
    await name(page).click();
    await expect(item(page, 'Rename')).toBeVisible();
    await item(page, 'Rename').click();
    await expect(menu(page)).toHaveCount(0);
    const field = page.getByRole('textbox', { name: 'Bus name' });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('Article fields');

    await field.fill(' ');
    await field.press('Enter');
    await expect(page.getByText('A bus needs a name')).toBeVisible();
    // Backspace is the field's, not the bus's.
    await field.press('Backspace');
    await expect(bus(page)).toHaveCount(1);
    await field.press('Escape');
    await expect(name(page)).toHaveText('Article fields');

    await name(page).click();
    await item(page, 'Rename').click();
    await field.fill('Fields');
    await field.press('Enter');
    await expect(name(page)).toHaveText('Fields');

    const after = await save(page);
    expect(after.metadata.buses!.article.label).toBe('Fields');
    expect(after.edges).toEqual(before.edges);
    await undo(page);
    await expect(name(page)).toHaveText('Article fields');
  });

  for (const key of ['Delete', 'Backspace']) {
    test(`${key} deletes the selected bus and leaves its wires plain`, async ({ page }) => {
      const before = await save(page);
      await press(page, [420, 220]);
      await page.keyboard.press(key);

      await expect(bus(page)).toHaveCount(0);
      await expect(edges(page)).toHaveCount(9);
      await expect(page.locator('.svelte-flow__node')).toHaveCount(7);
      const after = await save(page);
      expect(after.metadata.buses).toBeUndefined();
      expect(after.edges).toEqual(
        (before.edges as Array<{ data?: Record<string, unknown> }>).map((edge) => {
          const data = { ...edge.data };
          delete data.bus;
          delete data.line;
          const rest = { ...edge, data };
          if (Object.keys(data).length === 0) delete (rest as { data?: unknown }).data;
          return rest;
        })
      );

      await undo(page);
      await expect(bus(page)).toHaveCount(1);
      await expect(edges(page)).toHaveCount(2);
      expect((await save(page)).edges).toEqual(before.edges);
    });
  }

  test('Delete bus in the menu asks first when deleting is to be confirmed', async ({ page }) => {
    await page.evaluate(() =>
      localStorage.setItem(
        'flowdrop-settings',
        JSON.stringify({ behavior: { confirmDelete: true } })
      )
    );
    await gotoEditor(page, 'bus');
    const asked: string[] = [];
    let answer = false;
    page.on('dialog', async (dialog) => {
      asked.push(dialog.message());
      await (answer ? dialog.accept() : dialog.dismiss());
    });

    await name(page).click();
    await item(page, 'Delete bus').click();
    await expect(bus(page)).toHaveCount(1);
    answer = true;
    await name(page).click();
    await item(page, 'Delete bus').click();
    await expect(bus(page)).toHaveCount(0);
    expect(asked).toEqual(Array(2).fill('Delete the bus “Article fields”? Its wires stay.'));
  });

  test('Shift+F10 on the selected bus opens its menu', async ({ page }) => {
    await press(page, [420, 220]);
    await page.keyboard.press('Shift+F10');
    await expect(item(page, 'Delete bus')).toBeVisible();
    await expect(item(page, 'Delete bus')).toHaveCount(1);
  });

  test('Select area, a lock and Test mode leave the bus nothing to take hold of', async ({
    page
  }) => {
    const hits = page.locator(
      '[data-testid="bus-piece"], [data-testid="bus-end"], [data-testid="bus-point-area"]'
    );
    await press(page, [420, 220]);
    await page.getByRole('button', { name: 'Select area' }).click();
    await expect(hits).toHaveCount(0);
    await expect(bus(page)).not.toHaveAttribute('data-selected');
    // A box starts on the bus like anywhere else.
    const from = await onScreen(page, [420, 640]);
    const to = await onScreen(page, [-20, -40]);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
    await expect(selectedNodes(page)).toHaveCount(3);

    await page.getByRole('button', { name: 'Move view' }).click();
    await expect(end(page, 0)).toBeAttached();
    await page.evaluate(() =>
      (window as unknown as { __setLock(on: boolean): void }).__setLock(true)
    );
    await expect(hits).toHaveCount(0);

    await page.goto('/test/editor?workflow=bus&editorMode=test');
    await expect(page.getByTestId('bus-path')).toHaveCount(1);
    await expect(hits).toHaveCount(0);
  });
});

test.describe('Editing a bus by touch', () => {
  test.use({ hasTouch: true });

  test('one finger moves a piece and the view stays', async ({ page, browserName }, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
    test.skip(browserName !== 'chromium', 'Sends touches through the DevTools protocol');
    await gotoEditor(page, 'bus');
    await expect(end(page, 1)).toBeAttached();
    const cdp = await page.context().newCDPSession(page);
    const from = await onScreen(page, [420, 220]);
    const to = await onScreen(page, [480, 220]);
    const transform = await view(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x === undefined ? [] : [{ x, y: from.y }]
      });

    await touch('touchStart', from.x);
    for (let i = 1; i <= 10; i++) await touch('touchMove', from.x + ((to.x - from.x) * i) / 10);
    await touch('touchEnd');

    await expect.poll(async () => (await corners(page))[0]).toEqual([480, -60]);
    expect(await view(page)).toBe(transform);
  });
});
