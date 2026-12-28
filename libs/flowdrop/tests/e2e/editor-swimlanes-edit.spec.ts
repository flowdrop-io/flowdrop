/**
 * E2E Test: editing drawn lanes with the pointer.
 */

import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  card,
  cardGrip,
  grab,
  listed,
  openLanes,
  position,
  saved,
  undo,
  wires,
  box,
  boxSelect,
  pick,
  centre,
  lanes,
  laneName,
  nameInput,
  sets,
  shape,
  title,
  zoomOf,
  onScreen
} from './helpers/lane-helpers';
import { setupEditorApiMocks } from './helpers/editor-helpers';

test.use({ viewport: { width: 1600, height: 900 } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  await setupEditorApiMocks(page);
});

/** The label at the cursor; the card's own tip is a tooltip too. */
const laneHint = (page: Page) => page.getByRole('tooltip', { name: /^(Into |Out of )/ });

test.describe('cards', () => {
  test('the card does not tell about itself while it is dragged', async ({ page }) => {
    await openLanes(page);
    const tip = page.getByRole('tooltip', { name: /Double-click to configure/ });
    const grip = await cardGrip(page, 'take.1');
    await page.mouse.move(grip.x, grip.y);
    await expect(tip).toBeVisible();
    await page.mouse.down();
    await expect(tip).toHaveCount(0);
    await page.mouse.up();

    // Pressed before the tip has opened: it does not open during the drag.
    await page.mouse.move(5, 5);
    await grab(page, grip, 0, 200);
    await page.waitForTimeout(600);
    await expect(tip).toHaveCount(0);
    await page.mouse.up();
  });

  test('the lit lane stays quiet: a light fill and a thin outline', async ({ page }) => {
    await openLanes(page);
    await grab(page, await cardGrip(page, 'take.1'), 0, 400);
    const look = await page.getByTestId('swimlane-lit').evaluate((lit) => {
      const style = getComputedStyle(lit);
      return {
        outline: parseFloat(style.borderTopWidth),
        fill: Number(/\/\s*([\d.]+)\)|,\s*([\d.]+)\)$/.exec(style.backgroundColor)?.[1] ?? 1)
      };
    });
    expect(look.outline).toBe(1);
    expect(look.fill).toBeLessThanOrEqual(0.04);
    await page.mouse.up();
  });

  test('the words at the pointer flip over near the right edge, on one line', async ({ page }) => {
    await openLanes(page);
    const grip = await cardGrip(page, 'take.1');
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    const pointer = { x: 1590, y: grip.y };
    await page.mouse.move(pointer.x, pointer.y, { steps: 12 });
    const hint = page.getByRole('tooltip', { name: 'Out of the lanes' });
    await expect(hint).toBeVisible();
    await expect
      .poll(async () => (await box(hint)).x + (await box(hint)).width)
      .toBeLessThan(pointer.x);
    expect((await box(hint)).height).toBeLessThan(40);
    // Over the card's own tip, which may open during the drag.
    await expect(hint).toHaveCSS('z-index', '1001');
    await page.mouse.up();
  });

  test('a drag into another lane says so, moves the card there and is one undo step', async ({
    page
  }) => {
    await openLanes(page);
    const before = await saved(page);
    await grab(page, await cardGrip(page, 'take.1'), 0, 400);
    await expect(laneHint(page)).toHaveText('Into Finance and accounting');
    await expect(page.getByTestId('swimlane-lit')).toBeVisible();
    await expect(page.getByTestId('swimlane-from')).toBeVisible();
    await page.mouse.up();
    await expect(laneHint(page)).toHaveCount(0);
    await expect(page.getByTestId('swimlane-from')).toHaveCount(0);

    const after = await saved(page);
    expect(listed(after).finance).toEqual(['invoice.1', 'take.1']);
    expect(listed(after).sales).toEqual([]);
    expect(wires(after)).toEqual(wires(before));

    await undo(page);
    const undone = await saved(page);
    expect(listed(undone)).toEqual(listed(before));
    expect(position(undone, 'take.1')).toEqual(position(before, 'take.1'));
  });

  test('a drag inside its lane says nothing', async ({ page }) => {
    await openLanes(page);
    await grab(page, await cardGrip(page, 'take.1'), 120, 20);
    await expect(page.getByTestId('swimlane-from')).toBeVisible();
    await expect(laneHint(page)).toHaveCount(0);
    await expect(page.getByTestId('swimlane-lit')).toHaveCount(0);
    await page.mouse.up();
    expect(listed(await saved(page)).sales).toEqual(['take.1']);
  });

  test('a drag to the empty canvas takes it out', async ({ page }) => {
    await openLanes(page);
    await grab(page, await cardGrip(page, 'pack.1'), 500, 0);
    await expect(laneHint(page)).toHaveText('Out of the lanes');
    await page.mouse.up();
    expect(listed(await saved(page)).warehouse).toEqual(['pick.1']);
  });

  test('a card dropped on another goes to a free place and its lane grows', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    const under = position(before, 'pick.1');
    const take = position(before, 'take.1');
    await grab(page, await cardGrip(page, 'take.1'), under.x - take.x, under.y - take.y);
    await page.mouse.up();
    const after = await saved(page);
    expect(listed(after).warehouse).toEqual(['pick.1', 'pack.1', 'take.1']);
    const [a, b] = [await box(card(page, 'take.1')), await box(card(page, 'pick.1'))];
    expect(a.y >= b.y + b.height || b.y >= a.y + a.height).toBe(true);
    expect(after.metadata.swimlanes!.order.lanes[1].size).toBeGreaterThan(200);
    await undo(page);
    expect((await saved(page)).metadata.swimlanes!.order.lanes[1].size).toBe(200);
  });

  test('a selection moves as one and keeps its arrangement', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await pick(page, 'pick.1', 'pack.1');
    await grab(page, await cardGrip(page, 'pick.1'), 0, 200);
    await expect(laneHint(page)).toHaveText('Into Finance and accounting');
    await page.mouse.up();
    const after = await saved(page);
    expect(listed(after).finance).toEqual(['invoice.1', 'pick.1', 'pack.1']);
    expect(position(after, 'pack.1').x - position(after, 'pick.1').x).toBe(
      position(before, 'pack.1').x - position(before, 'pick.1').x
    );
    await undo(page);
    expect(listed(await saved(page))).toEqual(listed(before));
  });

  test('a box selection is dragged into another lane', async ({ page }) => {
    await openLanes(page);
    await boxSelect(page, 'pick.1', 'pack.1');
    const wrapper = await box(page.locator('.svelte-flow__selection-wrapper'));
    await grab(page, { x: wrapper.x + wrapper.width / 2, y: wrapper.y + 6 }, 0, 200);
    await page.mouse.up();
    expect(listed(await saved(page)).finance).toEqual(['invoice.1', 'pick.1', 'pack.1']);
  });

  test('the menu moves a card and takes it out', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await card(page, 'take.1').click({ button: 'right', position: { x: 100, y: 12 } });
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitemradio', { name: 'Sales (Order handling)' })).toBeChecked();
    await menu.getByRole('menuitemradio', { name: 'Warehouse (Order handling)' }).click();
    expect(listed(await saved(page)).warehouse).toEqual(['pick.1', 'pack.1', 'take.1']);
    await undo(page);
    expect(listed(await saved(page))).toEqual(listed(before));

    await card(page, 'take.1').click({ button: 'right', position: { x: 100, y: 12 } });
    await menu.getByRole('menuitem', { name: 'Take out of the lanes' }).click();
    const out = await saved(page);
    expect(listed(out).sales).toEqual([]);
    expect(wires(out)).toEqual(wires(before));
  });

  test('the menu of a selection moves every card', async ({ page }) => {
    await openLanes(page);
    await boxSelect(page, 'pick.1', 'pack.1');
    await page.locator('.svelte-flow__selection-wrapper').click({ button: 'right' });
    await page.getByRole('menuitemradio', { name: 'Sales (Order handling)' }).click();
    expect(listed(await saved(page)).sales).toEqual(['take.1', 'pick.1', 'pack.1']);
  });

  test('a copy joins the lane it lands on, in one step', async ({ page }) => {
    await openLanes(page);
    await card(page, 'take.1').click({ button: 'right', position: { x: 100, y: 12 } });
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(page.locator('.svelte-flow__node')).toHaveCount(6);
    await expect
      .poll(async () => (await page.getByRole('group', { name: 'Sales, 2 steps' }).count()) === 1)
      .toBe(true);
    await undo(page);
    await expect(page.locator('.svelte-flow__node')).toHaveCount(5);
    await expect(page.getByRole('group', { name: 'Sales, 1 step' })).toBeAttached();
  });

  for (const way of ['clicked', 'dragged'] as const) {
    test(`a step ${way} from the sidebar joins its lane, in one step`, async ({ page }) => {
      await openLanes(page);
      await page.locator('.flowdrop-details', { hasText: 'Processing' }).locator('summary').click();
      const item = page.locator('.flowdrop-node-item:visible').first();
      if (way === 'clicked') {
        // Right of the selected card, so in its lane.
        await card(page, 'take.1').click({ position: { x: 100, y: 12 } });
        await item.click();
      } else {
        const lane = await box(page.getByRole('group', { name: /^Sales/ }));
        const pane = await box(page.locator('.svelte-flow__pane'));
        await item.dragTo(page.locator('.svelte-flow__pane'), {
          targetPosition: { x: lane.x - pane.x + lane.width * 0.7, y: lane.y - pane.y + 20 }
        });
      }
      await expect(page.getByRole('group', { name: 'Sales, 2 steps' })).toBeAttached();
      await undo(page);
      await expect(page.locator('.svelte-flow__node')).toHaveCount(5);
      await expect(page.getByRole('group', { name: 'Sales, 1 step' })).toBeAttached();
    });
  }

  test('a new caption joins the lane when it is saved', async ({ page }) => {
    await openLanes(page, '&caption=1');
    const lane = await box(page.getByRole('group', { name: /^Sales/ }));
    await page.mouse.click(lane.x + lane.width * 0.7, lane.y + 20, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Add caption' }).click();
    await expect(page.getByRole('textbox', { name: 'Caption text' })).toBeFocused();
    await page.keyboard.type('Orders');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('group', { name: 'Sales, 1 step and 1 caption' })).toBeAttached();
    await undo(page);
    await expect(page.locator('.svelte-flow__node')).toHaveCount(5);
  });

  test('a locked or read-only canvas has no lane entries', async ({ page }) => {
    await openLanes(page, '&editorMode=test');
    await card(page, 'take.1').click({ button: 'right', position: { x: 100, y: 12 } });
    await expect(page.getByRole('menuitemradio')).toHaveCount(0);
  });
});

