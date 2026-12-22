import { describe, expect, it } from 'vitest';
import { buildLiveSummary } from './liveSummary';

const meta = (phase: string) => ({
  generated_at: '2026-12-20T11:42:00Z',
  generic_ballot: { margin: 8.933 },
  national: { projected: { d_seats: 240, r_seats: 195 }, actual: { d_seats: 215, r_seats: 220 } },
  election: {
    cycle: 2026, phase, freeze_at: '2026-11-03T10:00:00Z',
    final_projection: { generated_at: '2026-11-03T02:30:54Z' },
  },
});
const results = (over: object = {}, pr: object = {}) => ({
  meta: { all_called: true, all_certified: false, seats_called: 435, ...over },
  national: {
    as_elected: { d_seats: 260, r_seats: 175, other_seats: 0 },
    under_pr: { d_seats: 250, r_seats: 185, pending_seats: 0, ...pr },
  },
  states: [{ under_pr: {} }],
});

describe('buildLiveSummary', () => {
  it('reads as provisional results once every race is called', () => {
    const { todayLine, noscriptSummary } = buildLiveSummary(meta('counting'), results());
    expect(todayLine).toBe(' 2026 results (provisional): D 260 / R 175 elected; D 250 / R 185 under PR.');
    expect(noscriptSummary).toContain('voters elected D 260 / R 175. Allocated proportionally, the votes give D 250 / R 185.');
    expect(noscriptSummary).toContain('The final projection, published Nov 2, 2026, was D 240 / R 195 at D+8.9.');
  });

  it('drops every counting word once all states certify', () => {
    const { todayLine, noscriptSummary } = buildLiveSummary(meta('results'), results({ all_certified: true }));
    expect(noscriptSummary).toContain('the certified vote gives D 250 / R 185');
    expect(todayLine + noscriptSummary).not.toMatch(/provisional|so far|called|frozen/);
  });

  it('says how much is missing while the count is open', () => {
    const { todayLine, noscriptSummary } = buildLiveSummary(
      meta('counting'),
      results({ all_called: false, seats_called: 399 }, { pending_seats: 1 }),
    );
    expect(todayLine).toContain('called so far');
    expect(noscriptSummary).toContain('399 of 435 races called');
    expect(noscriptSummary).toContain('with 1 seat in states not yet reporting');
  });

  it('falls back to the final projection, then to nothing', () => {
    expect(buildLiveSummary(meta('counting'), null).todayLine).toBe(
      ' Final 2026 projection: D 240 / R 195 (polls D+8.9), published Nov 2, 2026.',
    );
    expect(buildLiveSummary(null, null)).toEqual({ todayLine: '', noscriptSummary: '' });
  });
});
