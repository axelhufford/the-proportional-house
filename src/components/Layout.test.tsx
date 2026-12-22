import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import projection from '../../public/data/projection.json';
import type { ElectionPhase, ProjectionMeta } from '../lib/types';
import { Layout } from './Layout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const meta = projection.meta as unknown as ProjectionMeta;
const inPhase = (phase: ElectionPhase): ProjectionMeta => ({ ...meta, election: { ...meta.election!, phase } });

describe('Layout', () => {
  const container = document.createElement('div');
  let root: Root;
  const render = async (m?: ProjectionMeta) =>
    act(async () =>
      root.render(
        <MemoryRouter initialEntries={['/about']}>
          <Routes>
            <Route element={<Layout meta={m} />}>
              <Route path="/about" element={<p>page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>,
      ),
    );
  const footer = () => container.querySelector('footer')!.textContent;

  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(projection)));
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it('gives the skip link a focusable target', async () => {
    await render();
    const target = container.querySelector(container.querySelector('a')!.getAttribute('href')!);
    expect(target?.tagName).toBe('MAIN');
    expect(target?.getAttribute('tabindex')).toBe('-1');
  });

  it('credits the projection and the results separately, before and after certification', async () => {
    await render(inPhase('counting'));
    expect(footer()).toContain('Final projection published Nov 2, 2026, 9:30 PM ET, from 2024 results (U.S. House Clerk) and 46 polls over 30 days');
    expect(footer()).toContain('2026 results: the Associated Press count as published by NBC News until a state certifies');
    await render(inPhase('results'));
    expect(footer()).toContain('2026 results: each state’s official results.');
  });

  it('says so when the state search finds nothing', async () => {
    await render();
    const input = container.querySelector<HTMLInputElement>('#state-search-input')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setValue.call(input, 'Atlantis');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => void input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(container.querySelector('header [role="status"]')!.textContent).toContain('No state matches “Atlantis”.');
  });
});
