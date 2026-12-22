import { describe, expect, it } from 'vitest';
import { mapLabel, seatsHeading, stateLabel } from './mapLabels';
import { PRESET_MINORS } from './parties';
import { buildSandboxPayload } from './sandboxSwing';
import type { ProjectionPayload } from './types';

const PAYLOAD: ProjectionPayload = {
  meta: {
    generated_at: '',
    data_source: 'test',
    method: 'sainte-lague',
    generic_ballot_margin: 0,
    baseline_2024_margin: 0,
    swing: 0,
  },
  national: {
    seats: 38,
    projected: { d_seats: 17, r_seats: 21 },
    actual: { d_seats: 13, r_seats: 25 },
  },
  states: [
    {
      fips: '48',
      code: 'TX',
      name: 'Texas',
      seats: 38,
      actual: { d_seats: 13, r_seats: 25 },
      baseline_2024: { d_share: 0.45, r_share: 0.55 },
      projected: { d_share: 0.45, r_share: 0.55, d_seats: 17, r_seats: 21 },
    },
  ],
};
const TX = PAYLOAD.states[0];

describe('stateLabel', () => {
  it('names the past cycle and does not call its votes projected', () => {
    const label = stateLabel(TX, 'balance', { retroYear: 2016 });
    expect(label).toBe(
      'Texas, 38 seats: as elected in 2016 13 Democratic, 25 Republican; under PR (2016 vote) 17 Democratic, 21 Republican.',
    );
  });

  it('names the Sandbox method, slider value included, and every party with seats', () => {
    const sandboxPayload = buildSandboxPayload(
      PAYLOAD,
      [{ party: PRESET_MINORS.PROG, national_share: 0.15 }],
      0.05,
      'MMD-3',
      435,
      { mmdMagnitude: 10 },
    );
    const label = stateLabel(TX, 'distortion', { sandboxPayload }, sandboxPayload.states[0]);
    expect(label).toContain('projected under MMD-10');
    expect(label).toMatch(/\d+ Progressive Left\.$/);
    expect(mapLabel({ sandboxPayload })).toContain('under MMD-10');
  });

  it('says what a shift is measured against in a bigger House', () => {
    const sandboxPayload = buildSandboxPayload(PAYLOAD, [], 0, 'PR', 573);
    const state = sandboxPayload.states[0];
    expect(state.total_seats).toBeGreaterThan(38);
    const label = stateLabel(TX, 'distortion', { sandboxPayload }, state);
    expect(label).toContain('as elected in 2024 (38 seats)');
    expect(label).toContain(`compared with 2024 scaled to ${state.total_seats} seats`);
  });
});

it('seatsHeading keeps "projected" for projections', () => {
  expect(seatsHeading(TX, {})).toBe('Projected under PR');
  expect(seatsHeading(TX, { retroYear: 2018 })).toBe('Under PR (2018 vote)');
});
