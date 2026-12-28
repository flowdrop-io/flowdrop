import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { iconLoaded } from '@iconify/svelte';
import { findIcon } from '$lib/icons/registry.svelte.js';
import '$lib/icons/Icon.svelte';
import { generate, usedIcons, OUTPUTS } from '../../../scripts/generate-icons.mjs';
import { CATEGORY_ICONS, DEFAULT_ICONS } from '$lib/utils/icons.js';

describe('bundled icons', () => {
  it.each(OUTPUTS)('are current in $name (run `pnpm run icons:generate`)', (output) => {
    // generate() also fails on a name that is in no icon set.
    expect(readFileSync(output.path, 'utf8') === generate(output)).toBe(true);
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

  it.each(OUTPUTS)(
    'carry the licence notice of $name in a comment that minifiers keep',
    ({ path }) => {
      const [notice] = readFileSync(path, 'utf8').match(/\/\*![^]*?\*\//) ?? [''];
      expect(notice).toContain('Copyright (c) Tailwind Labs, Inc.');
      expect(notice).toContain('Permission is hereby granted');
      expect(notice).toContain('Apache License 2.0');
    }
  );
});

/** Every file of the library that `entry` loads. */
function loadedBy(entry: string): Set<string> {
  const lib = resolve('src/lib');
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, 'utf8').replace(/^\s*(import|export) type [^;]*;/gm, '');
    for (const [, from] of code.matchAll(/(?:from|import)\s*\(?\s*'((?:\.|\$lib)[^']*)'/g)) {
      const path = from.startsWith('$lib') ? join(lib, from.slice(4)) : join(dirname(file), from);
      const source = [path, path.replace(/\.js$/, '.ts')].find((name) => existsSync(name));
      if (source && /\.(ts|js|svelte)$/.test(source)) visit(source);
    }
  };
  visit(join(lib, entry));
  return new Set([...seen].map((file) => file.slice(lib.length + 1)));
}

it('/ui brings its own few icons, not all of them', () => {
  const files = loadedBy('ui/index.ts');
  expect(files).toContain('icons/controlIcons.ts');
  expect(files).not.toContain('icons/bundledIcons.ts');
  expect(loadedBy('editor/index.ts')).toContain('icons/bundledIcons.ts');
});
