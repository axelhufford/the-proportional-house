import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ResultsPayload } from '../lib/types';
import { Rankings } from './Rankings';

const file: ResultsPayload = JSON.parse(readFileSync('public/data/results_2026.json', 'utf8'));
let root: Root;
let el: HTMLElement;
const text = () => el.textContent!;
const asked: string[] = [];

async function open(results: ResultsPayload | null) {
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    if (url.includes('results_')) return results ? new Response(JSON.stringify(results)) : new Response('', { status: 503 });
    return new Response(readFileSync(`public${url}`));
  });
  await act(async () => root.render(<MemoryRouter><Rankings /></MemoryRouter>));
  await vi.waitFor(() => act(async () => { await new Promise((r) => setTimeout(r, 10)); if (/Loading/.test(text())) throw new Error('loading'); }));
}
const withStatus = (provisional: string[]): ResultsPayload => ({
  ...file,
  states: file.states.map((s) => ({ ...s, status: provisional.includes(s.code) ? 'provisional' : 'certified' })),
});

beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

it('shows the election results, not the projection or the 2024 House', async () => {
  await open(file);
  expect(asked.some((u) => u.includes('projection'))).toBe(false);
  expect(text()).not.toMatch(/2024|project/i);
  for (const id of ['most-distorted-today', 'biggest-d-gains', 'biggest-r-gains', 'most-one-sided', 'all-states']) {
    expect(el.querySelector(`#${id}`), id).not.toBeNull();
  }
  const california = [...el.querySelectorAll('#all-states tbody tr')].find((r) => r.textContent!.startsWith('California'))!;
  expect(california.textContent).toContain('D 48 / R 4');
  expect(california.textContent).toContain('D 36 / R 16');
  expect(california.textContent).toContain('+12 R');
  expect(california.textContent).toContain('22 pts toward D');
  expect(el.querySelector('#most-distorted-today li')!.textContent).toMatch(/\d+\.\d-point gap/);
});

it('names the states still to certify, and drops the note once all have', async () => {
  await open(withStatus(['IN', 'NH']));
  expect(text()).toContain('The vote in Indiana and New Hampshire is provisional until those states certify');
  expect(el.querySelector('#most-distorted-today')!.textContent).toMatch(/New Hampshire.*?\(provisional\)/);
  await act(async () => root.render(null));
  await open(withStatus([]));
  expect(text()).not.toMatch(/provisional/i);
});

it('says so when the results can’t load', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await open(null);
  expect(text()).toContain('load');
  expect(el.querySelector('ol')).toBeNull();
  log.mockRestore();
});
