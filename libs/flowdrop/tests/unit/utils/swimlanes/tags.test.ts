import { describe, it, expect } from 'vitest';
import { swimlaneTags, TAG_HEIGHT } from '$lib/utils/swimlanes/tags.js';
import { lane, set } from './fixtures.js';

/** Two lanes of 200 under the title bar, 600 long, at the flow origin. */
const lanes = set([lane('a', 200), lane('b', 200)], [0, 0], 600);
const view = (x: number, y: number, zoom = 1) => ({ x, y, zoom, width: 800, height: 600 });
const inset = { left: 60, top: 50, bottom: 50 };

describe('swimlaneTags', () => {
  it('gives no tags while the names are in view', () => {
    expect(swimlaneTags(lanes, view(100, 100), inset)).toEqual({ title: null, lanes: new Map() });
  });

  it('puts the names at the left edge, each inside its lane', () => {
    const { title, lanes: tags } = swimlaneTags(lanes, view(-200, 100), inset);
    expect(title).toEqual({ x: 60, y: 100 + (40 - TAG_HEIGHT) / 2, maxWidth: 200 });
    expect(tags.get('a')).toEqual({ x: 60, y: 140 + (200 - TAG_HEIGHT) / 2, maxWidth: 200 });
    // The lower lane ends below the floor of the view: centred in what shows.
    expect(tags.get('b')?.y).toBe((340 + 540 - TAG_HEIGHT) / 2);
  });

  it('never reaches past the right edge of the set', () => {
    expect(swimlaneTags(lanes, view(-500, 100), inset).lanes.get('a')?.maxWidth).toBe(40);
    expect(swimlaneTags(lanes, view(-520, 100), inset).lanes.size).toBe(0);
  });

  it('keeps only the title when the bar is above the view', () => {
    const { title, lanes: tags } = swimlaneTags(lanes, view(100, -100), inset);
    expect(title).toMatchObject({ x: 100, y: 50 });
    expect(tags.size).toBe(0);
  });

  it('keeps a lane tag below the pinned title', () => {
    const { title, lanes: tags } = swimlaneTags(lanes, view(-200, -190), inset);
    expect(tags.has('a')).toBe(false);
    expect(tags.get('b')!.y).toBeGreaterThanOrEqual(title!.y + TAG_HEIGHT);
  });

  it('gives nothing for a set that is out of view', () => {
    expect(swimlaneTags(lanes, view(-700, 100), inset).title).toBeNull();
    expect(swimlaneTags(lanes, view(-200, 700), inset).title).toBeNull();
  });

  it('has no tag for a lane without a label', () => {
    const box = set([{ ...lane('a', 200), label: '' }], [0, 0], 600);
    expect(swimlaneTags(box, view(-200, 100), inset).lanes.size).toBe(0);
  });

  describe('beside a toolbar in the top left', () => {
    const beside = { left: 60, top: 8, bottom: 50, toolbar: { right: 240, bottom: 44 } };

    it('gives no tag while the name is clear of the toolbar', () => {
      expect(swimlaneTags(lanes, view(300, 5), beside).title).toBeNull();
    });

    it('puts the name under the toolbar when it lies behind it', () => {
      expect(swimlaneTags(lanes, view(100, 5), beside).title).toMatchObject({ x: 100, y: 52 });
    });

    it('pins it to the top beside the toolbar when the bar is above the view', () => {
      expect(swimlaneTags(lanes, view(300, -100), beside).title).toMatchObject({ x: 300, y: 8 });
    });
  });
});
