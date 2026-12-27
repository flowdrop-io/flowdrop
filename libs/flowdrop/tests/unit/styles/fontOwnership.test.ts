/**
 * The text font is decided at the root of the editor: by the skin, or by the page it is in.
 * A component that names one shows it whatever the rest of the editor has, which is only seen
 * in the themes and on the pages nobody tried. So none may.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const LIB = join(process.cwd(), 'src/lib');

/** Mounted on <body>, outside any editor, so there is nothing to inherit from. */
const OUTSIDE_THE_EDITOR = ['components/ImpactConfirm.svelte', 'webmcp/WebMCPConfirm.svelte'];

/** The rules for overlays, which carry their editor's font, and for what a host mounts by itself. */
const ROOT_RULES: Record<string, string[]> = {
  'styles/base.css': ['var(--fd-portal-font, var(--fd-font-sans))', 'var(--fd-font-sans)']
};

const files = readdirSync(LIB, { recursive: true, encoding: 'utf8' }).filter(
  (file) => /\.(svelte|css)$/.test(file) && !/(^|\/)(stories|mocks|fonts)\/|\.stories\./.test(file)
);

/** `font-family` and `font` values of a file's CSS, comments left out. */
function fonts(file: string): string[] {
  const source = readFileSync(join(LIB, file), 'utf8');
  const css = file.endsWith('.css')
    ? source
    : (source.match(/<style[^>]*>([^]*?)<\/style>/)?.[1] ?? '');
  return [...css.replace(/\/\*[^]*?\*\//g, '').matchAll(/[\s;{]font(?:-family)?:\s*([^;}]+)/g)].map(
    ([, value]) => value.replace(/\s+/g, ' ').trim()
  );
}

/** Inherited, for code, or a component's own token (checked below). */
const allowed = (value: string) =>
  value === 'inherit' || /mono/i.test(value) || /^var\(--fd-[\w-]+-font(, inherit)?\)$/.test(value);

describe('the text font', () => {
  it('is named by no component', () => {
    expect(files.length).toBeGreaterThan(100);
    const named = files
      .filter((file) => !OUTSIDE_THE_EDITOR.includes(file))
      .flatMap((file) =>
        fonts(file)
          .filter((value) => !allowed(value) && !ROOT_RULES[file]?.includes(value))
          .map((value) => `${file}: ${value}`)
      );
    expect(named).toEqual([]);
  });

  it('is in no component token either: those are for code or empty', () => {
    const tokens = readFileSync(join(LIB, 'styles/tokens.css'), 'utf8');
    const own = [...tokens.matchAll(/(--fd-[\w-]+-font):\s*([^;]+);/g)];
    expect(own.length).toBeGreaterThan(0);
    for (const [, name, value] of own)
      expect(`${name}: ${value}`).toMatch(/: (initial|inherit|.*mono.*)$/);
  });

  it('is named by what is mounted outside an editor, and only there', () => {
    for (const file of OUTSIDE_THE_EDITOR) {
      expect(fonts(file).some((value) => value.includes('--fd-font-sans'))).toBe(true);
    }
  });
});