const at = ({ x, y }: { x: number; y: number }) => [x, y] as const;

test.describe('lanes', () => {
  /** Positions of the cards of the set `order`. */
  const spots = (document: Awaited<ReturnType<typeof saved>>) =>
    ['take.1', 'pick.1', 'pack.1', 'invoice.1'].map((id) => position(document, id));

  test('a title drag moves the set and its cards, live, as one step', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    const zoom = await zoomOf(page);
    const card0 = await box(card(page, 'take.1'));
    await grab(page, await centre(title(page, 'Order handling')), 100, -100);
    expect((await box(card(page, 'take.1'))).x - card0.x).toBeCloseTo(100 * zoom, 0);
    await page.mouse.up();
    const after = await saved(page);
    expect(shape(after).at).toEqual([100, -100]);
    expect(position(after, 'pick.1').x - position(before, 'pick.1').x).toBe(100);
    expect(wires(after)).toEqual(wires(before));
    await undo(page);
    expect(shape(await saved(page)).at).toEqual(shape(before).at);
    expect(spots(await saved(page))).toEqual(spots(before));
  });

  test('a title drag over another set is refused and goes back', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await grab(page, await centre(title(page, 'Order handling')), 0, 300);
    await expect(page.locator('.fd-swimlanes--refused')).toHaveCount(1);
    await page.mouse.up();
    await expect(page.getByText('Lanes cannot overlap').first()).toBeVisible();
    await expect(page.locator('.fd-swimlanes--refused')).toHaveCount(0);
    const after = await saved(page);
    expect(shape(after)).toEqual(shape(before));
    expect(spots(after)).toEqual(spots(before));
  });

  test('a name drag reorders the lanes with their cards', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    await grab(page, await centre(laneName(page, 'Sales')), 0, 220);
    // The others step aside while it is held.
    await expect(lanes(page).first()).toContainText('Warehouse');
    await page.mouse.up();
    const after = await saved(page);
    expect(shape(after).lanes.map((lane) => lane[0])).toEqual([
      'Warehouse',
      'Sales',
      'Finance and accounting'
    ]);
    expect(position(after, 'take.1').y - position(before, 'take.1').y).toBe(200);
    expect(position(after, 'pick.1').y - position(before, 'pick.1').y).toBe(-200);
    expect(wires(after)).toEqual(wires(before));
    await undo(page);
    expect(spots(await saved(page))).toEqual(spots(before));
  });

  test('a lane edge sizes the lane and stops at its cards', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    const edge = page.locator('[data-set="order"]').getByTestId('swimlane-edge').first();
    expect((await box(edge)).height).toBeGreaterThanOrEqual(15.5);
    await grab(page, await centre(edge), 0, 100);
    await page.mouse.up();
    let after = await saved(page);
    expect(shape(after).lanes[0][1]).toBe(300);
    expect(position(after, 'pick.1').y - position(before, 'pick.1').y).toBe(100);
    await undo(page);
    expect(shape(await saved(page))).toEqual(shape(before));

    await grab(page, await centre(edge), 0, -400);
    await page.mouse.up();
    after = await saved(page);
    // take.1 ends 140 to 180 below the top of its lane, with the air under it.
    expect(shape(after).lanes[0][1]).toBeGreaterThan(100);
    expect(spots(after).map((spot) => spot.x)).toEqual(spots(before).map((spot) => spot.x));
  });

  test('the right edge sets the length of every lane and stops at the cards', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    const end = page.locator('[data-set="order"] [data-testid="swimlane-end"]');
    await grab(page, await centre(end), 200, 0);
    await page.mouse.up();
    expect(shape(await saved(page)).length).toBe(1300);
    await undo(page);
    await grab(page, await centre(end), -900, 0);
    await page.mouse.up();
    const after = await saved(page);
    expect(shape(after).length).toBeGreaterThan(900);
    expect(spots(after)).toEqual(spots(before));
  });

  for (const how of ['Escape', 'a second pointer'] as const) {
    test(`${how} puts a drag back`, async ({ page }) => {
      await openLanes(page);
      const before = await saved(page);
      const was = await box(card(page, 'take.1'));
      await grab(page, await centre(title(page, 'Order handling')), 100, -100);
      if (how === 'Escape') await page.keyboard.press('Escape');
      else {
        await page.evaluate(() =>
          window.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 99 }))
        );
      }
      await expect.poll(async () => (await box(card(page, 'take.1'))).x).toBeCloseTo(was.x, 0);
      await page.mouse.up();
      expect(shape(await saved(page))).toEqual(shape(before));
    });
  }

  test('"+ Lane" shows on hover, adds a lane and names it at once', async ({ page }) => {
    await openLanes(page);
    const add = page.locator('[data-set="order"] .fd-swimlanes__add');
    await expect(add).toHaveCSS('opacity', '0');
    await page.mouse.move(...at(await centre(lanes(page).nth(2))));
    await expect(add).toHaveCSS('opacity', '1');
    await add.getByRole('button', { name: 'Add lane' }).click();
    await expect(nameInput(page)).toBeFocused();
    await expect(nameInput(page)).toHaveValue('Lane');
    await page.keyboard.type('Support');
    await page.keyboard.press('Enter');
    expect(shape(await saved(page)).lanes.at(-1)).toEqual(['Support', 100]);
    await undo(page);
    await undo(page);
    expect(shape(await saved(page)).lanes).toHaveLength(3);
  });

  test('double-click renames; Esc keeps the name and empty is refused', async ({ page }) => {
    await openLanes(page);
    await laneName(page, 'Sales').dblclick();
    await expect(nameInput(page)).toHaveValue('Sales');
    // In the font of the name, not the one for code that an interface id has.
    await expect(nameInput(page)).not.toHaveCSS('font-family', /mono/i);
    await page.keyboard.press('Delete');
    await page.keyboard.press('Enter');
    await expect(nameInput(page)).toHaveAttribute('aria-invalid', 'true');
    await page.keyboard.press('Escape');
    await expect(nameInput(page)).toHaveCount(0);
    expect(shape(await saved(page)).lanes[0][0]).toBe('Sales');

    await title(page, 'Order handling').dblclick();
    await page.keyboard.type('Orders');
    await page.keyboard.press('Enter');
    expect((await saved(page)).metadata.swimlanes!.order.label).toBe('Orders');
    await undo(page);
    expect((await saved(page)).metadata.swimlanes!.order.label).toBe('Order handling');
  });

  test('the menu of a lane adds, moves and removes', async ({ page }) => {
    await openLanes(page);
    const before = await saved(page);
    const choose = async (name: string, item: string) => {
      await laneName(page, name).click({ button: 'right' });
      await page.getByRole('menuitem', { name: item }).click();
    };

    await choose('Warehouse', 'Add lane above');
    await page.keyboard.press('Enter');
    expect(shape(await saved(page)).lanes.map((lane) => lane[0])[1]).toBe('Lane');
    await undo(page);

    await choose('Sales', 'Move down');
    expect(shape(await saved(page)).lanes[1][0]).toBe('Sales');
    await undo(page);

    await choose('Sales', 'Remove lane');
    let after = await saved(page);
    expect(shape(after).lanes).toEqual([
      ['Warehouse', 400],
      ['Finance and accounting', 200]
    ]);
    expect(spots(after)).toEqual(spots(before));
    await undo(page);

    await choose('Sales', 'Remove all lanes');
    after = await saved(page);
    expect(after.metadata.swimlanes!.order).toBeUndefined();
    expect(spots(after)).toEqual(spots(before));
    expect(wires(after)).toEqual(wires(before));
    await undo(page);
    expect(shape(await saved(page))).toEqual(shape(before));
  });

  test('the menu of a set renames, adds a lane and removes', async ({ page }) => {
    await openLanes(page);
    await title(page, 'Notify').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Add lane' }).click();
    await page.keyboard.press('Escape');
    expect((await saved(page)).metadata.swimlanes!.notify.lanes).toHaveLength(2);
    await title(page, 'Notify').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Remove lanes' }).click();
    await expect(sets(page)).toHaveCount(1);
    await undo(page);
    await expect(sets(page)).toHaveCount(2);
  });

  test('the surface of a lane still pans, and locked lanes have nothing to hold', async ({
    page
  }) => {
    await openLanes(page);
    const lane = await box(lanes(page).nth(2));
    const was = await box(card(page, 'take.1'));
    await grab(page, { x: lane.x + lane.width * 0.4, y: lane.y + lane.height / 2 }, 100, 0);
    await page.mouse.up();
    expect((await box(card(page, 'take.1'))).x).toBeGreaterThan(was.x);

    for (const query of ['&mode=readonly', '&mode=locked', '&editorMode=test']) {
      await openLanes(page, query);
      await expect(page.locator('.fd-swimlanes__part, .fd-swimlanes__edge')).toHaveCount(0);
    }
  });
});

