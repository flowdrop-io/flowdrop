import { readFileSync } from 'node:fs';
import { iconLoaded } from '@iconify/svelte';
import { findIcon } from '$lib/icons/registry.svelte.js';
import { generate, usedIcons, OUTPUT_PATH } from '../../../scripts/generate-icons.mjs';
import { CATEGORY_ICONS, DEFAULT_ICONS } from '$lib/utils/icons.js';

describe('bundled icons', () => {
  it('are current (run `pnpm run icons:generate`)', () => {
    // generate() also fails on a name that is in no icon set.
    expect(readFileSync(OUTPUT_PATH, 'utf8') === generate()).toBe(true);
  });

  it('cover every icon named in src/lib', () => {
    const names = [...usedIcons().keys()];
    expect(names.length).toBeGreaterThan(200);
    expect(names.filter((name) => !findIcon(name))).toEqual([]);
  });

  it('cover the default and category icons', () => {
    const names = [...Object.values(DEFAULT_ICONS), ...Object.values(CATEGORY_ICONS)];
    expect(names.filter((name) => !findIcon(name))).toEqual([]);
  });

  it("stay out of Iconify's store, which a host may share", () => {
    expect(findIcon('mdi:check')).toBeDefined();
    expect(iconLoaded('mdi:check')).toBe(false);
  });

  it('carry the licence notice in a comment that minifiers keep', () => {
    const [notice] = readFileSync(OUTPUT_PATH, 'utf8').match(/\/\*![^]*?\*\//) ?? [''];
    expect(notice).toContain('Copyright (c) Tailwind Labs, Inc.');
    expect(notice).toContain('Permission is hereby granted');
    expect(notice).toContain('Apache License 2.0');
  });
});
