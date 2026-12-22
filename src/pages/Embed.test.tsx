import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StateDetailContent } from '../components/StateDetailContent';
import { cycleToProjectionPayload } from '../lib/retrospective';
import { resultsToProjectionPayload } from '../lib/results';
import { buildSandboxPayload } from '../lib/sandboxSwing';
import { recomputeWithSwing } from '../lib/swing';
import type { ProjectionPayload, ResultsPayload, RetrospectivesPayload } from '../lib/types';
import { EmbedNational } from './EmbedNational';
import { EmbedState } from './EmbedState';

const file = (path: string) => readFileSync(`public${path}`, 'utf8');
const projection: ProjectionPayload = JSON.parse(file('/data/projection.json'));
const results: ResultsPayload = JSON.parse(file('/data/results_2026.json'));
const retros: RetrospectivesPayload = JSON.parse(file('/data/retrospectives.json'));
/** "D 1 / R 2" as the page prints it. */
const split = (s: { d_seats: number; r_seats: number }) => `D ${s.d_seats} / R ${s.r_seats}`;

let root: Root;
let el: HTMLElement;
const text = () => el.textContent!;

async function render(node: React.ReactNode, path = '/') {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
  });
  // Let the page's own data requests settle.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}
const openEmbed = (path: string) =>
  render(
    <Routes>
      <Route path="/embed/national" element={<EmbedNational />} />
      <Route path="/embed/state/:code" element={<EmbedState />} />
    </Routes>,
    path,
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', async (url: string) => new Response(file(url)));
  el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

describe('/embed/national', () => {
  it('labels the final projection and points to the results', async () => {
    await openEmbed('/embed/national');
    expect(text()).toContain(split(projection.national.projected));
    expect(text()).toContain('The final projection, published Nov 2, 2026.');
    expect(text()).toContain('Sources: U.S. House Clerk, Silver Bulletin polls');
  });

  it('credits the results to their own sources', async () => {
    await openEmbed('/embed/national?view=results');
    expect(text()).toContain(split(results.national.under_pr));
    expect(text()).toContain('official state results');
    expect(text()).not.toMatch(/Silver Bulletin|[Pp]rojected|final projection/);
  });

  it('shows the retrospective year it is asked for', async () => {
    await openEmbed('/embed/national?view=retrospective&year=2016');
    expect(text()).toContain('2016 Retrospective');
    expect(text()).toContain(split(retros.cycles['2016'].national.projected_pr));
    expect(text()).toContain('As elected (2016)');
    expect(text()).toContain('MIT Election Data and Science Lab');
  });

  it('keeps showing 2024 without a year, or with one it does not have', async () => {
    await openEmbed('/embed/national?view=retrospective&year=1999');
    expect(text()).toContain('2024 Retrospective');
    expect(text()).toContain(split(retros.cycles['2024'].national.projected_pr));
  });

  it('credits polls only when a Sandbox scenario uses them', async () => {
    await openEmbed('/embed/national?view=sandbox');
    expect(text()).toContain('Silver Bulletin');
    await act(async () => root.render(null));
    await openEmbed('/embed/national?view=sandbox&ballot=-3.4');
    expect(text()).toContain('Hypothetical · R+3.4');
    expect(text()).toContain('Source: U.S. House Clerk');
    expect(text()).not.toContain('Silver Bulletin');
  });

  it('shows the same House as the Sandbox for the average’s printed margin', async () => {
    await openEmbed('/embed/national?view=sandbox');
    const average = text();
    expect(average).toContain(split(projection.national.projected));
    await act(async () => root.render(null));
    await openEmbed('/embed/national?view=sandbox&ballot=8.9');
    expect(text()).toBe(average);
    await act(async () => root.render(null));
    await openEmbed('/embed/national?view=sandbox&ballot=8.8');
    expect(text()).toContain('Hypothetical · D+8.8');
    expect(text()).toContain('D 238 / R 197');
  });

  it('has no tab stops besides links, which open in a new tab', async () => {
    await openEmbed('/embed/national');
    expect(el.querySelectorAll('[tabindex="0"], button')).toHaveLength(0);
    expect([...el.querySelectorAll('a')].every((a) => a.target === '_blank')).toBe(true);
    expect(el.querySelectorAll('tbody tr')).toHaveLength(50);
  });
});

describe('/embed/state/:code', () => {
  const tx = (states: ProjectionPayload['states']) => states.find((s) => s.code === 'TX')!;

  it('shows the final projection, labeled, by default', async () => {
    await openEmbed('/embed/state/tx');
    expect(text()).toContain('The final projection, published Nov 2, 2026.');
    expect(text()).toContain('As elected (2024)');
    expect(text()).toContain('Projected under PR');
  });

  it('shows the election result with ?view=results', async () => {
    await openEmbed('/embed/state/tx?view=results');
    expect(text()).toContain('As elected (2026)');
    expect(text()).not.toMatch(/[Pp]rojected|final projection|Silver Bulletin/);
    expect(tx(resultsToProjectionPayload(results, projection).states).result).toBeDefined();
  });

  it('says in plain words that the numbers could not load', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    for (const path of ['/embed/national', '/embed/state/tx']) {
      await openEmbed(path);
      expect(text()).toBe('Couldn’t load the numbers. Try refreshing the page.');
      await act(async () => root.render(null));
    }
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it('never loads the site inside the frame', async () => {
    for (const path of ['/embed/state/wa', '/embed/state/tx?view=results']) {
      await openEmbed(path);
      const links = [...el.querySelectorAll('a')];
      expect(links.length).toBeGreaterThan(0);
      for (const a of links) expect(a.target, a.href).toBe('_blank');
      await act(async () => root.render(null));
    }
  });
});

describe('state panel', () => {
  const panel = (payload: ProjectionPayload, code: string, props: object = {}) =>
    render(
      <StateDetailContent
        state={payload.states.find((s) => s.code === code)!}
        meta={payload.meta}
        allStates={payload.states}
        onClose={() => {}}
        {...props}
      />,
    );
  const button = (label: string) => el.querySelector(`button[aria-label="${label}"]`);

  it('offers image and embed for the results, and copies the results embed', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await panel(resultsToProjectionPayload(results, projection), 'TX');
    expect(button('Save as image')).not.toBeNull();
    await act(async () => (button('Copy embed code') as HTMLButtonElement).click());
    expect(writeText.mock.calls[0][0]).toContain('/embed/state/tx?view=results"');
    expect(el.querySelector('[role="status"]')!.textContent).toBe('Embed code copied');
  });

  it('offers neither for a past year, and keeps its links in that year', async () => {
    await panel(cycleToProjectionPayload(retros.cycles['2016'], 2016), 'TX', { viewMode: 'retrospective', retroYear: 2016 });
    expect(button('Save as image')).toBeNull();
    expect(button('Copy embed code')).toBeNull();
    expect(text()).not.toMatch(/[Pp]rojected/);
    for (const a of el.querySelectorAll('a')) {
      expect(a.getAttribute('href')).toMatch(/^\/retrospective\?year=2016&state=[A-Z]{2}$/);
    }
  });

  it('lists every party’s votes in the Sandbox, even one that wins no seat', async () => {
    const payload = recomputeWithSwing(projection, 0);
    const party = { id: 'PROG', label: 'Progressive', color: '#15803d', draw_from: { D: 0.85, R: 0.15 } };
    const sandbox = (threshold: number) => ({
      viewMode: 'sandbox',
      threshold,
      sandboxState: buildSandboxPayload(payload, [{ party, national_share: 0.06 }], threshold).states.find(
        (s) => s.code === 'WY',
      ),
    });
    await panel(payload, 'WY', sandbox(0));
    expect(text()).toContain('PROG 6.0%');
    expect(text()).not.toContain('States with a similar shift');
    await panel(payload, 'WY', sandbox(0.1));
    expect(text()).toContain('PROG below threshold');
  });

  it('names the scaled 2024 result when the House is bigger', async () => {
    const payload = recomputeWithSwing(projection, 0);
    const sandboxState = buildSandboxPayload(payload, [], 0, 'PR', 573).states.find((s) => s.code === 'CA')!;
    await panel(payload, 'CA', { viewMode: 'sandbox', sandboxState, houseSize: 573 });
    expect(text()).toContain(`relative to the 2024 result scaled to ${sandboxState.total_seats} seats.`);
  });

  it('says where the 2024 shares next to a result are presidential votes', async () => {
    const payload = resultsToProjectionPayload(results, projection);
    await panel(payload, 'WA');
    expect(text()).toContain('The 2024 shares use the presidential vote in WA-4 and WA-9.');
    expect(text()).not.toContain('adjusted');
    await panel(payload, 'TX');
    expect(text()).not.toContain('presidential vote');
  });
});
