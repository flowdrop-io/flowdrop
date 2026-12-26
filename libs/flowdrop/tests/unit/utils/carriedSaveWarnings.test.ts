/** Warnings carried across the page load to a saved copy. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { carrySaveWarnings, takeCarriedSaveWarnings } from '$lib/utils/saveWarnings.js';

const warnings = [{ code: 'needs_approval', message: 'Needs an approval.' }];

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('carried save warnings', () => {
  it('are handed out once, to their own workflow', () => {
    carrySaveWarnings('9', warnings);

    expect(takeCarriedSaveWarnings('1')).toEqual([]);
    expect(takeCarriedSaveWarnings('9')).toEqual(warnings);
    expect(takeCarriedSaveWarnings('9')).toEqual([]);
    expect(sessionStorage.length).toBe(0);
  });

  it('expire, and expired entries of any workflow are removed', () => {
    vi.useFakeTimers();
    carrySaveWarnings('9', warnings);
    carrySaveWarnings('10', warnings);
    vi.advanceTimersByTime(5 * 60 * 1000 + 1);

    expect(takeCarriedSaveWarnings('9')).toEqual([]);
    expect(sessionStorage.length).toBe(0);
  });

  it('drop an unreadable entry and leave other keys alone', () => {
    sessionStorage.setItem('flowdrop:save-warnings:9', '{');
    sessionStorage.setItem('other', 'x');

    expect(takeCarriedSaveWarnings('9')).toEqual([]);
    expect(sessionStorage.getItem('flowdrop:save-warnings:9')).toBeNull();
    expect(sessionStorage.getItem('other')).toBe('x');
  });

  it('are harmless without sessionStorage', () => {
    vi.stubGlobal('sessionStorage', undefined);

    expect(() => carrySaveWarnings('9', warnings)).not.toThrow();
    expect(takeCarriedSaveWarnings('9')).toEqual([]);
  });
});
