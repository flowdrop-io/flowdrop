/**
 * E2E: the code, template and markdown editors show the focus on their frame only.
 *
 * CodeMirror's text area is shorter than the frame, so the library's own focus ring
 * on it drew a line across the editor.
 */
import { test, expect } from '@playwright/test';

test.describe('Focus in the text editors', () => {
  for (const [kind, frame] of [
    ['code', '.form-code-editor__container'],
    ['template', '.form-template-editor__container'],
    ['markdown', '.form-markdown-editor__body']
  ]) {
    test(`${kind}: the frame shows the focus, not a line across the text`, async ({ page }) => {
      await page.goto('/test/forms');
      const outline = (el: Element) => getComputedStyle(el).outlineStyle;
      const container = page.locator(frame).first();
      const text = container.locator('.cm-content');
      await expect(text).toBeVisible();
      await text.focus();
      await page.keyboard.press('End');
      for (const media of [
        { colorScheme: 'light' },
        { colorScheme: 'dark' },
        { forcedColors: 'active' }
      ] as const) {
        await page.emulateMedia(media);
        expect(await text.evaluate(outline)).toBe('none');
        expect(await container.evaluate(outline)).toBe('solid');
      }
    });
  }
});
