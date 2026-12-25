/**
 * E2E Test: who gets a key or a press around a drawn bus. The focused thing
 * does; the host page keeps its own keys; a drawing under way takes Backspace.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';
import { echoSaves, PATH, save } from './helpers/bus-helpers';
import type { Point } from './helpers/bus-helpers';

const bus = (page: Page) => page.getByTestId('bus');
const busName = (page: Page) => page.getByTestId('bus-name');
const node = (page: Page, id: string) => page.locator(`.svelte-flow__node[data-id="${id}"]`);
const nodes = (page: Page) => page.locator('.svelte-flow__node');
const grip = (page: Page, id: string) =>
  page.locator(`[data-testid="bus-plug-grip"][data-node="${id}"]`);
const menu = (page: Page) => page.getByRole('menu');
const item = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name });
const said = (page: Page) => page.locator('.fd-bus-said');
const tool = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function onScreen(page: Page, [x, y]: Point): Promise<{ x: number; y: number }> {
  return page.locator('.svelte-flow__viewport').evaluate(
    (viewport: HTMLElement, at) => {
      const box = viewport.parentElement!.getBoundingClientRect();
      const matrix = new DOMMatrix(getComputedStyle(viewport).transform);
      const spot = matrix.transformPoint(new DOMPoint(at.x, at.y));
      return { x: box.x + spot.x, y: box.y + spot.y };
    },
    { x, y }
  );
}

async function clickAt(page: Page, at: Point): Promise<void> {
  const spot = await onScreen(page, at);
  await page.mouse.click(spot.x, spot.y);
}

async function drawByClicks(page: Page): Promise<void> {
  await tool(page, 'Bus').click();
  for (const point of [...PATH, PATH[PATH.length - 1]]) await clickAt(page, point);
  await expect(bus(page)).toHaveCount(1);
}

/** One output on the bus, for a plug to have something to add. */
async function putTitleOnBus(page: Page): Promise<void> {
  await page.locator('.svelte-flow__handle[data-handleid="read.1-output-title"]').click();
  await clickAt(page, [420, 300]);
  await expect(page.getByTestId('bus-wire')).toHaveCount(1);
}

/** Something of the host page beside the editor, with the keys it gets. */
async function hostElement(page: Page, tag: 'input' | 'div'): Promise<() => Promise<string[]>> {
  await page.evaluate((name) => {
    const element = document.createElement(name);
    element.id = 'host';
    element.tabIndex = 0;
    element.style.cssText = 'position:fixed;top:0;right:0;width:8em;height:2em;z-index:9999';
    const keys: string[] = [];
    element.addEventListener('keydown', (event) => keys.push(event.key));
    (window as unknown as { __hostKeys: string[] }).__hostKeys = keys;
    document.body.append(element);
  }, tag);
  await page.locator('#host').focus();
  return () => page.evaluate(() => (window as unknown as { __hostKeys: string[] }).__hostKeys);
}

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await echoSaves(page);
});

test('a card reached after drawing a bus keeps its own menu and Delete', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await drawByClicks(page);
  await expect(busName(page)).toBeFocused();

  await node(page, 'merge.1').focus();
  await expect(bus(page)).not.toHaveAttribute('data-selected');
  await page.keyboard.press('Shift+F10');
  await expect(item(page, /Configure/)).toBeVisible();
  await expect(item(page, 'Delete bus')).toHaveCount(0);
  await page.keyboard.press('Escape');

  page.on('dialog', (dialog) => void dialog.accept());
  await node(page, 'merge.1').focus();
  await page.keyboard.press('Backspace');
  await expect(bus(page)).toHaveCount(1);
});

test('a button of the canvas does not delete the selected bus', async ({ page }) => {
  await gotoEditor(page, 'bus');
  page.on('dialog', (dialog) => void dialog.accept());
  await busName(page).focus();
  await page.keyboard.press('Shift+F10');
  await page.keyboard.press('Escape');
  await tool(page, 'Move view').focus();
  await page.keyboard.press('Delete');
  await page.locator('.svelte-flow__panel button').first().focus();
  await page.keyboard.press('Delete');
  await expect(bus(page)).toHaveCount(1);
});

test('keys pressed on the host page stay with the host while drawing', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await tool(page, 'Bus').click();
  await clickAt(page, PATH[0]);
  await clickAt(page, PATH[1]);
  const keys = await hostElement(page, 'div');
  for (const key of ['Enter', 'Escape', 'ArrowDown', 'Backspace']) await page.keyboard.press(key);
  expect(await keys()).toEqual(['Enter', 'Escape', 'ArrowDown', 'Backspace']);
  await expect(bus(page)).toHaveCount(0);
  await expect(page.getByTestId('bus-preview')).toHaveCount(1);
});

