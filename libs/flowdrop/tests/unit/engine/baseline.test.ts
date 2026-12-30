/**
 * Unit Test - what the store does with edits, as recorded cases
 *
 * A plain TypeScript engine is to be compared with these. See
 * `tests/fixtures/engine-baseline/README.md`, also for how to record again.
 */

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runBaseline, type BaselineCase } from './baselineRunner.js';
import { randomCase } from './baselineRandom.js';

const DIR = resolve('tests/fixtures/engine-baseline');
const RECORD = process.env.UPDATE_ENGINE_BASELINE === '1';
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
/** What every random sequence starts from. */
const RANDOM_START = 'random-start.given.json';

const randomName = (seed: number) => `random-${String(seed).padStart(2, '0')}.json`;
const read = (name: string) => JSON.parse(readFileSync(join(DIR, name), 'utf8'));

const write = (name: string, value: BaselineCase) =>
  writeFileSync(join(DIR, name), `${JSON.stringify(value, null, 2)}\n`);

// Recorded files are laid out as the commit hook would, so a diff shows changes only.
afterAll(() => {
  if (RECORD) execFileSync(resolve('node_modules/.bin/prettier'), ['--write', DIR]);
});

const named = readdirSync(DIR)
  .filter((name) => name.endsWith('.json') && !name.startsWith('random-'))
  .sort();

describe('engine baseline: named cases', () => {
  it('has its cases', () => {
    expect(named.length).toBeGreaterThanOrEqual(39);
  });

  it.each(named)('%s', (name) => {
    const recorded: BaselineCase = read(name);
    const actual = runBaseline(recorded);
    if (RECORD) write(name, { ...recorded, expect: actual });
    else expect(actual).toEqual(recorded.expect);
  });
});

describe('engine baseline: random sequences', () => {
  it.each(SEEDS)('seed %i', (seed) => {
    const name = randomName(seed);
    const recorded: BaselineCase = RECORD ? randomCase(seed, read(RANDOM_START)) : read(name);
    const actual = runBaseline(recorded);
    if (RECORD) write(name, { ...recorded, expect: actual });
    else expect(actual).toEqual(recorded.expect);
  });
});
