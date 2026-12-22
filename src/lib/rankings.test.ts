import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distortionGap, mostDistorted, RANKINGS_CYCLE, rankedStates, rankGains, shiftUnderPr, sweeps, TOP_N } from './rankings';
import type { ResultsPayload, ResultsState } from './types';

const file: ResultsPayload = JSON.parse(readFileSync(`public/data/results_${RANKINGS_CYCLE}.json`, 'utf8'));
const states = rankedStates(file);

/** A made-up state: `d` of `seats` elected, a vote share, and Democratic seats under PR. */
const made = (code: string, seats: number, d: number, dShare: number, prD: number, over: Partial<ResultsState> = {}) =>
  ({
    fips: code,
    code,
    name: code,
    seats,
    status: 'certified',
    as_elected: { d_seats: d, r_seats: seats - d, other_seats: 0, uncalled_seats: 0 },
    two_party_share: { d_share: dShare, r_share: 1 - dShare },
    under_pr: { d_seats: prD, r_seats: seats - prD },
    ...over,
  }) as ResultsState;
const rank = (...list: ResultsState[]) => rankedStates({ ...file, states: list });

describe('rankings', () => {
  it('cover all 50 states and add up to the national result', () => {
    expect(states).toHaveLength(50);
    const sum = (f: (s: (typeof states)[number]) => number) => states.reduce((n, s) => n + f(s), 0);
    expect(sum((s) => s.elected.d_seats)).toBe(file.national.as_elected.d_seats);
    expect(sum((s) => s.underPr.d_seats)).toBe(file.national.under_pr.d_seats);
    expect(sum(shiftUnderPr)).toBe(file.national.under_pr.d_seats - file.national.as_elected.d_seats);
  });

  it('leave out states still counting and mark provisional ones', () => {
    const list = rank(
      made('AA', 4, 4, 0.6, 2),
      made('BB', 4, 3, 0.6, 2, { as_elected: { d_seats: 3, r_seats: 0, other_seats: 0, uncalled_seats: 1 } }),
      made('CC', 4, 4, 0.6, 2, { under_pr: null, two_party_share: null, status: 'pending' }),
      made('DD', 4, 1, 0.6, 2, { status: 'provisional' }),
    );
    expect(list.map((s) => [s.code, s.provisional])).toEqual([['AA', false], ['DD', true]]);
  });

  it('rank the gap between seats and votes in either direction, without single-seat states', () => {
    const list = rank(made('AA', 1, 1, 0.51, 1), made('BB', 10, 9, 0.6, 6), made('CC', 10, 1, 0.55, 6));
    expect(mostDistorted(list).map((r) => [r.rank, r.state.code, Number(r.gap.toFixed(2))])).toEqual([
      [1, 'CC', -0.45],
      [2, 'BB', 0.3],
    ]);
    expect(mostDistorted(states)).toHaveLength(TOP_N);
    const left = states.filter((s) => s.seats > 1 && !mostDistorted(states).some((r) => r.state === s));
    const smallest = Math.min(...mostDistorted(states).map((r) => Math.abs(r.gap)));
    for (const s of left) expect(Math.abs(distortionGap(s))).toBeLessThanOrEqual(smallest);
  });

  it.each(['D', 'R'] as const)('keep every state tied with the tenth for %s gains, and give ties one rank', (party) => {
    const rows = rankGains(states, party);
    const gain = (s: (typeof states)[number]) => (party === 'D' ? shiftUnderPr(s) : -shiftUnderPr(s));
    const last = rows[rows.length - 1].gain;
    expect(rows.length).toBeGreaterThanOrEqual(TOP_N);
    expect(rows).toHaveLength(states.filter((s) => gain(s) >= last).length);
    for (const r of rows) {
      expect(r.gain).toBe(gain(r.state));
      expect(r.rank).toBe(rows.filter((o) => o.gain > r.gain).length + 1);
    }
  });

  it('list every sweep by the vote share that won no seats', () => {
    const list = rank(made('AA', 3, 3, 0.7, 2), made('BB', 3, 0, 0.45, 1), made('CC', 3, 1, 0.5, 2), made('DD', 1, 1, 0.6, 1));
    expect(sweeps(list).map((r) => [r.state.code, r.winner, Number(r.losingShare.toFixed(2))])).toEqual([
      ['BB', 'R', 0.45],
      ['AA', 'D', 0.3],
    ]);
  });
});
