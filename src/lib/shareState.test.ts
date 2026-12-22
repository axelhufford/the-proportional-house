import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resultsToProjectionPayload } from './results';
import { cycleToProjectionPayload } from './retrospective';
import { buildSandboxPayload } from './sandboxSwing';
import { stateShare } from './shareState';
import { recomputeWithSwing } from './swing';
import type { ProjectionPayload, StateProjection, ViewMode } from './types';

const load = (f: string) => JSON.parse(readFileSync(`public/data/${f}.json`, 'utf8'));
const projection: ProjectionPayload = load('projection');
const ORIGIN = 'https://proportionalhouse.org';
const tx = (p: ProjectionPayload) => p.states.find((s) => s.code === 'TX')!;
const split = (s: { d_seats: number; r_seats: number }) => `D ${s.d_seats} / R ${s.r_seats}`;

function share(payload: ProjectionPayload, viewMode: ViewMode, extra: object = {}, state: StateProjection = tx(payload)) {
  return stateShare({
    state,
    meta: payload.meta,
    viewMode,
    retroYear: 2016,
    methodLabel: 'PR',
    houseSize: 435,
    currentUrl: `${ORIGIN}/?state=TX`,
    ...extra,
  });
}

describe('stateShare', () => {
  it('names the election for results', () => {
    const payload = resultsToProjectionPayload(load('results_2026'), projection);
    const s = share(payload, 'current');
    expect(s.text).toContain(`In 2026, Texas elected ${split(tx(payload).actual)}.`);
    expect(s.text).toContain(split(tx(payload).projected));
    expect(s.url).toBe(`${ORIGIN}/state/tx`);
  });

  it('gives no as-elected split while races are uncalled', () => {
    const state = structuredClone(tx(resultsToProjectionPayload(load('results_2026'), projection)));
    state.result!.as_elected.uncalled_seats = 2;
    const s = share(projection, 'current', {}, state);
    expect(s.text).toContain('votes counted so far');
    expect(s.text).not.toContain('elected');
  });

  it('names a past year and links to it', () => {
    const payload = cycleToProjectionPayload(load('retrospectives').cycles['2016'], 2016);
    const s = share(payload, 'retrospective');
    expect(s.text).toContain(`In 2016, Texas elected ${split(tx(payload).actual)}.`);
    expect(s.url).toBe(`${ORIGIN}/retrospective?year=2016&state=TX`);
  });

  it('describes the Sandbox scenario on screen and links to it', () => {
    const payload = recomputeWithSwing(projection, -10 - projection.meta.baseline_2024_margin);
    const sandboxState = buildSandboxPayload(payload, [], 0, 'MMD-3').states.find((x) => x.code === 'TX')!;
    const currentUrl = `${ORIGIN}/sandbox?ballot=-10.0&method=mmd-3&state=TX`;
    const s = share(payload, 'sandbox', { sandboxState, methodLabel: 'MMD-3', currentUrl });
    const [d, r] = sandboxState.parties.map((p) => p.seats);
    expect(s.text).toContain('A hypothetical: with an R+10.0 national House vote, multi-member districts (MMD-3)');
    expect(s.text).toContain(`Texas D ${d} / R ${r}, compared with ${split(tx(payload).actual)} elected in 2024`);
    expect(s.url).toBe(currentUrl);
  });

  it('names an extra party even when it wins no seat in the state', () => {
    const party = { id: 'PROG', label: 'Progressive', color: '#15803d', draw_from: { D: 0.85, R: 0.15 } };
    const sandboxState = buildSandboxPayload(projection, [{ party, national_share: 0.06 }], 0).states.find(
      (x) => x.code === 'WY',
    )!;
    const state = projection.states.find((x) => x.code === 'WY')!;
    expect(share(projection, 'sandbox', { sandboxState }, state).text).toContain(
      'national House vote and votes for Progressive, proportional representation would give Wyoming D 0 / R 1',
    );
  });

  it('calls the frozen projection final', () => {
    expect(share(projection, 'current').text).toMatch(/^The final projection for 2026: /);
  });
});
