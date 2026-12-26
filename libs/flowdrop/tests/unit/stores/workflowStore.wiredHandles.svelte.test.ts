import { describe, it, expect, vi } from 'vitest';
import { indexWiredHandles, wiredHandleIds } from '$lib/utils/wiredHandles.js';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { node, workflow } from '../utils/swimlanes/fixtures.js';

vi.mock('$lib/utils/wiredHandles.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('$lib/utils/wiredHandles.js')>();
  return { ...actual, indexWiredHandles: vi.fn(actual.indexWiredHandles) };
});

const wire = (id: string, source: string, target: string) => ({
  id,
  source,
  target,
  sourceHandle: `${source}-output-o`,
  targetHandle: `${target}-input-i`
});

describe('the wired handles of the workflow store', () => {
  it('passes over the edges once for all cards, and again when they change', () => {
    const fd = createFlowDropInstance({ id: 'wired-handles' });
    const ids = ['a', 'b', 'c', 'd'];
    fd.workflow.initialize({
      ...workflow(ids.map((id) => node(id, 0, 0))),
      edges: [wire('1', 'a', 'b'), wire('2', 'b', 'c')]
    });
    vi.mocked(indexWiredHandles).mockClear();

    for (const id of ids) {
      expect(fd.workflow.wiredHandles(id)).toEqual(wiredHandleIds(fd.workflow.edges, id));
    }
    expect(indexWiredHandles).toHaveBeenCalledTimes(1);

    fd.workflow.updateEdges([wire('3', 'c', 'd')]);
    expect([...fd.workflow.wiredHandles('d')]).toEqual(['d-input-i']);
    expect(fd.workflow.wiredHandles('a').size).toBe(0);
    expect(indexWiredHandles).toHaveBeenCalledTimes(2);
    fd.destroy();
  });
});
