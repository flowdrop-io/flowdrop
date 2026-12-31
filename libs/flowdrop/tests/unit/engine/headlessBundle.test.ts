/**
 * Unit Test - the headless bundle, built and run in an empty JS context
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunOutput } from '$lib/engine/headless.js';
import { NODE_TYPES, workflow } from './engineFixtures.js';

const out = mkdtempSync(join(tmpdir(), 'flowdrop-headless-'));
let code = '';

beforeAll(() => {
  execFileSync(
    resolve('node_modules/.bin/vite'),
    ['build', '--config', 'vite.config.headless.ts', '--outDir', out, '--logLevel', 'error'],
    // Vitest's own NODE_ENV would make it a development build.
    { env: { ...process.env, NODE_ENV: 'production' } }
  );
  code = readFileSync(join(out, 'flowdrop-engine.js'), 'utf8');
}, 60000);

afterAll(() => rmSync(out, { recursive: true, force: true }));

/** `runCommands` of the bundle, on frozen input, in a context with nothing but JS. */
function runBundled(input: unknown): RunOutput {
  const context = createContext({ input: JSON.stringify(input) });
  runInContext(code, context);
  return JSON.parse(
    runInContext(
      `const freeze = (v) => {
         if (v && typeof v === 'object') Object.values(v).forEach(freeze), Object.freeze(v);
         return v;
       };
       JSON.stringify(FlowDropEngine.runCommands(freeze(JSON.parse(input))))`,
      context
    ) as string
  );
}

describe('headless bundle', () => {
  it('is one file', () => {
    expect(readdirSync(out)).toEqual(['flowdrop-engine.js']);
    expect(code).not.toMatch(/\bimport\s*[({"']|\brequire\s*\(/);
    // Nothing of a browser or of Node, the random source included.
    expect(code).not.toMatch(/\b(window|document|process|crypto|localStorage)\b/);
    console.info(`headless bundle: ${code.length} B, ${gzipSync(code).length} B gzipped`);
  });

  it.each([
    ['full', false],
    ['slim', true]
  ])('swaps and deletes on %s nodes, with the drawing following', (_, slim) => {
    const input = { nodeTypes: NODE_TYPES, workflow: workflow(slim) };

    const swapped = runBundled({ ...input, commands: ['swap text.1 with writer'] });
    if (!swapped.ok) throw new Error(swapped.message);
    const { metadata, edges, interface: published, playground, nodes } = swapped.workflow;
    expect(metadata.swimlanes?.team.lanes[0].nodes).toEqual(['writer.1']);
    expect(metadata.buses?.fields.lines?.answer.from).toBe('writer.1-output-answer');
    expect(edges.map((edge) => edge.target)).toEqual(['writer.1', 'sink.1']);
    expect(published?.outputs?.[0].bindings[0].nodeId).toBe('writer.1');
    expect(playground?.chat?.replies[0].node_id).toBe('writer.1');
    expect('inputs' in nodes[1].data.metadata).toBe(!slim);

    const deleted = runBundled({ ...input, commands: ['delete text.1'] });
    if (!deleted.ok) throw new Error(deleted.message);
    expect(deleted.workflow.metadata.swimlanes?.team.lanes[0].nodes).toEqual([]);
    expect(deleted.workflow.metadata.buses?.fields.lines).toBeUndefined();
    expect(deleted.workflow.edges).toEqual([]);
    expect(deleted.workflow.playground?.chat).toBeNull();
    expect(deleted.workflow.interface?.outputs?.[0].bindings[0].nodeId).toBe('text.1');
  });
});
