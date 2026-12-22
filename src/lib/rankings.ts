/**
 * The /rankings boards and table: the House voters elected in RANKINGS_CYCLE
 * against proportional representation of the same vote.
 */
import type { ResultsPayload, ResultsState, SeatSplit } from './types';

/**
 * The latest election with results. A fixed year, not the projection's cycle:
 * once a new cycle opens, its results file has no votes in it for months.
 */
export const RANKINGS_CYCLE = 2026;

export const TOP_N = 10;

export interface RankedState {
  fips: string;
  code: string;
  name: string;
  seats: number;
  elected: SeatSplit;
  underPr: SeatSplit;
  /** Democratic share of the two-party vote. */
  dShare: number;
  provisional: boolean;
}

export interface Ranked {
  state: RankedState;
  /** Tied states share a rank. */
  rank: number;
}

/** States with every seat called and votes counted; the others can't be ranked yet. */
export function rankedStates(results: ResultsPayload): RankedState[] {
  return results.states
    .filter(
      (s): s is ResultsState & { under_pr: SeatSplit; two_party_share: { d_share: number } } =>
        !!s.under_pr && !!s.two_party_share && s.as_elected.uncalled_seats === 0,
    )
    .map((s) => ({
      fips: s.fips,
      code: s.code,
      name: s.name,
      seats: s.seats,
      elected: { d_seats: s.as_elected.d_seats, r_seats: s.as_elected.r_seats },
      underPr: { d_seats: s.under_pr.d_seats, r_seats: s.under_pr.r_seats },
      dShare: s.two_party_share.d_share,
      provisional: s.status !== 'certified',
    }));
}

/** Democratic share of seats minus share of the vote; positive means more seats than votes. */
export const distortionGap = (s: RankedState) => s.elected.d_seats / s.seats - s.dShare;

/** Seats Democrats gain (or, if negative, lose) under PR. */
export const shiftUnderPr = (s: RankedState) => s.underPr.d_seats - s.elected.d_seats;

/** One seat can't be split, so states with one are left out of the two vote-share boards. */
const multiSeat = (states: RankedState[]) => states.filter((s) => s.seats > 1);

/** Largest distance between a party's share of seats and of votes. */
export function mostDistorted(states: RankedState[]): (Ranked & { gap: number })[] {
  return multiSeat(states)
    .map((state) => ({ state, gap: distortionGap(state) }))
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    .slice(0, TOP_N)
    .map((x, i) => ({ ...x, rank: i + 1 }));
}

/**
 * States where a party gains seats under PR, most first. States level with the
 * tenth are kept, and equal gains share a rank: cutting at ten would drop some
 * of a tie by name.
 */
export function rankGains(states: RankedState[], party: 'D' | 'R'): (Ranked & { gain: number })[] {
  const gains = states
    .map((state) => ({ state, gain: party === 'D' ? shiftUnderPr(state) : -shiftUnderPr(state) }))
    .filter((x) => x.gain > 0)
    .sort((a, b) => b.gain - a.gain || a.state.name.localeCompare(b.state.name));
  const cutoff = gains[TOP_N - 1]?.gain ?? 0;
  return gains
    .filter((x) => x.gain >= cutoff)
    .map((x) => ({ ...x, rank: gains.findIndex((g) => g.gain === x.gain) + 1 }));
}

/** Every state with two or more seats where one party won them all, by the other party's vote share. */
export function sweeps(states: RankedState[]): (Ranked & { winner: 'D' | 'R'; losingShare: number })[] {
  return multiSeat(states)
    .filter((s) => s.elected.d_seats === s.seats || s.elected.r_seats === s.seats)
    .map((state) => {
      const winner: 'D' | 'R' = state.elected.d_seats === state.seats ? 'D' : 'R';
      return { state, winner, losingShare: winner === 'D' ? 1 - state.dShare : state.dShare };
    })
    .sort((a, b) => b.losingShare - a.losingShare)
    .map((x, i) => ({ ...x, rank: i + 1 }));
}
