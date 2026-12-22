/**
 * Turns the shipped polling-error sensitivity band into the hero's range
 * sentence. Pure presentation math: the band itself is computed by the
 * pipeline (projection re-run at swing ± ε) and shipped in meta.uncertainty.
 *
 * Shifts are D-positive, the same convention as the hero's dGain: a shift
 * of +19 means "19 seats toward Democrats relative to today's House".
 */
import { seatCount } from './format';
import type { UncertaintyBand } from './types';

export interface SeatShiftBand {
  /** Shift at swing − ε (D seats minus today's actual D seats). */
  lowShift: number;
  /** Shift at swing + ε. */
  highShift: number;
  /** True when ε moves so few seats the band collapses to a point. */
  degenerate: boolean;
}

/** Convert the seat band into shift-vs-today terms (the hero's frame). */
export function seatShiftBand(band: UncertaintyBand, actualDSeats: number): SeatShiftBand {
  const lowShift = band.d_seats_low - actualDSeats;
  const highShift = band.d_seats_high - actualDSeats;
  return { lowShift, highShift, degenerate: lowShift === highShift };
}

/**
 * The clause completing "If the polls missed by the historical ±ε points, …".
 * Covers both-D, both-R, sign-crossing, zero-endpoint, and degenerate bands.
 */
export function describeSeatShiftBand(b: SeatShiftBand): string {
  const { lowShift: lo, highShift: hi } = b;

  if (b.degenerate) {
    if (lo === 0) return 'there would still be no net shift';
    const party = lo > 0 ? 'Democrats' : 'Republicans';
    return `the shift would still be ${seatCount(Math.abs(lo))} toward ${party}`;
  }

  if (lo > 0) {
    // Entire band toward D (lo < hi numerically ⇒ magnitudes ordered).
    return `the shift would be between ${lo} and ${hi} seats toward Democrats`;
  }
  if (hi < 0) {
    // Entire band toward R: magnitudes flip (hi is the smaller miss).
    return `the shift would be between ${Math.abs(hi)} and ${Math.abs(lo)} seats toward Republicans`;
  }
  if (lo === 0) {
    return `the shift would be anywhere from zero to ${seatCount(hi)} toward Democrats`;
  }
  if (hi === 0) {
    return `the shift would be anywhere from zero to ${seatCount(Math.abs(lo))} toward Republicans`;
  }
  // Sign crossing: lo < 0 < hi.
  return `the shift would be anywhere from ${seatCount(Math.abs(lo))} toward Republicans to ${seatCount(hi)} toward Democrats`;
}
