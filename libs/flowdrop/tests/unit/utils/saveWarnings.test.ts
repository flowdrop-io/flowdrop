import { describe, it, expect } from 'vitest';
import { parseSaveWarnings, splitSaveWarnings } from '$lib/utils/saveWarnings.js';
import { createTestWorkflow } from '../../utils/index.js';

describe('parseSaveWarnings', () => {
  it('keeps code, message, locator and url', () => {
    const warning = { code: 'c', message: 'M', locator: 'node.a.b', url: '/x' };

    expect(parseSaveWarnings([warning])).toEqual([warning]);
  });

  it('leaves out an empty or null locator and url', () => {
    expect(parseSaveWarnings([{ code: 'c', message: 'M', locator: '', url: null }])).toEqual([
      { code: 'c', message: 'M' }
    ]);
  });

  it('skips entries with nothing to show', () => {
    expect(parseSaveWarnings([null, 'text', { code: 'c' }, { message: 'M' }])).toEqual([
      { code: '', message: 'M' }
    ]);
  });

  it.each([undefined, null, {}, 'warnings'])('answers none for %j', (value) => {
    expect(parseSaveWarnings(value)).toEqual([]);
  });
});

describe('splitSaveWarnings', () => {
  it('returns the response as it is when the backend sends no warnings', () => {
    const data = createTestWorkflow({ id: 'wf-1' });

    const { workflow, warnings } = splitSaveWarnings(data);

    expect(workflow).toBe(data);
    expect(warnings).toEqual([]);
  });

  it.each(['7', 7, true, null])('returns an answer that is no workflow as it is: %j', (data) => {
    expect(splitSaveWarnings(data as never)).toEqual({ workflow: data, warnings: [] });
  });

  it('takes the warnings off the workflow', () => {
    const data = { ...createTestWorkflow({ id: 'wf-1' }), warnings: [{ code: 'c', message: 'M' }] };

    const { workflow, warnings } = splitSaveWarnings(data);

    expect(workflow).not.toHaveProperty('warnings');
    expect(workflow.id).toBe('wf-1');
    expect(warnings).toEqual([{ code: 'c', message: 'M' }]);
  });
});
