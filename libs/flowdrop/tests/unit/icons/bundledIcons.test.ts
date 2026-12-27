import { readFileSync } from 'node:fs';
import { iconLoaded } from '@iconify/svelte';
import { generate, usedIcons, OUTPUT_PATH } from '../../../scripts/generate-icons.mjs';
import '$lib/icons/registry.svelte.js';
import { CATEGORY_ICONS, DEFAULT_ICONS } from '$lib/utils/icons.js';

describe('bundled icons', () => {
  it('are current (run `pnpm run icons:generate`)', () => {
    // generate() also fails on a name that is in no icon set.
    expect(readFileSync(OUTPUT_PATH, 'utf8') === generate()).toBe(true);
  });

  it('cover every icon named in src/lib', () => {
    const names = [...usedIcons().keys()];
    expect(names.length).toBeGreaterThan(200);
    expect(names.filter((name) => !iconLoaded(name))).toEqual([]);
  });

  it('cover the default and category icons', () => {
    const names = [...Object.values(DEFAULT_ICONS), ...Object.values(CATEGORY_ICONS)];
    expect(names.filter((name) => !iconLoaded(name))).toEqual([]);
  });
});
