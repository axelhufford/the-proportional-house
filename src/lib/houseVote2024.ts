import type { ProjectionPayload, StateProjection } from './types';

/**
 * The 2024 House vote, where a page shows it as an election result.
 *
 * The projection's 2024 baseline uses the presidential vote in four districts
 * without both major parties. Vermont was one by mistake: a Republican ran. The
 * final projection is frozen, so its baseline keeps the figure it was published
 * with, and pages about the 2024 election itself use the votes cast.
 *
 * Votes: U.S. House Clerk. The same numbers are in HOUSE_VOTES_2024 in
 * data-pipeline/build_retrospectives.py.
 */
export const HOUSE_VOTES_2024: Record<string, { d: number; r: number }> = {
  VT: { d: 218_398, r: 104_451 },
};

type Baseline = Pick<StateProjection, 'baseline_2024' | 'imputed_district_count' | 'imputed_district_ids'>;

/** A state's 2024 vote and the districts in it that use the presidential vote. */
export function houseVote2024(s: Baseline & { code: string }): Baseline {
  const votes = HOUSE_VOTES_2024[s.code];
  if (!votes) {
    return {
      baseline_2024: s.baseline_2024,
      imputed_district_count: s.imputed_district_count,
      imputed_district_ids: s.imputed_district_ids,
    };
  }
  const total = votes.d + votes.r;
  return {
    baseline_2024: { d_share: votes.d / total, r_share: votes.r / total },
    imputed_district_count: 0,
    imputed_district_ids: [],
  };
}

/** The projection's states with the 2024 House vote as their baseline. */
export function withHouseVote2024(payload: ProjectionPayload): ProjectionPayload {
  return { ...payload, states: payload.states.map((s) => ({ ...s, ...houseVote2024(s) })) };
}
