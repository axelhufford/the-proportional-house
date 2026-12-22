import { describe, expect, it } from 'vitest';
import { toApiV1, toApiV1Csv } from './apiShape';
import { buildExport } from './exportData';
import type { ProjectionPayload } from './types';

const PAYLOAD: ProjectionPayload = {
  meta: {
    generated_at: '2026-11-03T02:30:00Z',
    data_source: 'House Clerk + Silver Bulletin generic-ballot polls',
    method: 'sainte-lague',
    generic_ballot_margin: -3.4,
    baseline_2024_margin: -2.5,
    swing: -0.9,
    n_polls_in_average: 46,
  },
  national: {
    seats: 38,
    projected: { d_seats: 16, r_seats: 22 },
    actual: { d_seats: 13, r_seats: 25 },
  },
  states: [
    {
      fips: '48',
      code: 'TX',
      name: 'Texas',
      seats: 38,
      actual: { d_seats: 13, r_seats: 25 },
      baseline_2024: { d_share: 0.41, r_share: 0.59 },
      projected: { d_share: 0.4, r_share: 0.6, d_seats: 16, r_seats: 22 },
    },
  ],
};

describe('buildExport', () => {
  it('leaves the projection files exactly in the public v1 shape', () => {
    const csv = buildExport({ payload: PAYLOAD, viewMode: 'current' }, 'csv');
    expect(csv.filename).toBe('proportional-house-projection.csv');
    expect(csv.content).toBe(toApiV1Csv(PAYLOAD));
    const json = buildExport({ payload: PAYLOAD, viewMode: 'current' }, 'json');
    expect(json.filename).toBe('proportional-house-projection.json');
    expect(JSON.parse(json.content)).toEqual(JSON.parse(JSON.stringify(toApiV1(PAYLOAD))));
  });

  it('marks a Sandbox scenario as hypothetical in the name and on every row', () => {
    const csv = buildExport({ payload: PAYLOAD, viewMode: 'sandbox' }, 'csv');
    expect(csv.filename).toBe('proportional-house-sandbox-R+3.4.csv');
    const [header, row] = csv.content.trimEnd().split('\n');
    expect(header).not.toMatch(/projected/);
    expect(row).toBe('hypothetical R+3.4,TX,Texas,48,38,13,25,16,22,3,0.410000,0.590000,0.400000,0.600000');
    expect(header.split(',')).toHaveLength(row.split(',').length);
  });

  it('keeps the projection’s timestamp, polls and source out of a Sandbox JSON', () => {
    const payload = { ...PAYLOAD, meta: { ...PAYLOAD.meta, swing: -3.4 + 2.5 } };
    const { content } = buildExport({ payload, viewMode: 'sandbox' }, 'json');
    const out = JSON.parse(content);
    expect(out.swing).toBe(-0.9);
    expect(out).toMatchObject({ hypothetical: true, scenario: 'R+3.4', generic_ballot_margin: -3.4 });
    expect(content).not.toMatch(/generated_at|n_polls|Silver Bulletin|api_version|phase/);
  });

  it('labels a past cycle with its own year, never 2024 or "projected"', () => {
    const view = { payload: PAYLOAD, viewMode: 'retrospective' as const, retroYear: 2016 };
    const csv = buildExport(view, 'csv');
    expect(csv.filename).toBe('proportional-house-retrospective-2016.csv');
    const [header, row] = csv.content.trimEnd().split('\n');
    expect(header).not.toMatch(/2024|projected/);
    expect(row.startsWith('2016,TX,Texas,48,38,13,25,16,22,3,')).toBe(true);
    const json = buildExport(view, 'json');
    expect(JSON.parse(json.content).cycle).toBe(2016);
    expect(json.content).not.toMatch(/2024|polls|generated_at/);
  });
});
