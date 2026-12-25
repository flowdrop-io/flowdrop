/**
 * E2E Test: Tidy up around a drawn bus.
 *
 * The bus runs between the columns of both fixtures, where tidying would otherwise put cards.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';
import { PATH } from './helpers/bus-helpers';

/** Every card's position, in flow coordinates. */
const positions = (page: Page) =>
  page
    .locator('.svelte-flow__node')
    .evaluateAll((nodes: HTMLElement[]) =>
      nodes.map((node) => `${node.dataset.id} ${node.style.transform}`)
    );

/** The cards a piece of the drawn path runs through, as they are on screen. */
const cardsOnBus = (page: Page) =>
  page.evaluate(() => {
    const path = document.querySelector<SVGPathElement>('[data-testid="bus-path"]')!;
    const matrix = path.getScreenCTM()!;
    const points = [];
    for (let at = 0; at <= path.getTotalLength(); at += 2) {
      points.push(path.getPointAtLength(at).matrixTransform(matrix));
    }
    return [...document.querySelectorAll<HTMLElement>('.svelte-flow__node')]
      .filter((node) => {
        const box = node.getBoundingClientRect();
        return points.some(
          (p) => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom
        );
      })
      .map((node) => node.dataset.id);
  });

/** The positions once the cards have stopped gliding to them. */
async function settled(page: Page): Promise<string[]> {
  let last: string[] = [];
  await expect
    .poll(
      async () => {
        const previous = last;
        last = await positions(page);
        return String(last) === String(previous);
      },
      { intervals: [300] }
    )
    .toBe(true);
  return last;
}

async function tidyTwice(page: Page): Promise<void> {
  const before = await positions(page);
  await page.keyboard.press('Shift+Alt+T');
  await expect.poll(() => positions(page)).not.toEqual(before);
  const tidied = await settled(page);
  // The bus is drawn again from where the cards came to rest.
  await expect.poll(() => cardsOnBus(page)).toEqual([]);
  await page.keyboard.press('Shift+Alt+T');
  await expect(page.getByText(/already tidy/i).first()).toBeVisible();
  expect(await settled(page)).toEqual(tidied);
}

test.use({ viewport: { width: 1600, height: 900 } });

test.describe('Tidy up around a drawn bus', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  });

  test('puts no card on the bus, and a second time changes nothing', async ({ page }) => {
    await gotoEditor(page, 'bus');
    await expect(page.getByTestId('bus-path')).toHaveCount(1);
    expect(await cardsOnBus(page)).toEqual([]);
    await tidyTwice(page);
  });

  test('keeps clear of a bus that was just drawn', async ({ page }) => {
    await gotoEditor(page, 'bus-start');
    await page.getByRole('button', { name: 'Bus', exact: true }).click();
    const viewport = page.locator('.svelte-flow__viewport');
    const [first, ...rest] = await viewport.evaluate((element: HTMLElement, path) => {
      const box = element.parentElement!.getBoundingClientRect();
      const matrix = new DOMMatrix(getComputedStyle(element).transform);
      return path.map(([x, y]) => {
        const spot = matrix.transformPoint(new DOMPoint(x, y));
        return { x: box.x + spot.x, y: box.y + spot.y };
      });
    }, PATH);
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (const spot of rest) await page.mouse.move(spot.x, spot.y, { steps: 10 });
    await page.mouse.up();
    await expect(page.getByTestId('bus')).toHaveCount(1);
    await tidyTwice(page);
  });

  test('layout auto draws the bus anew around the cards, and one undo brings all back', async ({
    page
  }) => {
    await gotoEditor(page, 'bus');
    const path = () => page.getByTestId('bus-path').getAttribute('d');
    const before = { cards: await positions(page), path: await path() };
    await page.getByRole('button', { name: 'Console' }).click();
    const input = page.locator('.console-input__field');
    await input.fill('layout auto');
    await input.press('Enter');
    await expect.poll(path).not.toBe(before.path);
    await settled(page);
    await expect.poll(() => cardsOnBus(page)).toEqual([]);
    // Every line is still on the bus.
    await expect(page.getByTestId('bus-wire')).toHaveCount(8);

    await input.blur();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(path).toBe(before.path);
    expect(await settled(page)).toEqual(before.cards);
  });

  test('with several nodes selected the broom tidies only those', async ({ page }) => {
    await gotoEditor(page, 'bus');
    const before = await positions(page);
    const nodes = page.locator('.svelte-flow__node');
    const ids = await nodes.evaluateAll((all: HTMLElement[]) => all.map((n) => n.dataset.id!));
    // Two cards put too close first, so there is something to tidy.
    await page.getByRole('button', { name: 'Console' }).click();
    const input = page.locator('.console-input__field');
    const last = ids[ids.length - 1];
    await input.fill(`move ${last} to 4000, 2000`);
    await input.press('Enter');
    await input.fill(`move ${ids[0]} to 4300, 2040`);
    await input.press('Enter');
    await page.getByRole('button', { name: 'Fit View' }).click();
    await settled(page);
    const start = await settled(page);
    expect(start).not.toEqual(before);

    await page.locator(`.svelte-flow__node[data-id="${last}"]`).click();
    // By what the browser says it is, as xyflow decides.
    const modifier = await page.evaluate(() =>
      navigator.userAgent.includes('Mac') ? 'Meta' : 'Control'
    );
    await page.keyboard.down(modifier);
    // Not a real click: Control-click opens the menu on a Mac.
    await page
      .locator(`.svelte-flow__node[data-id="${ids[0]}"]`)
      .dispatchEvent('click', { bubbles: true });
    await page.keyboard.up(modifier);
    const broom = page.getByRole('button', { name: 'Tidy 2 nodes' });
    await broom.click();
    await expect.poll(() => positions(page)).not.toEqual(start);
    const after = await settled(page);
    const moved = after
      .filter((place, i) => place !== start[i])
      .map((place) => place.split(' ')[0]);
    expect(moved.every((id) => [ids[0], last].includes(id))).toBe(true);
    expect(moved.length).toBeGreaterThan(0);
  });
});
