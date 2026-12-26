/**
 * E2E Test: connecting to a drawn bus.
 *
 * `?workflow=bus-start` has the cards without a bus; `?workflow=bus` has the
 * bus with everything on it. Both put the same path: (420,-60) (420,620)
 * (960,620) (960,40).
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gotoEditor } from './helpers/editor-helpers';
import { echoSaves, PATH, save, savedDocument as document, sketch } from './helpers/bus-helpers';
import type { Point } from './helpers/bus-helpers';

type Spot = { x: number; y: number };

const bus = (page: Page) => page.getByTestId('bus');
const wires = (page: Page) => page.getByTestId('bus-wire');
const wire = (page: Page, handle: string) =>
  page.locator(`[data-testid="bus-wire"][data-for="${handle}"]`);
const edges = (page: Page) => page.locator('.svelte-flow__edge');
const node = (page: Page, id: string) => page.locator(`.svelte-flow__node[data-id="${id}"]`);
const grip = (page: Page, id: string) =>
  page.locator(`[data-testid="bus-plug-grip"][data-node="${id}"]`);
const menu = (page: Page) => page.getByRole('menu');
const item = (page: Page, label: string | RegExp) => page.getByRole('menuitem', { name: label });
// The test page mounts a toast area of its own beside the editor, so each shows twice.
const toast = (page: Page, text: string) => page.getByText(text, { exact: true }).first();
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const redo = (page: Page) => page.keyboard.press('ControlOrMeta+Shift+z');

async function centre(page: Page, selector: string): Promise<Spot> {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const handle = (page: Page, id: string) =>
  centre(page, `.svelte-flow__handle[data-handleid="${id}"]`);

/** Where a flow point is on screen. */
async function onScreen(page: Page, [x, y]: Point): Promise<Spot> {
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

async function drag(page: Page, from: Spot, ...to: Spot[]): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const spot of to) await page.mouse.move(spot.x, spot.y, { steps: 10 });
  await page.mouse.up();
}

async function dropPort(page: Page, port: string, at: Point): Promise<void> {
  await drag(page, await handle(page, port), await onScreen(page, at));
}

async function clickAt(page: Page, at: Point): Promise<void> {
  const spot = await onScreen(page, at);
  await page.mouse.click(spot.x, spot.y);
}

// Room for the cards to be fitted large enough to show the ports that have no wire.
test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await echoSaves(page);
});

async function drawBus(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Bus', exact: true }).click();
  const [first, ...rest] = await Promise.all(PATH.map((at) => onScreen(page, at)));
  await drag(page, first, ...rest);
  await expect(bus(page)).toHaveCount(1);
}

test('the whole sketch: from no bus to saved wires, and back and forth', async ({ page }) => {
  // One long story of about sixty actions: more than 30 s on a busy machine.
  test.slow();
  await gotoEditor(page, 'bus-start');
  const before = document(await save(page));

  await drawBus(page);
  for (const port of [
    'read.1-output-title',
    'read.1-output-body',
    'user.1-output-author',
    'tags.1-output-tags'
  ]) {
    await dropPort(page, port, [420, 300]);
    await expect(wire(page, port)).toHaveCount(1);
  }
  await expect(toast(page, 'tags is on the bus')).toBeVisible();

  for (const [input, line] of [
    ['email.1-input-to', 'author'],
    ['email.1-input-subject', 'title']
  ]) {
    await dropPort(page, input, [420, 300]);
    await expect(menu(page)).toBeVisible();
    await item(page, new RegExp(`^${line} `)).click();
    await expect(wire(page, input)).toHaveCount(1);
  }

  await drag(page, await centre(page, '[data-node="merge.1"]'), await onScreen(page, [420, 40]));
  await expect(page.getByTestId('bus-count')).toHaveText('4 lines');
  await expect(toast(page, 'Plugged in 4 lines')).toBeVisible();
  await expect(toast(page, 'Output mode set to object.')).toBeVisible();
  await expect(grip(page, 'merge.1')).toHaveCount(0);

  await dropPort(page, 'sum.1-output-summary', [960, 300]);
  await dropPort(page, 'save.1-input-summary', [960, 300]);
  await item(page, /^summary /).click();

  // summary comes after the merge node: listed with the reason, but not counted.
  await expect(page.getByTestId('bus-spare')).toHaveCount(0);
  await page.getByRole('button', { name: 'Merge takes 4 lines', exact: true }).click();
  await expect(
    item(page, /^summary Would loop: Summarise depends on this node Add$/)
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);

  const expected = sketch(PATH);
  expect(document(await save(page))).toEqual(expected);

  // Draw, four lines, two taken, plug, summary on and taken.
  const steps = 10;
  for (let i = 0; i < steps; i++) await undo(page);
  await expect(bus(page)).toHaveCount(0);
  expect(document(await save(page))).toEqual(before);
  for (let i = 0; i < steps; i++) await redo(page);
  await expect(page.getByTestId('bus-count')).toHaveText('4 lines');
  expect(document(await save(page))).toEqual(expected);
});

