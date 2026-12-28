#!/usr/bin/env node
/**
 * Writes the data of the icons the library uses to src/lib/icons, so that they show without
 * a request to the Iconify API: all of them to bundledIcons.ts, and those that the components
 * of `/ui` draw themselves to controlIcons.ts.
 *
 *   node scripts/generate-icons.mjs          write the file
 *   node scripts/generate-icons.mjs --check  fail when it is out of date
 */

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const libDir = join(pkgRoot, 'src/lib');
/** The components of `/ui` that have icons. */
const CONTROL_DIRS = ['components/primitives', 'components/surfaces'].map((dir) =>
  join(libDir, dir)
);

/** The files to write: which export each has, and the folders whose icons go into it. */
export const OUTPUTS = [
  { path: join(libDir, 'icons/bundledIcons.ts'), name: 'bundledIcons', dirs: [libDir] },
  { path: join(libDir, 'icons/controlIcons.ts'), name: 'controlIcons', dirs: CONTROL_DIRS }
];

/** Icon sets the library may name. Each needs its @iconify-json devDependency. */
const PREFIXES = ['heroicons', 'mdi'];

/** Written into the file as a comment that minifiers keep: the licence asks for it. */
const MIT = `
Copyright (c) Tailwind Labs, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

/** Examples in documentation comments, not icons. */
const PLACEHOLDERS = new Set(['mdi:icon-name']);

const NAME = '[a-z0-9]+(?:-[a-z0-9]+)*';
/** A whole quoted string of a known set: templates, .ts maps and config defaults alike. */
const KNOWN = new RegExp(`(['"\`])((?:${PREFIXES.join('|')}):${NAME})\\1`, 'g');
/** Anything given as an icon, to catch a set that is missing from PREFIXES. */
const AS_ICON = new RegExp(`\\bicon\\s*[:=]\\s*\\{?\\s*(['"\`])(${NAME}):${NAME}\\1`, 'gi');

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return ['stories', 'mocks'].includes(entry.name) ? [] : sourceFiles(path);
    }
    const isSource = /\.(ts|js|svelte)$/.test(entry.name);
    const isExtra = /\.(stories|test|spec)\./.test(entry.name);
    return isSource && !isExtra && !OUTPUTS.some((output) => output.path === path) ? [path] : [];
  });
}

/** Every icon name in these folders, with the first file that names it. */
export function usedIcons(dirs = [libDir]) {
  const used = new Map();
  for (const file of dirs.flatMap(sourceFiles).sort()) {
    const code = readFileSync(file, 'utf8');
    for (const [, , prefix] of code.matchAll(AS_ICON)) {
      if (!PREFIXES.includes(prefix)) {
        throw new Error(
          `${relative(pkgRoot, file)} uses an icon of "${prefix}", which is not bundled. ` +
            'Add the set to PREFIXES in scripts/generate-icons.mjs.'
        );
      }
    }
    for (const [, , name] of code.matchAll(KNOWN)) {
      if (!PLACEHOLDERS.has(name) && !used.has(name)) used.set(name, relative(pkgRoot, file));
    }
  }
  return used;
}

function collections(used) {
  const missing = [];
  const result = PREFIXES.map((prefix) => {
    const set = require(`@iconify-json/${prefix}/icons.json`);
    const icons = {};
    // An alias is written out as the icon it stands for.
    const add = (name) => {
      const alias = set.aliases?.[name];
      const icon = set.icons[name] ?? set.icons[alias?.parent];
      if (!icon) return false;
      const { parent, hidden: _hidden, ...own } = set.icons[name] ? {} : alias;
      if (parent && Object.keys(own).length > 0) {
        throw new Error(`${prefix}:${name} is a turned or resized "${parent}"; use another icon.`);
      }
      // `hidden` marks icons the set no longer lists; it draws nothing.
      const { hidden, ...data } = icon;
      icons[name] = data;
      return true;
    };
    for (const [full, file] of used) {
      const [iconPrefix, name] = full.split(':');
      if (iconPrefix === prefix && !add(name)) missing.push(`${full} (${file})`);
    }
    const sorted = (object) =>
      Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)));
    const size = {};
    for (const key of ['left', 'top', 'width', 'height']) {
      if (set[key] !== undefined) size[key] = set[key];
    }
    return { prefix, ...size, icons: sorted(icons) };
  });
  if (missing.length) {
    throw new Error(`Icons that are in no bundled set:\n  ${missing.join('\n  ')}`);
  }
  return result;
}

/** The contents of one of `OUTPUTS`. */
export function generate({ name, dirs }) {
  const body = collections(usedIcons(dirs))
    .filter(({ icons }) => Object.keys(icons).length > 0)
    .map(({ prefix, icons, ...size }) => {
      const lines = (object) =>
        Object.entries(object)
          .map(([name, data]) => `      ${JSON.stringify(name)}: ${JSON.stringify(data)}`)
          .join(',\n');
      const head = Object.entries({ prefix, ...size })
        .map(([key, value]) => `    ${key}: ${JSON.stringify(value)}`)
        .join(',\n');
      return `  {\n${head},\n    icons: {\n${lines(icons)}\n    }\n  }`;
    })
    .join(',\n');

  return `// Generated by scripts/generate-icons.mjs. Do not edit; run \`pnpm run icons:generate\`.

import type { IconCollection } from './types.js';

/*! @license
 * Icons in this file, unchanged:
 * Material Design Icons (mdi), https://pictogrammers.com, Apache License 2.0,
 * https://www.apache.org/licenses/LICENSE-2.0
 *
 * Heroicons, https://github.com/tailwindlabs/heroicons, MIT License
${MIT.trim()
  .split('\n')
  .map((line) => ` * ${line}`.trimEnd())
  .join('\n')}
 */
export const ${name}: IconCollection[] = [
${body}
];
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    for (const output of OUTPUTS) {
      const file = relative(pkgRoot, output.path);
      const code = generate(output);
      if (!process.argv.includes('--check')) {
        writeFileSync(output.path, code);
        console.log(`Generated ${file}`);
      } else if (readFileSync(output.path, 'utf8') !== code) {
        throw new Error(`${file} is out of date. Run 'pnpm run icons:generate'.`);
      } else {
        console.log(`${file} is up to date.`);
      }
    }
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exit(1);
  }
}
