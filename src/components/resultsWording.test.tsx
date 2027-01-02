import { readFileSync } from 'node:fs';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { ResultsPayload } from '../lib/types';
import { ProjectionScorecard } from './ProjectionScorecard';
import { ResultsHero } from './ResultsHero';
import { ResultsSummary } from './ResultsSummary';
import { RetrospectiveTrend } from './RetrospectiveTrend';

const shipped = JSON.parse(readFileSync('public/data/results_2026.json', 'utf8')) as ResultsPayload;

/** The shipped results as they would read at another stage of the count. */
function at(stage: 'counting' | 'provisional' | 'certified'): ResultsPayload {
  const r = structuredClone(shipped);
  r.meta.all_certified = stage === 'certified';
  r.meta.all_called = stage !== 'counting';
  r.vs_final_projection!.provisional = stage !== 'certified';
  r.meta.status_counts =
    stage === 'certified'
      ? { pending: 0, provisional: 0, certified: 50 }
      : { pending: 0, provisional: 2, certified: 48 };
  if (stage !== 'certified') {
    r.states.forEach((s, i) => (s.status = i < 2 ? 'provisional' : 'certified'));
  }
  if (stage === 'certified') r.states.forEach((s) => (s.status = 'certified'));
  if (stage === 'counting') {
    r.national.as_elected = { d_seats: 231, r_seats: 144, other_seats: 0, uncalled_seats: 60 };
  }
  return r;
}

function text(node: ReactNode): string {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const el = document.createElement('div');
  const root = createRoot(el);
  act(() => root.render(<MemoryRouter>{node}</MemoryRouter>));
  const out = el.textContent! + [...el.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')).join(' ');
  act(() => root.unmount());
  vi.unstubAllGlobals();
  return out;
}
const page = (r: ResultsPayload) =>
  text(
    <>
      <ResultsHero results={r} />
      <ResultsSummary results={r} />
      <ProjectionScorecard results={r} />
    </>,
  );

describe('results wording at each stage', () => {
  it('while races are open, counts only what is called', () => {
    const t = page(at('counting'));
    expect(t).toContain('D 231 / R 144 · 60 not yet called');
    expect(t).toContain('so far');
  });

  it('once every race is called, says provisional and never "so far"', () => {
    const t = page(at('provisional'));
    expect(t).toMatch(/provisional/i);
    expect(t).not.toContain('so far');
    expect(t).not.toMatch(/frozen/i);
    expect(t).toContain('published Nov 2, 2026');
    // The party that gains comes first, as on every other page.
    const gain = shipped.national.under_pr.r_seats - shipped.national.as_elected.r_seats;
    expect(t).toContain(gain > 0 ? `+${gain} R / −${gain} D` : `+${-gain} D / −${-gain} R`);
  });

  it('defines PR at every stage, and says voters might have acted differently once it compares', () => {
    const caveat = 'parties, candidates and voters might have acted differently';
    for (const stage of ['counting', 'provisional', 'certified'] as const) {
      const t = page(at(stage));
      expect(t).toContain('What is proportional representation?');
      expect(t.includes(caveat)).toBe(stage !== 'counting');
    }
  });

  it('says what voters elected before the what-if, so the shift can’t read as an election gain', () => {
    const t = page(at('certified'));
    expect(t).toMatch(/In \d{4}, voters elected D\s\d+ \/ R\s\d+\. If each state had divided its seats in proportion to its House vote, the result would have been D\s\d+ \/ R\s\d+, a shift of \d+ seats? toward (Democrats|Republicans)\./);
    expect(t).toMatch(/Difference under proportional representation, \d{4} votes/);
  });

  it('names the last state left to certify, and only then', () => {
    expect(page(at('provisional'))).toContain('(48 of 50 have), so the seats');

    const r = at('provisional');
    r.states.forEach((s) => (s.status = s.code === 'IN' ? 'provisional' : 'certified'));
    r.meta.status_counts = { pending: 0, provisional: 1, certified: 49 };
    expect(page(r)).toContain(
      'Every race is called. Every state except Indiana has certified its results. ' +
        'Indiana’s votes are provisional, so the seats under proportional representation can still change.',
    );
  });

  it('names the Congress the election filled once every race is called', () => {
    const label = 'As elected (2026) · 120th Congress, 2027–2029';
    expect(page(at('provisional'))).toContain(label);
    expect(page(at('certified'))).toContain(label);
    expect(page(at('counting'))).not.toContain('Congress');
  });

  it('lists the scorecard’s states by name, not by postal code', () => {
    const names = shipped.states.map((s) => s.name).sort((x, y) => x.localeCompare(y));
    const t = text(<ProjectionScorecard results={at('certified')} />);
    const at50 = names.map((n) => t.indexOf(`${n}${(shipped.states.find((s) => s.name === n)!.final_projection!.d_share * 100).toFixed(1)}%`));
    expect(at50.every((i) => i > 0)).toBe(true);
    expect(at50).toEqual([...at50].sort((x, y) => x - y));
  });

  it('once every state certifies, drops "provisional" altogether', () => {
    const t = page(at('certified'));
    expect(t).not.toMatch(/provisional|so far/i);
    expect(t).toContain('all 50 states certified');
  });
});

it('counts one seat as a seat, and prints a true minus, in the past-years chart', () => {
  const point = (year: number, d_gain: number) =>
    ({ year, d_gain, seats: 435 }) as unknown as Parameters<typeof RetrospectiveTrend>[0]['series'][number];
  const t = text(
    <RetrospectiveTrend series={[point(2020, 1), point(2024, -2)]} selectedYear={2024} onSelect={() => {}} />,
  );
  expect(t).toContain('would have shifted 1 seat toward Democrats');
  expect(t).toContain('−2');
});
