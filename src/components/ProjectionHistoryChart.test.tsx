import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { HistoryPoint } from '../lib/types';
import { ProjectionHistoryChart } from './ProjectionHistoryChart';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('gives the lowest and highest of the chosen method, not of the reference line', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const history = JSON.parse(readFileSync('public/data/history.json', 'utf8')) as { points: HistoryPoint[] };
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<MemoryRouter><ProjectionHistoryChart points={history.points} /></MemoryRouter>));
  const mmd3 = [...host.querySelectorAll('button')].find((b) => b.textContent === 'MMD-3')!;
  act(() => mmd3.click());
  expect(host.querySelector('.sr-only')!.textContent).toContain('Lowest point shown 212, highest 233.');
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