test('click a port or a plug, then the bus', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await drawBus(page);

  const title = await handle(page, 'read.1-output-title');
  await page.mouse.click(title.x, title.y);
  await expect(page.getByTestId('bus-offer')).toBeAttached();
  await clickAt(page, [420, 300]);
  await expect(wire(page, 'read.1-output-title')).toHaveCount(1);
  await expect(page.getByTestId('bus-offer')).toHaveCount(0);
  // The click put the port down and did not select the bus.
  await expect(bus(page)).not.toHaveAttribute('data-selected');

  const to = await handle(page, 'email.1-input-to');
  await page.mouse.click(to.x, to.y);
  await clickAt(page, [420, 300]);
  await expect(menu(page)).toHaveAccessibleName('Take which line for to?');
  await expect(item(page, /^title /)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(wire(page, 'email.1-input-to')).toHaveCount(1);

  // Escape puts the port down: the next press is the bus's again.
  await page.mouse.click(title.x, title.y);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('bus-offer')).toHaveCount(0);
  await clickAt(page, [420, 300]);
  await expect(bus(page)).toHaveAttribute('data-selected', 'true');

  await grip(page, 'merge.1').click();
  await expect(page.getByTestId('bus-offer')).toBeAttached();
  await clickAt(page, [420, 300]);
  await expect(page.getByTestId('bus-count')).toHaveText('1 line');
});

test('the menu says when there is no line, and Escape closes it', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await drawBus(page);
  await dropPort(page, 'email.1-input-to', [420, 300]);
  await expect(item(page, 'No lines yet. Drop an output on the bus first.')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);

  await drag(page, await centre(page, '[data-node="merge.1"]'), await onScreen(page, [420, 40]));
  await expect(toast(page, 'Nothing to plug in')).toBeVisible();
  await expect(grip(page, 'merge.1')).toBeVisible();
});

test('a trigger output and an output already on the bus are refused aloud', async ({ page }) => {
  await gotoEditor(page, 'bus-start');
  await drawBus(page);
  await dropPort(page, 'read.1-output-done', [420, 300]);
  await expect(toast(page, 'Only data can go on a bus')).toBeVisible();
  await expect(wires(page)).toHaveCount(0);

  await dropPort(page, 'read.1-output-title', [420, 300]);
  await dropPort(page, 'read.1-output-title', [420, 450]);
  await expect(toast(page, 'title is already on the bus')).toBeVisible();
  await expect(wires(page)).toHaveCount(1);
});

test('lines a plugged node takes are added, taken off and unplugged in its list', async ({
  page
}) => {
  await gotoEditor(page, 'bus');
  const open = () => page.getByRole('button', { name: /^Merge takes/ }).click();

  await open();
  await item(page, 'body from Read article Take off').click();
  await expect(page.getByTestId('bus-count')).toHaveText('3 lines');
  // The connection stays, as a plain wire on the canvas.
  await expect(page.locator('.svelte-flow__edge[data-id*="body"]')).toHaveCount(1);
  expect((await save(page)).edges).toHaveLength(9);
  // body is back on offer; summary comes after the merge node, so it is not counted.
  await expect(page.getByTestId('bus-spare')).toHaveText('+1');
  await open();
  await item(page, 'body from Read article Add').click();
  await expect(page.getByTestId('bus-count')).toHaveText('4 lines');

  await open();
  await item(page, 'Unplug').click();
  await expect(page.getByTestId('bus-cable')).toHaveCount(0);
  // The keyboard goes on from the canvas, not from the top of the page.
  await expect(page.locator('body')).not.toBeFocused();
  await expect(grip(page, 'merge.1')).toBeVisible();
  // The connections stay, as plain wires.
  expect((await save(page)).edges).toHaveLength(9);
  await undo(page);
  await expect(page.getByTestId('bus-count')).toHaveText('4 lines');
});