test('Escape in a host field is not taken while a port is in hand', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await page.locator('.svelte-flow__handle[data-handleid="merge.1-output-merged"]').click();
  await expect(page.getByTestId('bus-offer')).toHaveCount(1);
  const keys = await hostElement(page, 'input');
  await page.keyboard.press('Escape');
  expect(await keys()).toEqual(['Escape']);
});

test('without a bus, Escape with a port in hand still reaches the host', async ({ page }) => {
  await gotoEditor(page, 'simple');
  await page.locator('.svelte-flow__handle.source').first().click();
  await page.evaluate(() =>
    document.addEventListener('keydown', (event) => (document.title = `got ${event.key}`))
  );
  await page.keyboard.press('Escape');
  await expect(page).toHaveTitle('got Escape');
});

test('a click elsewhere puts a clicked port down', async ({ page }) => {
  await gotoEditor(page, 'bus');
  const port = page.locator('.svelte-flow__handle[data-handleid="merge.1-output-merged"]');
  for (const elsewhere of [() => clickAt(page, [200, 700]), () => node(page, 'user.1').click()]) {
    await port.click();
    await expect(page.getByTestId('bus-offer')).toHaveCount(1);
    await elsewhere();
    await expect(page.getByTestId('bus-offer')).toHaveCount(0);
  }
  await busName(page).click();
  await expect(item(page, 'Reshape')).toBeVisible();
});

// Click to connect with a far target: a port, then something that is not a port, then the other.
for (const { workflow, between } of [
  { workflow: 'bus-start', between: ['Fit View', 'Zoom Out', 'the empty canvas'] },
  { workflow: 'bus-wires', between: ['Fit View', 'Zoom Out'] }
]) {
  for (const elsewhere of between) {
    test(`a clicked port stays in hand over ${elsewhere}, ${workflow}`, async ({ page }) => {
      await gotoEditor(page, workflow);
      const port = (id: string) => page.locator(`.svelte-flow__handle[data-handleid="${id}"]`);
      const edges = page.locator('.svelte-flow__edge');
      await expect(edges.first()).toBeAttached();
      const before = await edges.count();

      await port('read.1-output-body').click();
      if (elsewhere === 'the empty canvas') await clickAt(page, [420, 250]);
      else await page.getByRole('button', { name: elsewhere }).click();
      await port('email.1-input-subject').click();
      await expect(edges).toHaveCount(before + 1);
    });
  }
}

test('Backspace and Delete while drawing leave the selected card', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await node(page, 'user.1').click();
  await tool(page, 'Bus').click();
  await clickAt(page, PATH[0]);
  await clickAt(page, PATH[1]);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await expect(nodes(page)).toHaveCount(7);
  await expect(page.getByTestId('bus-preview')).toHaveCount(1);
});

test('reshaping goes on after the window loses focus, and says when it is put back', async ({
  page
}) => {
  await gotoEditor(page, 'bus');
  await busName(page).focus();
  await page.keyboard.press('Enter');
  await item(page, 'Reshape').click();
  await page.keyboard.press('Shift+ArrowUp');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByTestId('bus-part')).toHaveCount(1);
  await node(page, 'user.1').focus();
  await expect(page.getByTestId('bus-part')).toHaveCount(0);
  await expect(said(page)).toHaveText('Bus put back.');

  await busName(page).focus();
  await page.keyboard.press('Enter');
  await item(page, 'Reshape').click();
  await clickAt(page, [200, 700]);
  await expect(said(page)).toHaveText('Bus put back.');
});

test('each arrow says what it did, and a dropped drawing says so', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await tool(page, 'Bus').click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(said(page)).toHaveText('Right 50.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(said(page)).toHaveText('Down 50. Bus 50 long.');
  await page.keyboard.press('Escape');
  await expect(said(page)).toHaveText('Drawing dropped.');

  await page.keyboard.press('Escape');
  await drawByClicks(page);
  await busName(page).focus();
  await page.keyboard.press('Enter');
  await item(page, 'Reshape').click();
  await page.keyboard.press('Shift+ArrowUp');
  await expect(said(page)).toHaveText(/^Up 50\. Bus \d+ long\.$/);
  // The last piece is upright: it only moves sideways.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('ArrowUp');
  await expect(said(page)).toHaveText('Cannot go further.');
});

