import { describe, it, expect } from 'vitest';
import { placeAnchored } from '$lib/utils/anchoredPopover.js';

const view = { width: 1000, height: 800 };
const popup = { width: 200, height: 150 };
const at = (left: number, top: number) => ({ left, top, right: left + 100, bottom: top + 30 });

describe('placeAnchored', () => {
  it('opens below, at the start edge', () => {
    expect(placeAnchored(at(100, 100), popup, view, { gap: 4 })).toEqual({
      left: 100,
      top: 130,
      maxHeight: 800 - 130 - 4 - 8
    });
  });

  it('lines up with the end edge', () => {
    expect(placeAnchored(at(400, 100), popup, view, { align: 'end' }).left).toBe(300);
  });

  it('opens above when it does not fit below and there is more room above', () => {
    expect(placeAnchored(at(100, 700), popup, view, { gap: 4 })).toEqual({
      left: 100,
      bottom: 100,
      maxHeight: 700 - 4 - 8
    });
  });

  it('stays below, shortened, when above has even less room', () => {
    const box = placeAnchored(at(100, 100), { width: 200, height: 900 }, view);
    expect(box.top).toBe(130);
    expect(box.maxHeight).toBe(662);
  });

  it('keeps inside the window on both sides', () => {
    expect(placeAnchored(at(950, 100), popup, view).left).toBe(792);
    expect(placeAnchored(at(20, 100), popup, view, { align: 'end' }).left).toBe(8);
  });
});
