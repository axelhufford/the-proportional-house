import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Link, MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FETCH_TIMEOUT_MS, forgetRequests } from '../lib/fetchJson';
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
let go: (delta: number) => void;
/** Address after every navigation, as the reader would see it. */
let address: string;

function Probe() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  go = (delta) => navigate(delta);
  address = pathname + search;
  return <Link to="/" id="logo">Map</Link>;
}

async function open(path: string) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Probe />
        <Home />
      </MemoryRouter>,
    );
  });
  await settle(50);
}
const back = async () => {
  await act(async () => go(-1));
  await settle(50);
};
const click = (target: Element | null | undefined) =>
  act(async () => {
    target!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
const button = (label: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(label));
const clickState = (fips: string) =>
  click([...el.querySelectorAll(`path[data-fips="${fips}"]`)].at(-1));
const panel = () => document.querySelector('[data-state-detail-portal]');
async function slide(value: number) {
  const input = el.querySelector<HTMLInputElement>('input[type="range"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
// Reading a Response takes real event-loop turns, which fake timers don't provide.
const realTurn = globalThis.setImmediate;
const settle = (ms: number) =>
  act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => realTurn(r));
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 10; i++) await new Promise((r) => realTurn(r));
  });
const loading = () => el.textContent!.includes('Loading the projection');

function setup() {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    window.scrollTo = () => {};
    el = document.body.appendChild(document.createElement('div'));
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    el.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    forgetRequests();
  });
}

describe('Home on a network that stalls files', () => {
  setup();

  it('renders while every optional file is stalled', async () => {
    stubFetch(['retrospectives', 'history', 'house_composition', 'polling_trend']);
    await open('/');
    expect(loading()).toBe(false);
    expect(el.querySelector('path[data-fips]')).not.toBeNull();
  });

  it('never shows the old projection as current while the results are on their way', async () => {
    stubFetch(['results_']);
    await open('/');
    expect(loading()).toBe(true);
    await settle(10_000);
    expect(loading()).toBe(false);
    expect(el.textContent).toContain('The 2026 results are still loading.');
    await settle(FETCH_TIMEOUT_MS);
    expect(el.textContent).toContain('The 2026 results didn’t load.');
  });

  it('says when the results failed, and loads them on retry', async () => {
    let up = false;
    stubFetch([]);
    const files = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
      url.includes('results_') && !up
        ? Promise.resolve(new Response('<html>', { status: 200 }))
        : files(url, init),
    );
    await open('/');
    expect(el.textContent).toContain('The 2026 results didn’t load.');
    expect(el.textContent).not.toContain('as they come in');
    up = true;
    await click(button('Try again'));
    await settle(50);
    expect(el.textContent).not.toContain('didn’t load');
    expect(el.textContent).toContain('2026 election results');
  });

  it('shows a clear error when an essential file never arrives', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubFetch(['states-10m']);
    await open('/');
    expect(loading()).toBe(true);
    await settle(FETCH_TIMEOUT_MS);
    expect(el.textContent).toContain('Couldn’t load this page’s data');
    // The file path is for the console, not the reader.
    expect(el.textContent).not.toContain('/data/');
    expect(String(log.mock.calls[0][0])).toContain('Timed out loading /data/states-10m.json');
    log.mockRestore();
  });

  it('never labels the 2024 fallback as another cycle', async () => {
    stubFetch(['retrospectives']);
    await open('/retrospective?year=2016');
    expect(loading()).toBe(true);
    await settle(FETCH_TIMEOUT_MS);
    expect(loading()).toBe(false);
    expect(el.textContent).toContain('2024 Retrospective.');
    expect(el.textContent).not.toContain('2016 Retrospective.');
    // The reader asked for 2016, so say why this is 2024.
    expect(el.textContent).toContain('the other elections didn’t load');
  });

  it('keeps a ?year= deep link when the data loads', async () => {
    stubFetch([]);
    await open('/retrospective?year=2016');
    expect(el.textContent).toContain('2016 Retrospective.');
  });
});