test('the bus menu lists its lines with who takes each, and removes one', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await page.getByTestId('bus-name').click();
  await expect(item(page, 'title to Send email, Merge Remove')).toBeVisible();
  await expect(item(page, 'body to Merge Remove')).toBeVisible();
  await item(page, 'title to Send email, Merge Remove').click();
  await expect(wire(page, 'read.1-output-title')).toHaveCount(0);
  await expect(wire(page, 'email.1-input-subject')).toHaveCount(0);
  await expect(page.getByTestId('bus-count')).toHaveText('3 lines');
  expect((await save(page)).edges).toHaveLength(9);
  await undo(page);
  await expect(page.getByTestId('bus-count')).toHaveText('4 lines');
});

test('a click on a wire or its point removes that wire', async ({ page }) => {
  await gotoEditor(page, 'bus');
  const tap = 'email.1-input-subject';
  const point = `[data-testid="bus-point-area"][data-for="${tap}"]`;

  const at = await centre(page, point);
  await page.mouse.click(at.x, at.y);
  await expect(menu(page)).toHaveAccessibleName('title → Send email.subject');
  await item(page, 'Remove wire').click();
  await expect(wire(page, tap)).toHaveCount(0);
  await expect(wire(page, 'read.1-output-title')).toHaveCount(1);
  expect((await save(page)).edges).toHaveLength(8);
  await undo(page);
  await expect(wire(page, tap)).toHaveCount(1);

  // The wire itself, half-way to its port.
  const port = await handle(page, tap);
  const half = { x: (port.x + at.x) / 2, y: port.y };
  // After the undo the cards are measured again before the wire is back in place.
  await expect
    .poll(() =>
      page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.getAttribute('data-for'),
        [half.x, half.y]
      )
    )
    .toBe(tap);
  await page.mouse.click(half.x, half.y, { button: 'right' });
  await expect(item(page, 'Remove wire')).toBeVisible();
  await page.keyboard.press('Escape');

  // The wire of a source takes its line with it.
  const source = await centre(
    page,
    '[data-testid="bus-point-area"][data-for="read.1-output-body"]'
  );
  await page.mouse.click(source.x, source.y);
  await item(page, 'Remove from bus').click();
  await expect(wire(page, 'read.1-output-body')).toHaveCount(0);
  await expect(page.getByTestId('bus-count')).toHaveText('3 lines');
});

test('an input of a plugged card put on the bus gets its own wire', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await page.getByRole('button', { name: /^Merge takes/ }).click();
  await item(page, 'Unplug').click();
  await expect(page.getByTestId('bus-cable')).toHaveCount(0);
  await dropPort(page, 'merge.1-input-body', [420, 340]);
  await item(page, /^body /).click();
  await expect(wire(page, 'merge.1-input-body')).toHaveCount(1);
  await expect(page.getByTestId('bus-cable')).toHaveCount(0);

  // Plugging in adds the lines that are left, and leaves that wire alone.
  await grip(page, 'merge.1').click();
  await clickAt(page, [420, 340]);
  await expect(page.getByTestId('bus-count')).toHaveText('3 lines');
  await expect(wire(page, 'merge.1-input-body')).toHaveCount(1);
});

test('a plugged card, deleted, takes its cable with it', async ({ page }) => {
  await gotoEditor(page, 'bus');
  await node(page, 'merge.1').click({ position: { x: 100, y: 20 } });
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('bus-cable')).toHaveCount(0);
  const saved = await save(page);
  expect(saved.edges).toHaveLength(3);
  expect(saved.metadata.buses!.article).not.toHaveProperty('plugs');
  await undo(page);
  await expect(page.getByTestId('bus-count')).toHaveText('4 lines');
});

for (const proximity of [false, true]) {
  test(`where a drop lands, with proximity connect ${proximity ? 'on' : 'off'}`, async ({
    page
  }) => {
    if (proximity) {
      await page.addInitScript(() =>
        localStorage.setItem(
          'flowdrop-settings',
          JSON.stringify({ editor: { proximityConnect: true } })
        )
      );
    }
    await gotoEditor(page, 'bus-start');
    await drawBus(page);
    const title = 'read.1-output-title';

    // The empty canvas, out of reach of the bus: nothing.
    await dropPort(page, title, [420 - 60, 300]);
    // A card over the bus: the card wins.
    const card = (await node(page, 'email.1').boundingBox())!;
    await drag(page, await handle(page, title), { x: card.x + 40, y: card.y + 15 });
    await expect(wires(page)).toHaveCount(0);
    await expect(edges(page)).toHaveCount(2);

    // Within reach of the bus, not on it.
    const near = await onScreen(page, [420, 300]);
    await drag(page, await handle(page, title), { x: near.x + 20, y: near.y });
    await expect(wires(page)).toHaveCount(1);
  });
}

