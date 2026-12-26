import { describe, it, expect } from 'vitest';
import { keepUnchangedEdges, keepUnchangedNodes, sameNodeData } from '$lib/utils/unchangedNodes.js';

const config = { a: 1 };
const node = (id: string, x = 0) => ({
  id,
  position: { x, y: 0 },
  measured: { width: 10, height: 10 },
  data: { label: id, config }
});

describe('keepUnchangedNodes', () => {
  it('keeps the object of a node that holds the same', () => {
    const current = [node('a'), node('b')];
    const [a, b] = keepUnchangedNodes([node('a'), node('b', 5)], current);
    expect(a).toBe(current[0]);
    expect(b).not.toBe(current[1]);
    expect(b.position.x).toBe(5);
  });

  it('takes the new node when its data or a flag differs', () => {
    const current = [node('a'), node('b')];
    const next = [
      { ...node('a'), data: { label: 'a', config: { a: 1 } } },
      { ...node('b'), selected: true }
    ];
    expect(keepUnchangedNodes(next, current)).toEqual(next);
    expect(keepUnchangedNodes(next, current)[0]).toBe(next[0]);
    expect(keepUnchangedNodes(next, current)[1]).toBe(next[1]);
  });

  it('compares node data without the canvas callbacks', () => {
    const data = { label: 'a', config };
    expect(sameNodeData(data, { ...data, onConfigOpen: () => {} })).toBe(true);
    expect(sameNodeData(data, { ...data, label: 'b' })).toBe(false);
  });
});

describe('keepUnchangedEdges', () => {
  const edge = (id: string, stroke = 'red') => ({ id, style: { stroke }, classes: ['x'] });

  it('gives back the current list when nothing changed', () => {
    const current = [edge('a'), edge('b')];
    expect(keepUnchangedEdges([edge('a'), edge('b')], current)).toBe(current);
  });

  it('keeps the unchanged edges of a list that changed', () => {
    const current = [edge('a'), edge('b')];
    const next = keepUnchangedEdges([edge('a'), edge('b', 'blue')], current);
    expect(next).not.toBe(current);
    expect(next[0]).toBe(current[0]);
    expect(next[1].style.stroke).toBe('blue');
    expect(keepUnchangedEdges([edge('a')], current)).toEqual([current[0]]);
  });
});
