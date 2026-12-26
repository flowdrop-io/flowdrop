/**
 * E2E Test: the arrow keys move the selected cards, and the move is an edit
 * like any other: saved, marked unsaved and undone.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { save } from './helpers/bus-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';
import { box, boxSelect, card, cardGrip, grab, pick, still, undo } from './helpers/lane-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

const cards = (page: Page) => page.locator('.svelte-flow__node');
const saveButton = (page: Page) => page.getByRole('button', { name: /^Save/ }).first();

async function open(page: Page, query: string): Promise<string[]> {
  await page.goto(`/test/editor?${query}`);
  await expect(cards(page).first()).toBeVisible();
  await still(page);
  return cards(page).evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.id!));
}

const positions = async (page: Page) =>
  Object.fromEntries((await save(page)).nodes.map((node) => [node.id, node.position]));

/** A held key: several presses, one release. */
async function hold(page: Page, key: string, times = 3): Promise<void> {
  for (let i = 0; i < times; i++) await page.keyboard.down(key);
  await page.keyboard.up(key);
}

const redo = (page: Page) => page.keyboard.press('ControlOrMeta+Shift+z');

for (const [workflow, lanes] of [
  ['simple', 'without lanes'],
  ['swimlanes', 'with lanes']
] as const) {
  test(`a held arrow moves a card, unsaved and one undo step, ${lanes}`, async ({ page }) => {
    const [first] = await open(page, `workflow=${workflow}`);
    const before = await positions(page);
    await page.reload();
    await expect(cards(page).first()).toBeVisible();
    await still(page);
    await expect(saveButton(page)).not.toHaveAttribute('data-dirty', 'true');

    await card(page, first).click({ position: { x: 100, y: 12 } });
    await hold(page, 'ArrowRight');
    await expect(saveButton(page)).toHaveAttribute('data-dirty', 'true');

    await undo(page);
    expect((await positions(page))[first]).toEqual(before[first]);
    await redo(page);
    const after = await positions(page);
    expect(after[first].x).toBeGreaterThan(before[first].x);
    expect(after[first].y).toBe(before[first].y);
  });
}

test('several selected cards move together, with Shift too', async ({ page }) => {
  const ids = await open(page, 'workflow=simple');
  const before = await positions(page);
  await pick(page, ...ids);
  await cards(page).first().focus();
  await page.keyboard.down('Shift');
  await hold(page, 'ArrowDown', 1);
  await page.keyboard.up('Shift');
  const after = await positions(page);
  for (const id of ids) {
    expect(after[id].y - before[id].y).toBeGreaterThan(0);
    expect(after[id].x).toBe(before[id].x);
  }
  expect(after[ids[0]].y - before[ids[0]].y).toBe(after[ids[1]].y - before[ids[1]].y);
  await undo(page);
  expect(await positions(page)).toEqual(before);
});

test('wires and buses are as after a mouse drag of the same cards', async ({ page }) => {
  const [first] = await open(page, 'workflow=bus-wires');
  const start = (await positions(page))[first];
  await card(page, first).click({ position: { x: 100, y: 12 } });
  await hold(page, 'ArrowDown');
  const keyed = await save(page);
  const moved = keyed.nodes.find((node) => node.id === first)!.position;
  expect(moved.y).toBeGreaterThan(start.y);

  await undo(page);
  await grab(page, await cardGrip(page, first), moved.x - start.x, moved.y - start.y);
  await page.mouse.up();
  const dragged = await save(page);
  expect(dragged.nodes.map((node) => node.position)).toEqual(
    keyed.nodes.map((node) => node.position)
  );
  expect(keyed.edges).toEqual(dragged.edges);
  expect(keyed.metadata.buses).toEqual(dragged.metadata.buses);
});

for (const query of ['mode=readonly', 'mode=locked', 'lock=1', 'editorMode=test']) {
  for (const workflow of ['simple', 'swimlanes']) {
    test(`arrows change nothing: ${workflow}, ${query}`, async ({ page }) => {
      const [first] = await open(page, `workflow=${workflow}&${query}`);
      await card(page, first).click({ position: { x: 100, y: 12 } });
      await still(page);
      const was = await box(card(page, first));
      await card(page, first).focus();
      await hold(page, 'ArrowRight');
      await page.waitForTimeout(200);
      expect((await box(card(page, first))).x).toBeCloseTo(was.x, 0);
      await expect(page.locator('[data-dirty="true"]')).toHaveCount(0);
    });
  }
}

test('arrows while typing move no card', async ({ page }) => {
  const [first] = await open(page, 'workflow=simple');
  await card(page, first).click({ position: { x: 100, y: 12 } });
  const was = await box(card(page, first));
  await page.getByPlaceholder('Search components').fill('abc');
  await hold(page, 'ArrowLeft');
  expect((await box(card(page, first))).x).toBeCloseTo(was.x, 0);
  await expect(page.locator('[data-dirty="true"]')).toHaveCount(0);
});

