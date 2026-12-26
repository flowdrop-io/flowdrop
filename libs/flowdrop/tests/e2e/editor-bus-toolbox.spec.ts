/**
 * E2E Test: the canvas toolbox and drawing a bus.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';

type Point = { x: number; y: number };

const toolbox = (page: Page) => page.getByRole('toolbar', { name: 'Tools', exact: true });
const tool = (page: Page, name: string) => toolbox(page).getByRole('button', { name, exact: true });
const pen = (page: Page) => page.getByTestId('bus-pen');
const paths = (page: Page) => page.getByTestId('bus-path');
const transform = (page: Page) => page.locator('.svelte-flow__viewport').getAttribute('style');

/** A spot of the empty canvas below the cards, on screen. */
async function spot(page: Page, dx = 0, dy = 0): Promise<Point> {
  const box = await page.locator('.svelte-flow').boundingBox();
  if (!box) throw new Error('no canvas');
  return { x: box.x + 160 + dx, y: box.y + box.height - 180 + dy };
}

async function dragPath(page: Page, ...points: Point[]): Promise<void> {
  await page.mouse.move(points[0].x, points[0].y);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 20 });
  await page.mouse.up();
}

/** The points of a drawn path, in flow coordinates. */
async function corners(page: Page, testId = 'bus-path'): Promise<number[][]> {
  const d = await page.getByTestId(testId).last().getAttribute('d');
  return d!
    .replace('M ', '')
    .split(' L ')
    .map((pair) => pair.split(',').map(Number));
}

/** Where a flow point is on screen. */
async function onScreen(page: Page, [x, y]: number[]): Promise<Point> {
  return page
    .getByTestId('bus-path')
    .last()
    .evaluate(
      (path: SVGPathElement, at) => {
        const point = new DOMPoint(at.x, at.y).matrixTransform(path.getScreenCTM()!);
        return { x: point.x, y: point.y };
      },
      { x, y }
    );
}