test.describe('the Lanes tool', () => {
  const tool = (page: Page) => page.getByRole('button', { name: 'Lanes', exact: true });

  /** Screen point of a place on the canvas, taking the first set's corner as [0, 0]. */
  async function spot(page: Page, x: number, y: number) {
    const corner = await box(page.locator('[data-set="order"]'));
    const zoom = await zoomOf(page);
    return { x: corner.x + x * zoom, y: corner.y + y * zoom };
  }

  async function draw(page: Page, from: [number, number], to: [number, number]) {
    await tool(page).click();
    const a = await spot(page, ...from);
    const b = await spot(page, ...to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
  }

  test('a box around loose steps makes lanes, and the name is typed', async ({ page }) => {
    await openLanes(page);
    // Out of its set first, so that there is a loose step.
    await grab(page, await cardGrip(page, 'mail.1'), 1000, 0);
    await page.mouse.up();
    const mail = position(await saved(page), 'mail.1');
    const before = await saved(page);
    await draw(page, [mail.x - 40, mail.y - 60], [mail.x + 320, mail.y + 160]);
    await expect(page.getByTestId('lane-pen-box')).toBeVisible();
    await expect(page.getByTestId('lane-pen-join')).toHaveCount(1);
    await page.mouse.up();
    await expect(nameInput(page)).toBeFocused();
    await expect(tool(page)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.type('Customer care');
    await page.keyboard.press('Enter');
    const after = await saved(page);
    const added = Object.entries(after.metadata.swimlanes!).find(
      ([id]) => !['order', 'notify'].includes(id)
    )![1];
    expect(added.lanes).toMatchObject([{ label: 'Customer care', nodes: ['mail.1'] }]);
    expect(position(after, 'mail.1')).toEqual(mail);
    expect(wires(after)).toEqual(wires(before));
    await undo(page);
    await undo(page);
    expect(Object.keys((await saved(page)).metadata.swimlanes!)).toEqual(
      Object.keys(before.metadata.swimlanes!)
    );
  });

  test('a box over lanes is refused, a tiny one starts over', async ({ page }) => {
    await openLanes(page);
    await draw(page, [200, 100], [700, 400]);
    await expect(page.locator('.fd-lane-pen__box--refused')).toBeVisible();
    await page.mouse.up();
    await expect(page.getByText('Lanes cannot overlap').first()).toBeVisible();
    await expect(sets(page)).toHaveCount(2);
    const a = await spot(page, 1300, 100);
    // A short drag: a click without one places a corner.
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 8, a.y + 8, { steps: 3 });
    await page.mouse.up();
    await expect(page.getByText('That was too small').first()).toBeVisible();
    await expect(tool(page)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(tool(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(sets(page)).toHaveCount(2);
  });
});

test('a bus inside a set moves along, live, and one undo puts it back', async ({ page }) => {
  await openLanes(page);
  await page.getByRole('button', { name: 'Bus', exact: true }).click();
  const from = await onScreen(page, 300, 230);
  const to = await onScreen(page, 900, 230);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  const bus = page.getByTestId('bus-path');
  await expect(bus).toHaveCount(1);
  const path = async () =>
    Object.values(
      ((await saved(page)).metadata as unknown as { buses: Record<string, { path: number[][] }> })
        .buses
    )[0].path;
  const before = await path();
  const shown = await box(bus);

  await grab(page, await centre(title(page, 'Order handling')), 0, -100);
  await expect.poll(async () => (await box(bus)).y).toBeLessThan(shown.y - 40);
  await page.mouse.up();
  expect(await path()).toEqual(before.map(([x, y]) => [x, y - 100]));

  await title(page, 'Order handling').focus();
  await page.keyboard.press('Shift+ArrowUp');
  const byKey = await path();
  expect(byKey[0][1]).toBeLessThan(before[0][1] - 100);

  await undo(page);
  await undo(page);
  expect(await path()).toEqual(before);
});

test('a title and a lane name stay over their fill, on hover and while held', async ({ page }) => {
  await openLanes(page);
  // The texts take the pointer for the test only, so a hit test tells what lies on top.
  await page.addStyleTag({
    content: '.fd-swimlanes__text, .fd-swimlanes__name { pointer-events: auto !important; }'
  });
  const topAt = async (name: ReturnType<typeof page.locator>) => {
    const found = await box(name);
    return page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.textContent?.trim(), {
      x: found.x + 4,
      y: found.y + found.height / 2
    });
  };
  const set = page.locator('[data-set="order"]');
  for (const [part, text] of [
    [title(page, 'Order handling'), set.locator('.fd-swimlanes__text')],
    [laneName(page, 'Sales'), set.locator('.fd-swimlanes__name').first()]
  ]) {
    const whole = await box(part);
    // Beside the text, clear of the edge grips and of "+ Lane".
    await page.mouse.move(whole.x + whole.width * 0.7, whole.y + whole.height - 14);
    await expect(part).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await topAt(text)).toBe((await text.textContent())!.trim());

    await page.mouse.down();
    await page.mouse.move(whole.x + whole.width * 0.7, whole.y + whole.height + 4, { steps: 3 });
    await expect(part).toHaveClass(/--held/);
    expect(await topAt(text)).toBe((await text.textContent())!.trim());
    await page.keyboard.press('Escape');
    await page.mouse.up();
  }
});