describe('Home and the address bar', () => {
  setup();
  beforeEach(() => stubFetch([]));

  it.each(['/', '/?color=distortion', '/retrospective?year=2016', '/sandbox?ballot=3.0'])(
    'Back closes a state panel opened on %s',
    async (path) => {
      await open(path);
      await clickState('48');
      expect(panel()).not.toBeNull();
      expect(address).toContain('state=TX');
      await back();
      expect(panel()).toBeNull();
      expect(address).toBe(path);
      await settle(2_000);
      expect(address).toBe(path);
    },
  );

  it('Back restores the scenario the address describes', async () => {
    await open('/sandbox?ballot=3.0&house=573');
    // Canonical address first, then a panel, then a change while it is open.
    expect(address).toBe('/sandbox?ballot=3.0&house=wyoming');
    await clickState('48');
    await slide(-4);
    await settle(500);
    expect(address).toBe('/sandbox?ballot=-4.0&house=wyoming&state=TX');
    await back();
    expect(address).toBe('/sandbox?ballot=3.0&house=wyoming');
    expect(el.textContent).toContain('If the national vote were D+3.0');
  });

  it('Back restores the color setting, and the logo starts over', async () => {
    await open('/?color=distortion');
    const pressed = () => button('Distortion')!.getAttribute('aria-pressed');
    expect(pressed()).toBe('true');
    await click(el.querySelector('#logo'));
    await settle(50);
    expect(pressed()).toBe('false');
    expect(address).toBe('/');
    await back();
    expect(pressed()).toBe('true');
    expect(address).toBe('/?color=distortion');
  });

  it('keeps the Sandbox scenario when Back closes a panel on the home page', async () => {
    await open('/sandbox?method=mmd-4');
    await click(button('2026 Results'));
    await settle(50);
    await clickState('48');
    await back();
    expect(address).toBe('/');
    await click(button('Sandbox'));
    await settle(50);
    expect(address).toBe('/sandbox?method=mmd-4');
  });

  it('writes the last slider value before a click reads the address', async () => {
    await open('/sandbox');
    await slide(5);
    await slide(6);
    await slide(7);
    expect(address).toBe('/sandbox?ballot=5.0');
    await click(button('Copy link'));
    expect(address).toBe('/sandbox?ballot=7.0');
  });

  it('gives one House per label: 8.9 on the slider or in a link is the live average', async () => {
    await open('/sandbox?ballot=8.9');
    expect(address).toBe('/sandbox');
    expect(el.textContent).toContain('25 seats toward Democrats');
    await slide(9.4);
    await slide(8.9);
    await settle(500);
    expect(address).toBe('/sandbox');
    expect(el.textContent).toContain('25 seats toward Democrats');
  });

  it('shows the same House for a hand-written link and the address it becomes', async () => {
    const summary = () => el.querySelector('section[aria-label="National summary"]')!.textContent;
    await open('/sandbox?minor1=prog:4.46:33.4&threshold=4.54');
    expect(address).toBe('/sandbox?minor1=prog%3A4.5%3A33%3A67&threshold=4.5');
    expect(summary()).toContain('PROG');
    const first = summary();
    await act(async () => root.unmount());
    root = createRoot(el);
    await open(address);
    expect(summary()).toBe(first);
  });

  it('adds a preset party that isn’t there yet', async () => {
    await open('/sandbox?minor1=af:8.0:15:85');
    await click(button('+ Add fourth party'));
    await settle(500);
    expect(address).toContain('minor2=prog');
    const taken = [...el.querySelectorAll<HTMLOptionElement>('#minor-preset-1 option:disabled')];
    expect(taken.map((o) => o.value)).toEqual(['PROG']);
  });

  it('survives a bare % in a party name', async () => {
    await open('/sandbox?minor1=custom:12:50:50:6E6E6E:50%25+off');
    expect(el.textContent).toContain('50% off');
  });
});

describe('Home wording', () => {
  setup();
  beforeEach(() => stubFetch([]));

  it('forgets the Sandbox method in the other views: Retrospective downloads stay on', async () => {
    await open('/sandbox?method=mmd-5');
    expect(el.textContent).toContain('work only for two parties');
    await click([...el.querySelectorAll('[role="tab"], button, a')].find((n) => /Retrospective/.test(n.textContent!)));
    await settle(50);
    expect(address).toContain('/retrospective');
    expect(el.textContent).not.toContain('work only for two parties');
  });
  const table = () => el.querySelector('.sr-only table')!.textContent!;

  it('counts new parties’ seats instead of a two-party shift', async () => {
    await open('/sandbox?minor1=prog:8.0:85:15&minor2=af:9.0:15:85&method=mmp-50&house=wyoming');
    expect(el.textContent).toContain('seats won by new parties');
    expect(el.textContent).toContain('A party needs at least 5% of a state’s vote');
    expect(el.textContent).not.toMatch(/seats toward (Democrats|Republicans)/);
    // The hidden table is the scenario on the map, not the 435-seat projection.
    expect(table()).toMatch(/California69/);
    expect(table()).toContain('Progressive Left');
  });

  it('says so when the new parties win nothing, whatever the threshold', async () => {
    await open('/sandbox?minor1=custom:0.5:50:50:6E6E6E:Greens&threshold=0');
    expect(el.textContent).toContain('(Greens) would win no seats');
    expect(el.textContent).not.toContain('clears your threshold');
  });

  it('reads naturally at a tie', async () => {
    await open('/sandbox?ballot=0');
    expect(el.textContent).toContain('If the national vote were tied');
  });

  it('shows Vermont’s 2024 vote as cast, in the panel and with the 2026 result', async () => {
    for (const path of ['/retrospective?state=VT', '/?state=VT']) {
      await act(async () => root.unmount());
      root = createRoot(el);
      await open(path);
      await vi.waitFor(async () => {
        await settle(50);
        expect(panel()).not.toBeNull();
      });
      expect(panel()!.textContent).toContain('D 67.6%');
      expect(panel()!.textContent).not.toMatch(/D 66\.0%|VT-AL|adjusted/);
    }
  });

  it('labels a past year with that year, and never as projected', async () => {
    await open('/retrospective?year=2016');
    expect(table()).toContain('As elected (2016)');
    expect(table()).toContain('Under PR (2016 vote)');
    expect(el.querySelector('h1')!.closest('section')!.textContent).not.toMatch(/project/i);
  });

  it.each([
    ['/retrospective', true],
    ['/retrospective?year=2016', false],
  ])('%s: says that three 2024 districts use the presidential vote: %s', async (url, shown) => {
    await open(url);
    expect(el.textContent!.includes('except in three districts where the 2024 presidential vote stands in')).toBe(shown);
  });
});