test.describe('Canvas toolbox', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
    await gotoEditor(page, 'simple');
  });

  test('stands under Edit | Test, with Move view pressed and arrow keys between tools', async ({
    page
  }) => {
    await expect(toolbox(page).getByRole('button')).toHaveCount(4);
    await expect(tool(page, 'Move view')).toHaveAttribute('aria-pressed', 'true');
    await expect(toolbox(page).locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(tool(page, 'Bus')).toHaveAttribute('title', 'Bus');
    await expect(toolbox(page).locator('[tabindex="0"]')).toHaveCount(1);

    const bar = await page.getByRole('radiogroup', { name: 'Editor mode' }).boundingBox();
    const tools = await toolbox(page).boundingBox();
    expect(Math.abs(tools!.x - bar!.x)).toBeLessThan(2);
    expect(tools!.y).toBeGreaterThan(bar!.y + bar!.height);

    await tool(page, 'Move view').focus();
    await page.keyboard.press('ArrowDown');
    await expect(tool(page, 'Select area')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(tool(page, 'Bus')).toHaveAttribute('aria-pressed', 'true');
    await expect(toolbox(page).locator('[tabindex="0"]')).toHaveCount(1);
  });

  test('keeps the fitted cards clear of itself', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await page.locator('.svelte-flow__controls-fitview').click();
    const tools = await toolbox(page).boundingBox();
    await expect
      .poll(async () => {
        const boxes = await page
          .locator('.svelte-flow__node')
          .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().left));
        return Math.min(...boxes);
      })
      .toBeGreaterThan(tools!.x + tools!.width);
  });

  test('puts what does not fit under More', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 260 });
    await expect(tool(page, 'More')).toBeVisible();
    await tool(page, 'More').click();
    await page.getByRole('menuitem', { name: 'Bus' }).click();
    await expect(pen(page)).toBeAttached();
  });

  test('Move view is as before: a drag moves the view, Shift+drag selects', async ({ page }) => {
    const before = await transform(page);
    const from = await spot(page);
    await dragPath(page, from, { x: from.x + 60, y: from.y + 30 });
    await expect.poll(() => transform(page)).not.toBe(before);
    await expect(page.locator('.svelte-flow__node.selected')).toHaveCount(0);

    await page.keyboard.down('Shift');
    const canvas = (await page.locator('.svelte-flow').boundingBox())!;
    const corner = { x: canvas.x + 70, y: canvas.y + 70 };
    const opposite = { x: canvas.x + canvas.width - 70, y: canvas.y + canvas.height - 100 };
    // The first drag moved the cards; fit them back in.
    await page.locator('.svelte-flow__controls-fitview').click();
    await page.waitForTimeout(400);
    await dragPath(page, corner, opposite);
    await page.keyboard.up('Shift');
    await expect(page.locator('.svelte-flow__node.selected')).toHaveCount(2);
  });

  test('Select area selects with a plain drag, stays, and the wheel still zooms', async ({
    page
  }) => {
    await tool(page, 'Select area').click();
    const before = await transform(page);
    const canvas = (await page.locator('.svelte-flow').boundingBox())!;
    const from = { x: canvas.x + 70, y: canvas.y + 70 };
    await dragPath(page, from, {
      x: canvas.x + canvas.width - 70,
      y: canvas.y + canvas.height - 100
    });

    await expect(page.locator('.svelte-flow__node.selected')).toHaveCount(2);
    expect(await transform(page)).toBe(before);
    await expect(tool(page, 'Select area')).toHaveAttribute('aria-pressed', 'true');

    await page.mouse.move((await spot(page)).x, (await spot(page)).y);
    await page.mouse.wheel(0, -200);
    await expect.poll(() => transform(page)).not.toBe(before);
  });

  test('draws a bus by a drag with a corner, and goes back to Move view', async ({ page }) => {
    await tool(page, 'Bus').click();
    const from = await spot(page);
    await page.mouse.move(from.x, from.y);
    await expect(page.getByRole('tooltip')).toHaveText('Press and drag to draw the bus');
    await page.mouse.down();
    await page.mouse.move(from.x + 300, from.y, { steps: 20 });
    await page.mouse.move(from.x + 300, from.y + 120, { steps: 20 });
    await expect(page.getByRole('tooltip')).toHaveText('Let go to finish');
    await expect(page.getByTestId('bus-preview-path')).toBeVisible();
    await page.mouse.up();

    await expect(paths(page)).toHaveCount(1);
    expect(await corners(page)).toHaveLength(3);
    await expect(page.getByTestId('bus-name')).toHaveText('Bus');
    await expect(pen(page)).toHaveCount(0);
    await expect(tool(page, 'Move view')).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('ControlOrMeta+z');
    await expect(paths(page)).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(paths(page)).toHaveCount(1);
  });

  test('draws by clicks, finished on the last point or with Enter, with names of their own', async ({
    page
  }) => {
    await tool(page, 'Bus').click();
    const a = await spot(page);
    const b = { x: a.x + 300, y: a.y };
    const c = { x: a.x + 300, y: a.y + 120 };
    for (const point of [a, b, c]) await page.mouse.click(point.x, point.y);
    await expect(page.getByRole('tooltip')).toHaveText('Click here to finish');
    await expect(paths(page)).toHaveCount(0);
    await page.mouse.click(c.x, c.y);
    await expect(paths(page)).toHaveCount(1);
    expect(await corners(page)).toHaveLength(3);

    await tool(page, 'Bus').click();
    await page.mouse.click(a.x, a.y + 90);
    await page.mouse.click(b.x, b.y + 90);
    await page.keyboard.press('Enter');
    await expect(paths(page)).toHaveCount(2);
    await expect(page.getByTestId('bus-name')).toHaveText(['Bus', 'Bus 2']);
  });

  test('Esc drops what is drawn, and Esc again leaves the tool', async ({ page }) => {
    await tool(page, 'Bus').click();
    const a = await spot(page);
    await page.mouse.click(a.x, a.y);
    await page.mouse.move(a.x + 200, a.y);
    await expect(page.getByTestId('bus-preview-path')).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('bus-preview')).toHaveCount(0);
    await expect(tool(page, 'Bus')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(tool(page, 'Move view')).toHaveAttribute('aria-pressed', 'true');
    await expect(paths(page)).toHaveCount(0);
  });

  test('a drag that is too short says so and stays ready', async ({ page }) => {
    await tool(page, 'Bus').click();
    const a = await spot(page);
    await dragPath(page, a, { x: a.x + 14, y: a.y });
    await expect(page.getByText('That was too short').first()).toBeVisible();
    await expect(page.getByTestId('bus-preview')).toHaveCount(0);
    await expect(pen(page)).toBeAttached();
    await expect(paths(page)).toHaveCount(0);
  });

  test('a press on a card starts a bus and leaves the card and the view alone', async ({
    page
  }) => {
    const card = page.locator('.svelte-flow__node').first();
    const box = (await card.boundingBox())!;
    const before = await transform(page);
    await tool(page, 'Bus').click();
    const from = { x: box.x + 40, y: box.y + 20 };
    await dragPath(page, from, { x: from.x, y: from.y + 250 });

    await expect(paths(page)).toHaveCount(1);
    expect(await card.boundingBox()).toEqual(box);
    expect(await transform(page)).toBe(before);
    await expect(page.locator('.svelte-flow__node.selected')).toHaveCount(0);
  });

  test('right button and middle of a drag: nothing is added', async ({ page }) => {
    await tool(page, 'Bus').click();
    const a = await spot(page);
    await page.mouse.click(a.x, a.y, { button: 'right' });
    await expect(page.getByTestId('bus-preview')).toHaveCount(0);
    await expect(page.getByRole('menu')).toHaveCount(0);

    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 200, a.y, { steps: 10 });
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.mouse.up();
    await expect(page.getByTestId('bus-preview')).toHaveCount(0);
    await expect(paths(page)).toHaveCount(0);
  });

  test('lands on the 10 px grid under the pointer at another zoom and after panning', async ({
    page
  }) => {
    const start = await spot(page);
    await dragPath(page, start, { x: start.x + 37, y: start.y - 23 });
    await page.mouse.move(start.x, start.y);
    await page.mouse.wheel(0, -150);
    await tool(page, 'Bus').click();
    const zoomed = await transform(page);
    // The wheel still zooms while drawing.
    const a = await spot(page);
    await page.mouse.move(a.x, a.y);
    await page.mouse.wheel(0, 60);
    await expect.poll(() => transform(page)).not.toBe(zoomed);
    await page.waitForTimeout(300);
    const b = { x: a.x + 313, y: a.y + 4 };
    await dragPath(page, a, b);

    await expect(paths(page)).toHaveCount(1);
    const points = await corners(page);
    expect(points.flat().filter((value) => value % 10 !== 0)).toEqual([]);
    const zoom = Number((await transform(page))!.match(/scale\(([\d.]+)\)/)![1]);
    expect(zoom).not.toBe(1);
    for (const [at, under] of [
      [points[0], a],
      [points[points.length - 1], { x: b.x, y: a.y }]
    ] as const) {
      const screen = await onScreen(page, at);
      expect(Math.abs(screen.x - under.x)).toBeLessThanOrEqual(5 * zoom + 1);
      expect(Math.abs(screen.y - under.y)).toBeLessThanOrEqual(5 * zoom + 1);
    }
  });

  test('a lock or Test mode takes it away, and an unfinished drawing with it', async ({ page }) => {
    await tool(page, 'Bus').click();
    const a = await spot(page);
    await page.mouse.click(a.x, a.y);
    await page.evaluate(() =>
      (window as unknown as { __setLock(on: boolean): void }).__setLock(true)
    );
    await expect(toolbox(page)).toHaveCount(0);
    await expect(pen(page)).toHaveCount(0);
    await page.evaluate(() =>
      (window as unknown as { __setLock(on: boolean): void }).__setLock(false)
    );
    await expect(tool(page, 'Move view')).toHaveAttribute('aria-pressed', 'true');

    await tool(page, 'Bus').click();
    await page.getByRole('radio', { name: 'Test' }).click();
    await expect(toolbox(page)).toHaveCount(0);
    await expect(pen(page)).toHaveCount(0);
    await page.getByRole('radio', { name: 'Edit' }).click();
    await expect(tool(page, 'Move view')).toHaveAttribute('aria-pressed', 'true');
  });

  for (const [name, query] of [
    ['a locked editor', 'lock=1'],
    ['a read-only editor', 'mode=readonly'],
    ['a host that hides it', 'toolbox=0']
  ]) {
    test(`is not there in ${name}`, async ({ page }) => {
      await page.goto(`/test/editor?${query}`);
      await expect(page.locator('.svelte-flow__node').first()).toBeVisible();
      await expect(toolbox(page)).toHaveCount(0);
    });
  }
});

