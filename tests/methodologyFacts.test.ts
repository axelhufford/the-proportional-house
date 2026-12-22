/**
 * Every figure and worked example in the Methodology and About text, checked
 * against the frozen projection and the committed data, or recomputed with the
 * site's own allocators.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allocate, allocateN, type AllocationMethod } from '../src/lib/allocation';
import {
  CUBE_ROOT_HOUSE_SIZE,
  WYOMING_RULE_HOUSE_SIZE,
} from '../src/lib/apportionment';
import {
  FINAL_PROJECTION,
  HOUSE_2024,
  RESULTS_2026,
  TWO_PARTY_MARGIN_2024,
} from '../src/lib/methodologyFacts';
import { HOUSE_VOTES_2024 } from '../src/lib/houseVote2024';
import { allocateMMD, allocateMMP } from '../src/lib/methods';
import { TOTAL_APPORTIONMENT_POPULATION_2020, WYOMING_POPULATION_2020 } from '../src/lib/statePopulations';
import type { ProjectionPayload, ResultsPayload } from '../src/lib/types';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const frozen: ProjectionPayload = read('data-pipeline/frozen/2026/projection.json');
const clerk = read('data-pipeline/baseline/house_2024.json');
const retros = read('public/data/retrospectives.json');
const results: ResultsPayload = read('public/data/results_2026.json');

const seats = (n: number, d: number, r: number, method: AllocationMethod = 'sainte-lague') => {
  const a = allocate({ seats: n, d_votes: d, r_votes: r }, method);
  return [a.d_seats, a.r_seats];
};
const pr2024 = frozen.states.map((s) => ({
  s,
  d: seats(s.seats, s.baseline_2024.d_share, s.baseline_2024.r_share)[0],
}));
const state = (code: string) => frozen.states.find((s) => s.code === code)!;

describe('final projection figures', () => {
  it('match the frozen projection', () => {
    const { meta, national } = frozen;
    const f = FINAL_PROJECTION;
    expect(f.ballotMargin).toBe(meta.generic_ballot_margin);
    expect(f.baselineMargin).toBe(meta.baseline_2024_margin);
    expect(f.swing).toBe(meta.swing);
    expect(f.likelyVoterMargin).toBe(meta.ballot_variants!.find((v) => v.id === 'lv')!.margin);
    expect(f.pr).toEqual({ d: national.projected.d_seats, r: national.projected.r_seats });
    expect(f.range).toEqual({
      dLow: meta.uncertainty!.d_seats_low,
      dHigh: meta.uncertainty!.d_seats_high,
      rLow: meta.uncertainty!.r_seats_low,
      rHigh: meta.uncertainty!.r_seats_high,
    });
    for (const [code, fact] of [['CA', f.california], ['PA', f.pennsylvania]] as const) {
      expect(fact.elasticity).toBe(state(code).state_elasticity);
      expect(fact.swing).toBe(state(code).state_swing_applied);
    }
    expect(state('CA').seats).toBe(52);
  });

  it('California gains the most seats between the 2024 vote and the projection', () => {
    const gains = pr2024
      .map(({ s, d }) => ({ code: s.code, from: d, to: s.projected.d_seats, gain: s.projected.d_seats - d }))
      .sort((a, b) => b.gain - a.gain);
    const { dSeats2024, dSeatsFinal } = FINAL_PROJECTION.california;
    expect(gains[0]).toMatchObject({ code: 'CA', from: dSeats2024, to: dSeatsFinal });
    expect(gains[1].gain).toBeLessThan(gains[0].gain);
  });

  it('match the 2024 House and its two-party margin', () => {
    const { actual } = frozen.national;
    expect(HOUSE_2024.elected).toEqual({ d: actual.d_seats, r: actual.r_seats });
    const d = pr2024.reduce((n, x) => n + x.d, 0);
    expect(HOUSE_2024.pr).toEqual({ d, r: 435 - d });
    // The Clerk's national totals (page 86).
    const [dVotes, rVotes, all] = [70_603_463, 74_358_731, 149_543_421];
    expect((100 * (dVotes - rVotes)) / all).toBeCloseTo(FINAL_PROJECTION.baselineMargin, 2);
    expect((100 * (dVotes - rVotes)) / (dVotes + rVotes)).toBeCloseTo(TWO_PARTY_MARGIN_2024, 2);
  });

  it('the stand-in for the 2026 vote is close to the current count', () => {
    // Loose on purpose: a late certification may move the vote slightly.
    expect(results.national.two_party_d_margin_points!).toBeCloseTo(RESULTS_2026.voteMargin, 0);
  });
});

describe('worked examples', () => {
  it('10 seats at 60/40 split 6-4', () => {
    expect(seats(10, 60, 40)).toEqual([6, 4]);
  });

  it('12 seats at 62/38 split 7-5, or 8-4 under D’Hondt', () => {
    expect(seats(12, 62, 38)).toEqual([7, 5]);
    expect(seats(12, 62, 38, 'hamilton')).toEqual([7, 5]);
    expect(seats(12, 62, 38, 'dhondt')).toEqual([8, 4]);
  });

  it('two seats split evenly up to 75%', () => {
    const shares = (d: number) => ({
      total_seats: 2, vote_shares: [d, 1 - d], party_ids: ['D', 'R'], actual_d_seats: 1, actual_r_seats: 1,
    });
    expect(allocateMMD(shares(0.74), 2)).toEqual([1, 1]);
    expect(allocateMMD(shares(0.76), 2)).toEqual([2, 0]);
  });

  it('a third party needs about 14–20% for one of three seats and 9–11% for one of five', () => {
    // Smallest share that wins a seat, over every split of the two large parties.
    const needed = (n: number) => {
      const out: number[] = [];
      for (let lead = 50; lead <= 100; lead++) {
        for (let third = 0; third < 50; third += 0.1) {
          const rest = (100 - third) / 100;
          if (allocateN({ seats: n, votes: [lead * rest, (100 - lead) * rest, third] })[2] > 0) {
            out.push(third);
            break;
          }
        }
      }
      return [Math.round(Math.min(...out)), Math.round(Math.max(...out))];
    };
    expect(needed(3)).toEqual([14, 20]);
    expect(needed(5)).toEqual([9, 11]);
  });

  it('House sizes and people per member', () => {
    expect(WYOMING_RULE_HOUSE_SIZE).toBe(573);
    expect(CUBE_ROOT_HOUSE_SIZE).toBe(692);
    const people = TOTAL_APPORTIONMENT_POPULATION_2020;
    expect(Math.round(people / 1e6)).toBe(331);
    expect(Math.round(WYOMING_POPULATION_2020 / 1e3)).toBe(578);
    expect(Math.round(people / 692 / 1e3)).toBe(478);
    expect(Math.round(people / 435 / 1e3)).toBe(761);
  });

  it('an 8-4 delegation grown to 16 seats starts from 11-5', () => {
    // All seats from districts, so the result is the scaled delegation itself.
    const input = {
      total_seats: 16, vote_shares: [0.5, 0.5], party_ids: ['D', 'R'], actual_d_seats: 8, actual_r_seats: 4,
    };
    expect(allocateMMP(input, 1)).toEqual([11, 5]);
  });
});

describe('claims about every election on the site', () => {
  const elections: Record<string, { code: string; seats: number; d: number; r: number }[]> = {
    projection: frozen.states.map((s) => ({
      code: s.code, seats: s.seats, d: s.projected.d_share, r: s.projected.r_share,
    })),
    2026: results.states.flatMap((s) =>
      s.two_party_share
        ? [{ code: s.code, seats: s.seats, d: s.two_party_share.d_share, r: s.two_party_share.r_share }]
        : [],
    ),
  };
  for (const [year, cycle] of Object.entries<any>(retros.cycles)) {
    elections[year] = cycle.states.map((s: any) => ({
      code: s.code, seats: s.seats, d: s.two_party_share.d_share, r: s.two_party_share.r_share,
    }));
  }

  it.each(Object.keys(elections))('%s: Hamilton equals Sainte-Laguë and D’Hondt is within one seat', (name) => {
    expect(elections[name].length).toBeGreaterThan(40);
    for (const s of elections[name]) {
      const [base] = seats(s.seats, s.d, s.r);
      expect(seats(s.seats, s.d, s.r, 'hamilton')[0], s.code).toBe(base);
      expect(Math.abs(seats(s.seats, s.d, s.r, 'dhondt')[0] - base), s.code).toBeLessThanOrEqual(1);
    }
  });

  it('swapping the parties’ votes swaps their seats', () => {
    for (const s of elections.projection) {
      expect(seats(s.seats, s.r, s.d), s.code).toEqual(seats(s.seats, s.d, s.r).reverse());
    }
  });
});

describe('claims about 2024 and 2016', () => {
  it('16 of the 27 states with more than five seats were two or more seats from proportional', () => {
    const large = pr2024.filter(({ s }) => s.seats > 5);
    expect(large).toHaveLength(27);
    expect(large.filter(({ s, d }) => Math.abs(s.actual.d_seats - d) >= 2)).toHaveLength(16);
  });

  it('the states named won more seats than votes', () => {
    const lead = (code: string) => state(code).actual.d_seats / state(code).seats - state(code).baseline_2024.d_share;
    for (const code of ['CA', 'IL']) expect(lead(code), code).toBeGreaterThan(0.1);
    for (const code of ['FL', 'NC']) expect(lead(code), code).toBeLessThan(-0.1);
  });

  it('Connecticut and Oklahoma elected one party with 59% and 68%', () => {
    expect(state('CT').actual).toEqual({ d_seats: 5, r_seats: 0 });
    expect(Math.round(state('CT').baseline_2024.d_share * 100)).toBe(59);
    expect(state('OK').actual).toEqual({ d_seats: 0, r_seats: 5 });
    expect(Math.round(state('OK').baseline_2024.r_share * 100)).toBe(68);
  });

  it('MMP-50 gives the same national total as Pure PR', () => {
    const d = pr2024.reduce(
      (n, { s }) =>
        n +
        allocateMMP(
          {
            total_seats: s.seats,
            vote_shares: [s.baseline_2024.d_share, s.baseline_2024.r_share],
            party_ids: ['D', 'R'],
            actual_d_seats: s.actual.d_seats,
            actual_r_seats: s.actual.r_seats,
          },
          0.5,
        )[0],
      0,
    );
    expect(d).toBe(HOUSE_2024.pr.d);
  });

  it('proportional representation would have moved 20 seats toward Democrats in 2016', () => {
    expect(retros.series.find((c: any) => c.year === 2016).d_gain).toBe(20);
  });

  it('the baseline replaced the three listed districts and Vermont, whose seat is the same with its real votes', () => {
    const replaced = clerk.states.flatMap((s: any) => s.imputed_district_ids ?? []);
    expect(replaced.sort()).toEqual(['LA-4', 'VT-AL', 'WA-4', 'WA-9']);
    const vt = HOUSE_VOTES_2024.VT;
    expect([vt.d, vt.r]).toEqual([218_398, 104_451]);
    expect(((vt.d / (vt.d + vt.r)) * 100).toFixed(1)).toBe('67.6');
    expect((state('VT').baseline_2024.d_share * 100).toFixed(1)).toBe('66.0');
    expect(seats(1, vt.d, vt.r)).toEqual([1, 0]);
    expect(state('VT').projected.d_seats).toBe(1);
  });
});