test('a port near the bus wins over it', async ({ page }) => {
  await gotoEditor(page, 'bus');
  const port = await handle(page, 'save.1-input-article');
  const zoom = (await onScreen(page, [1, 0])).x - (await onScreen(page, [0, 0])).x;
  // Bring the upright piece next to Save's inputs, grabbed where no wire crosses it.
  const from = await onScreen(page, [960, 500]);
  const to = { x: port.x - 16 * zoom, y: from.y };
  await drag(page, from, to);
  const tags = await handle(page, 'tags.1-output-tags');
  await drag(page, tags, { x: port.x - 6, y: port.y });
  await expect(edges(page)).toHaveCount(3);
  await expect(wires(page)).toHaveCount(8);
});

for (const [name, button, presses] of [
  ['far out', 'Zoom Out', 3],
  ['close in', 'Zoom In', 3]
] as const) {
  test(`drops land ${name}`, async ({ page }) => {
    await gotoEditor(page, 'bus-start');
    await drawBus(page);
    for (let i = 0; i < presses; i++) await page.getByRole('button', { name: button }).click();
    await page.waitForTimeout(500);
    // The wired ports are there at every zoom. Reach is in screen px, so is the same.
    const near = await onScreen(page, [420, 60]);
    const merged = await handle(page, 'merge.1-output-merged');
    await drag(page, merged, { x: near.x + 40, y: near.y });
    await expect(wires(page)).toHaveCount(0);
    await drag(page, merged, { x: near.x + 20, y: near.y });
    await expect(wires(page)).toHaveCount(1);
  });
}

for (const [name, query] of [
  ['a locked editor', 'lock=1'],
  ['a read-only editor', 'mode=readonly']
]) {
  test(`${name} takes nothing`, async ({ page }) => {
    await page.goto(`/test/editor?workflow=bus&${query}`);
    await expect(wires(page)).toHaveCount(8);
    await expect(page.getByTestId('bus-plug-grip')).toHaveCount(0);
    await expect(page.getByTestId('bus-wire-hit')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Merge takes/ })).toHaveCount(0);

    const port = await handle(page, 'save.1-input-article');
    await drag(page, port, await onScreen(page, [420, 300]));
    await page.mouse.click(port.x, port.y);
    await clickAt(page, [420, 300]);
    await expect(menu(page)).toHaveCount(0);
  });
}

test('an input with two lines offers both of their wires', async ({ page }) => {
  await gotoEditor(page, 'bus');
  const port = 'email.1-input-subject';
  await dropPort(page, port, [420, 300]);
  await item(page, /^body /).click();
  await expect(wire(page, port)).toHaveCount(2);
  // One label for the two wires, which lie on each other.
  await expect(page.locator(`[data-testid="bus-line-name"][data-for="${port}"]`)).toHaveText(
    'title, body'
  );

  const point = page.locator(`[data-testid="bus-point-area"][data-for="${port}"]`).last();
  const both = [item(page, /^title → Send email/), item(page, /^body → Send email/)];
  await point.click({ button: 'right' });
  for (const entry of both) await expect(entry).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);

  // Either wire can be reached: the second here, the first below.
  await point.click();
  await both[1].click();
  await item(page, 'Take off the bus').click();
  await expect(wire(page, port)).toHaveCount(1);
  let saved = document(await save(page)).edges;
  expect(saved).toContain('read.1-output-title > email.1-input-subject (article.title)');
  expect(saved).toContain('read.1-output-body > email.1-input-subject');

  await undo(page);
  await expect(wire(page, port)).toHaveCount(2);
  await point.click();
  await both[0].click();
  await item(page, 'Take off the bus').click();
  await expect(wire(page, port)).toHaveCount(1);
  saved = document(await save(page)).edges;
  expect(saved).toContain('read.1-output-title > email.1-input-subject');
  expect(saved).toContain('read.1-output-body > email.1-input-subject (article.body)');
});
