/**
 * E2E: menus and searchable selects are drawn in the browser's top layer.
 *
 * A parent that clips overflow used to cut them off: the menu of the last row of an
 * array field lost a third of its height. Checked by what is really on the screen at
 * the popup's corners, not by its box alone.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';

/** Every corner of the popup is inside the window and shows the popup itself. */
async function expectWhole(popup: Locator): Promise<void> {
  await expect(popup).toBeVisible();
  const hits = await popup.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const inset = 6;
    return [
      [r.left + inset, r.top + inset],
      [r.right - inset, r.top + inset],
      [r.left + inset, r.bottom - inset],
      [r.right - inset, r.bottom - inset]
    ].map(([x, y]) => el.contains(document.elementFromPoint(x, y)));
  });
  expect(hits).toEqual([true, true, true, true]);
}

/** Retried because the dev server hydrates after first paint. */
async function openMenu(page: Page, trigger: Locator): Promise<Locator> {
  await expect(async () => {
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
  }).toPass();
  return page.locator('.flowdrop-ui-menu__popup');
}

test.describe('Popups in the top layer', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Fixtures are laid out for desktop width');
  });

  test('the last row of an array field shows its whole menu', async ({ page }) => {
    await page.goto('/test/forms');
    const trigger = page
      .locator('.form-array-rows__list')
      .first()
      .locator('[aria-haspopup=menu]')
      .last();
    const menu = await openMenu(page, trigger);
    await expectWhole(menu);
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('in a box that clips: whole, follows a scroll, closes when its button is gone', async ({
    page
  }) => {
    await page.goto('/test/select');
    const box = page.getByTestId('clip-box');
    const trigger = box.locator('[aria-haspopup=menu]');
    const menu = await openMenu(page, trigger);
    await expectWhole(menu);

    const distance = async () => (await menu.boundingBox())!.y - (await trigger.boundingBox())!.y;
    const before = await distance();
    await box.evaluate((el) => (el.scrollTop = 12));
    await expect.poll(distance).toBeCloseTo(before, 0);

    await box.evaluate((el) => (el.scrollTop = 300));
    await expect(menu).toHaveCount(0);
  });

  test('a searchable select in a box that clips is whole and as wide as its field', async ({
    page
  }) => {
    await page.goto('/test/select');
    const field = page.locator('#s-clipped');
    await expect(async () => {
      await field.focus();
      await page.keyboard.press('ArrowDown');
      await expect(field).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
    }).toPass();
    const popup = page.locator('.fd-combobox__popup');
    await expectWhole(popup);
    expect((await popup.boundingBox())!.width).toBeCloseTo((await field.boundingBox())!.width, 0);
  });

  test('above a modal dialog, and usable there', async ({ page }) => {
    await page.goto('/test/select');
    const dialog = page.getByRole('dialog', { name: 'Small dialog' });
    await expect(async () => {
      await page.getByRole('button', { name: 'Open dialog' }).click({ timeout: 500 });
      await expect(dialog).toBeVisible({ timeout: 500 });
    }).toPass();
    const menu = await openMenu(page, dialog.locator('[aria-haspopup=menu]'));
    await expectWhole(menu);
    await menu.getByRole('menuitemradio', { name: 'not_equals' }).click();
    await expect(page.getByTestId('menu-value')).toHaveText('not_equals');
    await expect(dialog).toBeVisible();
  });

  test('opens upwards at the bottom of the window, and stays inside on the right', async ({
    page
  }) => {
    await page.goto('/test/select');
    const trigger = page.getByTestId('clip-box').locator('[aria-haspopup=menu]');
    await openMenu(page, trigger);
    await page.keyboard.press('Escape');
    const at = (await trigger.boundingBox())!;
    await page.setViewportSize({
      width: Math.ceil(at.x + at.width + 20),
      height: Math.ceil(at.y + at.height + 40)
    });
    const menu = await openMenu(page, trigger);
    await expectWhole(menu);
    expect((await menu.boundingBox())!.y).toBeLessThan((await trigger.boundingBox())!.y);
  });

  test('Arrow Up opens on the last item, scrolled into view when the menu is long', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1000, height: 200 });
    await page.goto('/test/select');
    const trigger = page.getByTestId('clip-box').locator('[aria-haspopup=menu]');
    const menu = await openMenu(page, trigger);
    await page.keyboard.press('Escape');
    await trigger.press('ArrowUp');
    const last = menu.locator('[role^=menuitem]').last();
    await expect(last).toBeFocused();
    const cut = await menu.evaluate((el) => {
      const item = document.activeElement!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return { needsScroll: el.scrollHeight > el.clientHeight, below: item.bottom - box.bottom };
    });
    expect(cut.needsScroll).toBe(true);
    expect(cut.below).toBeLessThanOrEqual(1);
  });

  test('a menu and a list stay scrolled when the page scrolls or the window resizes', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1300, height: 200 });
    await page.goto('/test/select');
    const box = page.getByTestId('clip-box');
    const stays = async (part: Locator) => {
      const before = await part.evaluate((el) => {
        el.scrollTop = 30;
        return el.scrollTop;
      });
      expect(before).toBeGreaterThan(0);
      await box.evaluate((el) => (el.scrollTop += 2));
      await page.setViewportSize({ width: 1290, height: 200 });
      // The popup is placed again in the event; two frames are past it.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      );
      expect(await part.evaluate((el) => el.scrollTop)).toBe(before);
      await page.setViewportSize({ width: 1300, height: 200 });
    };
    await stays(await openMenu(page, box.locator('[aria-haspopup=menu]')));
    await page.keyboard.press('Escape');
    await page.locator('#s-clipped').focus();
    await page.keyboard.press('ArrowDown');
    await stays(page.locator('.fd-combobox__list'));
  });

  test('hangs at its control inside a part of the page with CSS zoom', async ({ page }) => {
    await page.goto('/test/select');
    const trigger = page.getByTestId('clip-box').locator('[aria-haspopup=menu]');
    await page.evaluate(() => (document.body.style.zoom = '0.8'));
    const menu = await openMenu(page, trigger);
    const at = await menu.evaluate((el) => {
      const button = document.querySelector('[data-testid=clip-box] [aria-haspopup=menu]')!;
      const a = button.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      const side = Math.min(Math.abs(b.left - a.left), Math.abs(b.right - a.right));
      return { side, gap: Math.min(Math.abs(b.top - a.bottom), Math.abs(a.top - b.bottom)) };
    });
    expect(at.side).toBeLessThan(2);
    expect(at.gap).toBeLessThan(10);
  });
});
