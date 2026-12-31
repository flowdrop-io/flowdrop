/**
 * Unit Test - engine core on a workflow held in Svelte state, as the store
 * holds it: a proxy, which `structuredClone` refuses.
 */

import { describe, expect, it } from 'vitest';
import { apply, type Edit } from '$lib/engine/core/index.js';
import { NODE_TYPES, workflow } from './engineFixtures.js';

describe('apply on a proxied workflow', () => {
  const edits: Edit[] = [
    { type: 'delete', id: 'text.1' },
    { type: 'swap', id: 'text.1', nodeType: 'writer' }
  ];

  it.each(edits)('$type gives what it gives on plain data', (edit) => {
    const proxied = $state(workflow());
    const env = { nodeTypes: NODE_TYPES };
    expect(() => structuredClone(proxied)).toThrow();

    const result = apply(proxied, edit, env);
    const plain = apply(workflow(), edit, env);

    expect(JSON.parse(JSON.stringify(result))).toEqual(JSON.parse(JSON.stringify(plain)));
    expect(JSON.parse(JSON.stringify(proxied))).toEqual(workflow());
  });
});
