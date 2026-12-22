import { describe, expect, it } from 'vitest';
import { seatAxis } from './seatAxis';

describe('seatAxis', () => {
  it('leaves room above a high that falls on a round number', () => {
    // The final projection's 240 used to be the axis top, under the "Final" label.
    expect(seatAxis(218, 240)).toEqual({ min: 210, max: 250, ticks: [210, 220, 230, 240, 250] });
  });

  it('keeps at least a tenth of the plot clear for any high', () => {
    for (let high = 200; high <= 330; high++) {
      const a = seatAxis(195, high);
      expect(a.max - Math.max(218, high)).toBeGreaterThanOrEqual((a.max - a.min) / 10);
    }
  });

  it('always takes in the 218 majority line', () => {
    const above = seatAxis(230, 260);
    expect(above.min).toBeLessThanOrEqual(218);
    const below = seatAxis(150, 200);
    expect(below.max).toBeGreaterThan(218);
  });
});