for (const [workflow, lanes] of [
  ['simple', 'without lanes'],
  ['swimlanes', 'with lanes']
] as const) {
  test(`arrows from a port inside a card move it for good, and say so, ${lanes}`, async ({
    page
  }) => {
    const [first] = await open(page, `workflow=${workflow}`);
    const before = await positions(page);
    await page.reload();
    await expect(cards(page).first()).toBeVisible();
    await still(page);

    await card(page, first).click({ position: { x: 100, y: 12 } });
    const port = card(page, first).locator('.svelte-flow__handle-right').first();
    await port.focus();
    await expect(port).toBeFocused();
    await hold(page, 'ArrowRight', 1);
    await expect(saveButton(page)).toHaveAttribute('data-dirty', 'true');
    const after = (await positions(page))[first];
    expect(after.x).toBeGreaterThan(before[first].x);
    await expect(page.locator('[aria-live="assertive"]').first()).toHaveText(
      `Moved selected node right. New position, x: ${Math.trunc(after.x)}, y: ${Math.trunc(after.y)}`
    );
  });
}

/**
 * A widget of a node component, with the keys it has of its own. One that keeps
 * the event to itself and one that lets it through.
 */
async function addWidget(page: Page, id: string, role: string, stops: boolean): Promise<void> {
  await card(page, id).evaluate(
    (node, { role, stops }) => {
      const widget = document.createElement('div');
      widget.tabIndex = 0;
      widget.setAttribute('role', role);
      const inner = document.createElement('span');
      inner.tabIndex = 0;
      widget.append(inner);
      widget.addEventListener('keydown', (event) => {
        if (!event.key.startsWith('Arrow')) return;
        widget.dataset.got = `${Number(widget.dataset.got ?? 0) + 1}`;
        widget.dataset.prevented = `${event.defaultPrevented}`;
        if (stops) event.stopPropagation();
      });
      node.append(widget);
      inner.focus();
    },
    { role, stops }
  );
}

for (const [role, stops] of [
  ['slider', true],
  ['slider', false],
  ['listbox', false],
  ['tablist', false]
] as const) {
  const how = stops ? 'keeps' : 'lets through';
  test(`a ${role} in a card that ${how} the arrows has them to itself`, async ({ page }) => {
    const [first] = await open(page, 'workflow=simple');
    await card(page, first).click({ position: { x: 100, y: 12 } });
    const was = await card(page, first).getAttribute('style');
    await addWidget(page, first, role, stops);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    const widget = card(page, first).locator(`[role="${role}"]`);
    await expect(widget).toHaveAttribute('data-got', '2');
    await expect(widget).toHaveAttribute('data-prevented', 'false');
    await page.waitForTimeout(200);
    expect(await card(page, first).getAttribute('style')).toBe(was);
    await expect(page.locator('[data-dirty="true"]')).toHaveCount(0);
  });
}

/** Keep what becomes of each arrow key, to see that the browser's own use is left. */
async function watchArrows(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: KeyboardEvent[] = [];
    Object.assign(window, { seenArrows: seen });
    window.addEventListener(
      'keydown',
      (event) => event.key.startsWith('Arrow') && seen.push(event),
      true
    );
  });
}

const prevented = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { seenArrows: KeyboardEvent[] }).seenArrows.map((e) => e.defaultPrevented)
  );

const MODIFIED = ['Alt+ArrowDown', 'Control+ArrowRight', 'Meta+ArrowDown'];

for (const query of ['workflow=simple', 'workflow=swimlanes', 'workflow=simple&editorMode=test']) {
  for (const what of ['a card', 'a selection box']) {
    test(`arrows with Ctrl, Cmd or Alt move nothing: ${what}, ${query}`, async ({ page }) => {
      const [first] = await open(page, query);
      // Test mode takes no box selection worth the name; the card is enough there.
      test.skip(what === 'a selection box' && query.includes('test'), 'no box in Test mode');
      if (what === 'a card') {
        await card(page, first).click({ position: { x: 100, y: 12 } });
        await card(page, first).focus();
      } else {
        await boxSelect(page, first);
        await page.locator('.svelte-flow__selection-wrapper').focus();
      }
      await still(page);
      const was = await box(card(page, first));
      await watchArrows(page);
      for (const key of MODIFIED) await page.keyboard.press(key);
      await page.waitForTimeout(200);
      expect(await box(card(page, first))).toEqual(was);
      expect(await prevented(page)).toEqual(MODIFIED.map(() => false));
      await expect(page.locator('[data-dirty="true"]')).toHaveCount(0);
    });
  }
}
