/**
 * Unit Test - what the engine may reach
 *
 * The engine runs without Svelte and without a browser. This walks what
 * `src/lib/engine/` imports and re-exports, file by file. For core, imports of
 * types count like any other; elsewhere a type may reach Svelte only by one of
 * the edges listed below.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const LIB = resolve('src/lib');
const ENGINE = join(LIB, 'engine');

/** Packages a runtime import may name, outside core. */
const PACKAGES = new Set(['uuid']);

/**
 * Forbidden modules reached through a type import only: nothing of them is in
 * the built code. The editor's `Workflow` extends the types of the canvas.
 */
const TYPE_ONLY_ALLOWED = [
  'types/index.ts -> svelte',
  'types/index.ts -> @xyflow/svelte',
  // `MarkerType`, for the wires a plugged-in bus adds.
  'utils/edgeStyling.ts -> @xyflow/svelte',
  // Through `commands/types.ts`: the command results name the editor's
  // interface types, whose modules lead on to the palette and the registry.
  'utils/colors.ts -> stores/categoriesStore.svelte.ts',
  'registry/nodeComponentRegistry.ts -> svelte',
  'registry/nodeComponentRegistry.ts -> registry/BaseRegistry.svelte.ts'
];

const FORBIDDEN = [
  /^svelte(\/|$)/,
  /^@xyflow\//,
  /^@iconify\//,
  /\.svelte(\.ts|\.js)?$/,
  /(^|\/)(stores|services)\//
];

const DOM_GLOBALS = new Set([
  'window',
  'document',
  'navigator',
  'location',
  'localStorage',
  'sessionStorage',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Node',
  'Event',
  'CustomEvent',
  'MutationObserver',
  'ResizeObserver',
  'DOMParser',
  'getComputedStyle',
  'requestAnimationFrame',
  'matchMedia',
  'fetch',
  'XMLHttpRequest'
]);

interface Import {
  from: string;
  specifier: string;
  typeOnly: boolean;
}

function parse(file: string, text = readFileSync(file, 'utf8')): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
}

/** Static and dynamic imports, re-exports and `import('…')` types of a file. */
function importsOf(source: ts.SourceFile): Import[] {
  const found: Import[] = [];
  const add = (specifier: ts.Node | undefined, typeOnly: boolean) => {
    if (specifier && ts.isStringLiteralLike(specifier)) {
      found.push({ from: source.fileName, specifier: specifier.text, typeOnly });
    }
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      add(
        node.moduleSpecifier,
        !!clause &&
          (clause.isTypeOnly ||
            (!clause.name &&
              !!named &&
              ts.isNamedImports(named) &&
              named.elements.every((element) => element.isTypeOnly)))
      );
    } else if (ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier, node.isTypeOnly);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node.argument.literal, true);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      add(node.arguments[0], false);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The source file of a specifier, or null for a package. */
function resolveImport(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith('.')) base = join(dirname(from), specifier);
  else if (specifier.startsWith('$lib')) base = specifier.replace('$lib', LIB);
  else return null;
  const candidates = [base.replace(/\.js$/, '.ts'), `${base}.ts`, join(base, 'index.ts'), base];
  const file = candidates.find((path) => existsSync(path) && statSync(path).isFile());
  if (!file) throw new Error(`Cannot resolve ${specifier} from ${from}`);
  return file;
}

/** The names of DOM globals a file uses, as values or types. */
function domUse(source: ts.SourceFile): string[] {
  const declared = new Set<string>();
  const used = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && DOM_GLOBALS.has(node.text)) {
      const parent = node.parent as ts.Node & { name?: ts.Node; propertyName?: ts.Node };
      // A member, a key or a name of its own is not the global.
      if (parent.name === node || parent.propertyName === node) declared.add(node.text);
      else used.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...used].filter((name) => !declared.has(name));
}

const short = (path: string) => relative(LIB, path);

/** Everything reachable from `entries`, and what of it is not allowed. */
function walk(
  entries: string[],
  { types, core }: { types: boolean; core: boolean },
  read: (file: string) => ts.SourceFile = (file) => parse(file)
) {
  const problems: string[] = [];
  const allowed = new Set<string>();
  const seen = new Set(entries);
  const queue = [...entries];
  for (let file = queue.shift(); file; file = queue.shift()) {
    const source = read(file);
    for (const name of domUse(source)) problems.push(`${short(file)} uses ${name}`);
    for (const { specifier, typeOnly } of importsOf(source)) {
      if (typeOnly && !types) continue;
      const target = resolveImport(file, specifier);
      const edge = `${short(file)} -> ${target ? short(target) : specifier}`;
      const forbidden =
        FORBIDDEN.some((pattern) => pattern.test(target ? short(target) : specifier)) ||
        (!target && (core || !PACKAGES.has(specifier)));
      if (forbidden) {
        if (types && !core && TYPE_ONLY_ALLOWED.includes(edge)) allowed.add(edge);
        else problems.push(edge);
      } else if (target && !seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  return { problems, allowed: [...allowed], files: [...seen].map(short) };
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join(dir, name));
}

const CORE = filesUnder(join(ENGINE, 'core'));

describe('engine import guard', () => {
  it('core reaches nothing forbidden, not even for a type', () => {
    const { problems, files } = walk(CORE, { types: true, core: true });
    expect(problems).toEqual([]);
    // Nothing of the drawing layer.
    expect(files.filter((file) => /drawing|bus|swimlanes|layout/.test(file))).toEqual([]);
  });

  it('the engine runs without Svelte, stores, services or the DOM', () => {
    expect(walk(filesUnder(ENGINE), { types: false, core: false }).problems).toEqual([]);
  });

  it('types reach Svelte only by the listed edges', () => {
    const { problems, allowed } = walk(filesUnder(ENGINE), { types: true, core: false });
    expect(problems).toEqual([]);
    expect(allowed.sort()).toEqual([...TYPE_ONLY_ALLOWED].sort());
  });

  it.each([
    ["import { writable } from 'svelte/store';", 'svelte/store'],
    ["export { Position } from '@xyflow/svelte';", '@xyflow/svelte'],
    ["import type { Node } from '@xyflow/svelte';", '@xyflow/svelte'],
    ["import '../../stores/instanceContainer.svelte.js';", 'stores/'],
    ["export * from '../../services/toastService.js';", 'services/'],
    ['export const width = () => window.innerWidth;', 'uses window'],
    // Through another file.
    ["import '../../types/index.js';", 'types/index.ts -> ']
  ])('bites on %s', (code, named) => {
    const file = join(ENGINE, 'core', 'bad.ts');
    const { problems } = walk([file], { types: true, core: true }, (path) =>
      parse(path, path === file ? code : undefined)
    );
    expect(problems.join('\n')).toContain(named);
  });
});
