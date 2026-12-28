/** `/ui` on a page without the rest of the library: its own icons, and no others. */
import { expect, it } from 'vitest';
import '$lib/ui/index.js';
import { controlIcons } from '$lib/icons/controlIcons.js';
import { findIcon } from '$lib/icons/registry.svelte.js';

it('has the icons its components draw, and gets the others with the editor', async () => {
  const names = controlIcons.flatMap(({ prefix, icons }) =>
    Object.keys(icons).map((name) => `${prefix}:${name}`)
  );
  expect(names.length).toBeGreaterThan(10);
  expect(names.filter((name) => !findIcon(name))).toEqual([]);
  expect(findIcon('mdi:cog')).toBeUndefined();
  await import('$lib/icons/Icon.svelte');
  expect(findIcon('mdi:cog')).toBeDefined();
});
