import { describe, expect, it, vi } from 'vitest';
import { buildLaneEntries } from '$lib/editor/laneMenu.js';
import { chat, lane, set, workflow } from '../utils/swimlanes/fixtures.js';

const actions = () => ({ put: vi.fn(), takeOut: vi.fn() });
const rows = (entries: ReturnType<typeof buildLaneEntries>) =>
  entries.map((entry) => ('label' in entry ? [entry.label, entry.checked] : entry.heading));

describe('buildLaneEntries', () => {
  it('is empty without lanes', () => {
    expect(buildLaneEntries(workflow([]), ['a'], actions())).toEqual([]);
  });

  it('lists every lane with the current one ticked, then the way out', () => {
    expect(rows(buildLaneEntries(chat(), ['a1'], actions()))).toEqual([
      'Move to lane',
      ['A', true],
      ['B', false],
      ['Take out of the lanes', undefined]
    ]);
  });

  it('ticks nothing for a selection over two lanes', () => {
    const entries = buildLaneEntries(chat(), ['a1', 'b1'], actions());
    expect(entries.filter((entry) => 'checked' in entry && entry.checked)).toEqual([]);
  });

  it('names the set when there are several, as they lie on the canvas', () => {
    const document = workflow([], {
      a: { ...set([lane('x', 200)], [0, 900]), label: 'Second' },
      b: set([lane('y', 200)], [0, 0])
    });
    expect(rows(buildLaneEntries(document, [], actions())).slice(1, 3)).toEqual([
      ['Chat: Y', false],
      ['Second: X', false]
    ]);
  });

  it('cannot take out what is in no lane, and calls the actions', () => {
    const calls = actions();
    const entries = buildLaneEntries(chat(), ['l1'], calls);
    expect(entries.at(-1)).toMatchObject({ disabled: true });
    const second = entries[2];
    if ('run' in second) second.run({} as never);
    expect(calls.put).toHaveBeenCalledWith({ setId: 's', laneId: 'b' }, ['l1']);
  });
});
