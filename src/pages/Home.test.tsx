import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FETCH_TIMEOUT_MS } from '../lib/fetchJson';
import { Home } from './Home';

// The shipped data files, with chosen ones stalled the way a filtering proxy
// does: the request is accepted and never answered.
function stubFetch(stalled: string[]) {
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (stalled.some((s) => url.includes(s))) {
      return new Promise((_, reject) => {
        init.signal!.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
      });
    }
    try {
      return Promise.resolve(new Response(readFileSync(`public${url}`, 'utf8')));
    } catch {
      return Promise.resolve(new Response('', { status: 404 }));
    }
  });
}

let root: Root;
let el: HTMLElement;

async function open(path: string) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Home />
      </MemoryRouter>,
    );
  });
  await settle(50);
}
const settle = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const loading = () => el.textContent!.includes('Loading the projection');

describe('Home on a network that stalls files', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    window.scrollTo = () => {};
    el = document.body.appendChild(document.createElement('div'));
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    el.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('renders while every optional file is stalled', async () => {
    stubFetch(['retrospectives', 'history', 'house_composition', 'results_', 'polling_trend']);
    await open('/');
    expect(loading()).toBe(false);
    expect(el.querySelector('path[data-fips]')).not.toBeNull();
  });

  it('shows a clear error when an essential file never arrives', async () => {
    stubFetch(['states-10m']);
    await open('/');
    expect(loading()).toBe(true);
    await settle(FETCH_TIMEOUT_MS);
    expect(el.textContent).toContain('Timed out loading /data/states-10m.json');
  });

  it('never labels the 2024 fallback as another cycle', async () => {
    stubFetch(['retrospectives']);
    await open('/retrospective?year=2016');
    expect(loading()).toBe(true);
    await settle(FETCH_TIMEOUT_MS);
    expect(loading()).toBe(false);
    expect(el.textContent).toContain('2024 Retrospective.');
    expect(el.textContent).not.toContain('2016 Retrospective.');
  });

  it('keeps a ?year= deep link when the data loads', async () => {
    stubFetch([]);
    await open('/retrospective?year=2016');
    expect(el.textContent).toContain('2016 Retrospective.');
  });
});