test('the focus stays on the canvas after a bus is deleted', async ({ page }) => {
  await gotoEditor(page, 'bus');
  page.on('dialog', (dialog) => void dialog.accept());
  await busName(page).focus();
  await page.keyboard.press('Delete');
  await expect(bus(page)).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.activeElement !== document.body &&
          !!document.activeElement?.querySelector('.svelte-flow')
      )
    )
    .toBe(true);
});

test('a held key is one press', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await tool(page, 'Bus').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(page.getByTestId('bus-preview')).toHaveCount(1);
  await expect(page.getByText('That was too short')).toHaveCount(0);

  await page.goto('/test/editor?workflow=bus');
  await busName(page).focus();
  await page.keyboard.down('Enter');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(menu(page)).toBeVisible();
  await expect(page.getByTestId('bus-name-input')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Enter held to keep a reshape does not go on to open the menu.
  await page.keyboard.press('Enter');
  await item(page, 'Reshape').click();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(page.getByTestId('bus-part')).toHaveCount(0);
  await expect(menu(page)).toHaveCount(0);
});

test('with Select area the bus keeps its keys and a box starts on its name', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await tool(page, 'Select area').click();
  await expect(busName(page)).toHaveRole('button');
  await busName(page).focus();
  await page.keyboard.press('Enter');
  await expect(item(page, 'Reshape')).toBeVisible();
  await page.keyboard.press('Escape');

  const name = (await busName(page).boundingBox())!;
  await page.mouse.move(name.x + name.width / 2, name.y + name.height / 2);
  await page.mouse.down();
  const corner = await onScreen(page, [-20, -80]);
  await page.mouse.move(corner.x, corner.y, { steps: 10 });
  await expect(page.locator('.svelte-flow__selection')).toBeVisible();
  await page.mouse.up();
});

test('a selected card is plugged in from the middle of its grip', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await drawByClicks(page);
  await putTitleOnBus(page);
  await node(page, 'merge.1').click();
  await expect(node(page, 'merge.1')).toHaveClass(/selected/);
  const box = (await grip(page, 'merge.1').boundingBox())!;
  const to = await onScreen(page, [420, 40]);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await expect(grip(page, 'merge.1')).toHaveCount(0);
});

test('plugging while an input is being typed keeps the typing and the new inputs', async ({
  page
}) => {
  await gotoEditor(page, 'bus-start');
  await drawByClicks(page);
  await putTitleOnBus(page);
  await node(page, 'merge.1').focus();
  await page.keyboard.press('Shift+F10');
  await item(page, /Configure/).click();

  const panel = page.locator('.config-panel').first();
  await panel.getByRole('button', { name: /add/i }).first().click();
  await panel.getByRole('textbox', { name: /name/i }).last().fill('mine');
  const label = panel.getByRole('textbox', { name: /label/i }).last();
  await label.click();
  await page.keyboard.type('A');

  // Dragged: the press leaves the focus where it is.
  const from = (await grip(page, 'merge.1').boundingBox())!;
  const to = await onScreen(page, [420, 300]);
  await page.mouse.move(from.x + 4, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await expect(grip(page, 'merge.1')).toHaveCount(0);
  await page.keyboard.type('B');
  await page.keyboard.press('Tab');

  const saved = await save(page);
  const merge = saved.nodes.find((candidate) => candidate.id === 'merge.1')!;
  expect(merge.data.config.dynamicInputs).toMatchObject([
    { name: 'mine', label: 'A' },
    { name: 'title' }
  ]);
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });

  test('one finger on a wire of the bus moves the view', async ({
    page,
    browserName
  }, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
    test.skip(browserName !== 'chromium', 'Sends touches through the DevTools protocol');
    await gotoEditor(page, 'bus');
    const view = () =>
      page.locator('.svelte-flow__viewport').evaluate((el: HTMLElement) => el.style.transform);
    const from = await page
      .locator('[data-testid="bus-wire-hit"][data-for="email.1-input-subject"]')
      .evaluate((path: SVGPathElement) => {
        const at = path.getPointAtLength(path.getTotalLength() / 2);
        const spot = new DOMPoint(at.x, at.y).matrixTransform(path.getScreenCTM()!);
        return { x: spot.x, y: spot.y };
      });
    const before = await view();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x === undefined ? [] : [{ x, y: from.y }]
      });
    await touch('touchStart', from.x);
    for (let i = 1; i <= 10; i++) await touch('touchMove', from.x + i * 10);
    await touch('touchEnd');
    await expect.poll(view).not.toBe(before);
  });
});
