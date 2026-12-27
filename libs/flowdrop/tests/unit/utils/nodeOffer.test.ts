import { describe, it, expect } from 'vitest';
import {
  isOffered,
  markerOf,
  offeredTypes,
  typeTooltip,
  withMarker
} from '$lib/utils/nodeOffer.js';
import type { NodeMetadata } from '$lib/types/index.js';

const type = (extra: Partial<NodeMetadata>) => ({ node_type_id: 'a', ...extra }) as NodeMetadata;

describe('offered types', () => {
  it('leaves out hidden types and types the user may not add, and keeps the order', () => {
    const list = [
      type({ node_type_id: 'plain' }),
      type({ node_type_id: 'hidden', palette: { hidden: true } }),
      type({ node_type_id: 'forbidden', can: { add: false } }),
      type({ node_type_id: 'open', palette: {}, can: { add: true, edit: false } })
    ];
    expect(offeredTypes(list).map((t) => t.node_type_id)).toEqual(['plain', 'open']);
    expect(offeredTypes(undefined)).toEqual([]);
  });

  it('does not read anything into a marker', () => {
    expect(isOffered(type({ marker: { label: 'Deprecated', tone: 'warning' } }))).toBe(true);
  });
});

describe('markers', () => {
  it('settles the tone and ignores a marker without a word', () => {
    expect(markerOf(type({ marker: { label: 'Beta' } }))?.tone).toBe('neutral');
    expect(markerOf(type({ marker: { label: 'Beta', tone: 'pink' as never } }))?.tone).toBe(
      'neutral'
    );
    expect(markerOf(type({ marker: { label: ' ' } }))).toBeUndefined();
    expect(markerOf(type({ marker: 'Beta' as never }))).toBeUndefined();
    expect(markerOf(undefined)).toBeUndefined();
  });

  it('puts the word in the name and the sentence in the tooltip', () => {
    const old = type({ marker: { label: 'Deprecated', message: 'Use B instead' } });
    expect(withMarker('Add A', old)).toBe('Add A, Deprecated');
    expect(withMarker('Add A', type({}))).toBe('Add A');
    expect(typeTooltip(old, 'Does A')).toBe('Does A\nUse B instead');
    expect(typeTooltip(type({}))).toBeUndefined();
  });
});
