import { describe, expect, it, vi } from 'vitest';
import { buildLaneEntries, buildRowEntries, buildSetEntries } from '$lib/editor/laneMenu.js';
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
      ['Y (Chat)', false],
      ['X (Second)', false]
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

describe('the menus of a lane and of a set', () => {
  const row = () => ({
    rename: vi.fn(),
    add: vi.fn(),
    moveTo: vi.fn(),
    remove: vi.fn(),
    removeAll: vi.fn()
  });
  const choose = (entries: ReturnType<typeof buildRowEntries>, id: string) => {
    const entry = entries.find((candidate) => candidate.id === id)!;
    if ('run' in entry) entry.run({} as never);
    return entry;
  };

  it('offers to tidy the lane or the set, and not without cards', () => {
    const tidy = vi.fn();
    const lanes = buildRowEntries(0, 1, { ...row(), tidy });
    expect(choose(lanes, 'tidy')).toMatchObject({ label: 'Tidy this lane', disabled: false });
    const sets = buildSetEntries(1, { ...row(), tidy });
    expect(choose(sets, 'tidy')).toMatchObject({ label: 'Tidy these lanes' });
    expect(tidy).toHaveBeenCalledTimes(2);
    expect(choose(buildRowEntries(0, 1, row()), 'tidy')).toMatchObject({ disabled: true });
  });

  it('adds beside the lane and moves it', () => {
    const calls = row();
    const entries = buildRowEntries(1, 3, calls);
    for (const id of ['add-above', 'add-below', 'up', 'down']) choose(entries, id);
    expect(calls.add.mock.calls).toEqual([[1], [2]]);
    expect(calls.moveTo.mock.calls).toEqual([[0], [2]]);
  });

  it('cannot move past the ends, and says removing keeps the steps', () => {
    const entries = buildRowEntries(0, 1, row());
    expect(choose(entries, 'up')).toMatchObject({ disabled: true });
    expect(choose(entries, 'down')).toMatchObject({ disabled: true });
    expect(choose(entries, 'remove')).toMatchObject({ hint: 'The steps stay', danger: true });
  });

  it('adds at the bottom of a set', () => {
    const calls = row();
    choose(buildSetEntries(3, calls), 'add');
    expect(calls.add).toHaveBeenCalledWith(3);
  });
});