test.describe('Drawing a bus by touch', () => {
  test.use({ hasTouch: true });

  test('one finger draws and the view stays; two fingers zoom', async ({
    page,
    browserName
  }, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
    test.skip(browserName !== 'chromium', 'Sends touches through the DevTools protocol');
    await gotoEditor(page, 'simple');
    const cdp = await page.context().newCDPSession(page);
    const touch = async (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      ...at: Array<[number, number]>
    ) => {
      await cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: at.map(([x, y], id) => ({ x, y, id }))
      });
    };
    const from = await spot(page);

    await tool(page, 'Bus').click();
    const before = await transform(page);
    await touch('touchStart', [from.x, from.y]);
    for (let i = 1; i <= 10; i++) await touch('touchMove', [from.x + i * 30, from.y]);
    await expect(page.getByTestId('bus-preview-path')).toHaveCount(1);
    await touch('touchEnd');
    await expect(paths(page)).toHaveCount(1);
    expect(await transform(page)).toBe(before);

    await tool(page, 'Bus').click();
    await touch('touchStart', [from.x, from.y]);
    await touch('touchStart', [from.x, from.y], [from.x + 200, from.y]);
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', [from.x - i * 10, from.y], [from.x + 200 + i * 10, from.y]);
    }
    await touch('touchEnd');
    await expect.poll(() => transform(page)).not.toBe(before);
    await expect(page.getByTestId('bus-preview')).toHaveCount(0);
    await expect(paths(page)).toHaveCount(1);
  });
});

test.describe('Buses that cannot be read', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
    await gotoEditor(page, 'bus-later');
  });

  test('a drawn bus is refused, and said', async ({ page }) => {
    await tool(page, 'Bus').click();
    const from = await spot(page);
    await dragPath(page, from, { x: from.x + 240, y: from.y });

    await expect(page.locator('.flowdrop-toast-headline').first()).toHaveText(
      'Buses cannot be changed'
    );
    await expect(pen(page)).toHaveCount(0);
    await expect(paths(page)).toHaveCount(0);
  });
});
