import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import ec from '../../public/data/electoral_college.json';
import projection from '../../public/data/projection.json';
import { StateTable } from '../components/StateTable';
import type { ElectoralCollegePayload, StateProjection } from '../lib/types';
import { computeCycle, splitLabel } from './ElectoralCollege';
import { rankGains } from './Rankings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const states = projection.states as unknown as StateProjection[];
const cycles = (ec as unknown as ElectoralCollegePayload).cycles;

describe('rankGains', () => {
  it('keeps every state tied with the tenth and gives ties one rank', () => {
    const rows = rankGains(states, 'D');
    const last = rows[rows.length - 1].gain;
    const all = states.filter((s) => s.projected.d_seats - s.actual.d_seats >= last);
    expect(rows.length).toBeGreaterThanOrEqual(10);
    expect(rows).toHaveLength(all.length);
    for (const r of rows) expect(r.rank).toBe(rows.filter((o) => o.gain > r.gain).length + 1);
  });
});

describe('StateTable', () => {
  it('lists equal values A to Z when sorted high to low', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<MemoryRouter><StateTable states={states} /></MemoryRouter>));
    const seats = [...container.querySelectorAll('button')].find((b) => b.textContent!.startsWith('Seats'))!;
    act(() => seats.click());
    const names = [...container.querySelectorAll('tbody a')].map((a) => a.textContent!);
    const single = names.slice(-states.filter((s) => s.seats === 1).length);
    expect(single).toEqual([...single].sort());
    act(() => root.unmount());
  });

  it('names every column without its button, which browsers leave out of repeated headers in print', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<MemoryRouter><StateTable states={states} /></MemoryRouter>));
    container.querySelectorAll('thead button').forEach((b) => b.remove());
    for (const th of container.querySelectorAll('thead th')) expect(th.textContent!.trim()).not.toBe('');
    act(() => root.unmount());
  });
});

describe('Electoral College', () => {
  it('adds up to the actual result every year once district splits are counted', () => {
    for (const cycle of Object.values(cycles)) {
      const totals: Record<string, number> = { D: 0, R: 0, O: 0 };
      for (const s of computeCycle(cycle, 'sainte-lague').states) {
        for (const [p, n] of Object.entries(s.actual_split ?? { [s.actual_winner_party]: s.ev })) totals[p] += n;
      }
      expect(totals).toEqual(cycle.actual.by_party);
    }
  });

  it('labels a split only when one happened', () => {
    expect(splitLabel({ R: 4, D: 1 })).toBe('D\u00a01\u00a0/\u00a0R\u00a04');
    expect(splitLabel(null)).toBeNull();
  });

  it('judges a majority by the chosen method', () => {
    expect(computeCycle(cycles['1996'], 'sainte-lague').noMajority).toBe(true);
    expect(computeCycle(cycles['1996'], 'dhondt').noMajority).toBe(false);
  });
});
