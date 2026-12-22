/**
 * Figures quoted in the Methodology and About text.
 *
 * The final 2026 projection never changes, so its numbers are written here and
 * the text reads the same whether or not a data file loads.
 * tests/methodologyFacts.test.ts checks each one against the frozen projection
 * and the committed data, and recomputes every worked example with allocation.ts.
 */

export const FINAL_PROJECTION = {
  /** Generic-ballot average, D-positive points. */
  ballotMargin: 8.933,
  /** The same average over likely-voter polls only. */
  likelyVoterMargin: 8.83,
  /** 2024 national House margin as a share of all votes, D-positive points. */
  baselineMargin: -2.511,
  swing: 11.44,
  pr: { d: 240, r: 195 },
  range: { dLow: 234, dHigh: 242, rLow: 193, rHigh: 201 },
  california: { elasticity: 1.703, swing: 19.489, dSeats2024: 32, dSeatsFinal: 37 },
  pennsylvania: { elasticity: 0.509, swing: 5.825 },
} as const;

/** 2024 national House margin counting only Democratic and Republican votes. */
export const TWO_PARTY_MARGIN_2024 = -2.59;

export const HOUSE_2024 = {
  elected: { d: 215, r: 220 },
  pr: { d: 213, r: 222 },
} as const;

/**
 * The 2026 vote as counted when this was written. Shown until
 * /data/results_2026.json loads, which then replaces it; the last states to
 * certify can move it slightly.
 */
export const RESULTS_2026 = {
  voteMargin: 14.44,
  pr: { d: 250, r: 185 },
} as const;
