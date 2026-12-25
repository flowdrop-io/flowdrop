import { describe, it, expect } from 'vitest';
import { busLabel } from '$lib/utils/bus/names.js';

describe('busLabel', () => {
  it('takes the plain name, then numbers it from 2, filling gaps', () => {
    expect(busLabel('Bus', [])).toBe('Bus');
    expect(busLabel('Bus', ['Bus'])).toBe('Bus 2');
    expect(busLabel('Bus', ['Bus', 'Bus 3'])).toBe('Bus 2');
    expect(busLabel('Bus', ['Article fields'])).toBe('Bus');
  });
});
