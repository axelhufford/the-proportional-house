import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchJson } from './fetchJson';

/** Rejects when the request's signal aborts, like a real stalled transfer. */
const stall = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });

describe('fetchJson', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('returns parsed JSON and clears its timer', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"a":1}'));
    await expect(fetchJson('/x.json')).resolves.toEqual({ a: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('matches the page’s preloads, except in a sandboxed embed, where that would hide the data', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    await fetchJson('/own.json');
    expect(fetch.mock.calls[0][1]).toMatchObject({ mode: 'no-cors', credentials: 'include' });
    vi.stubGlobal('origin', 'null');
    await fetchJson('/sandboxed.json');
    expect(fetch.mock.calls[1][1].mode).toBeUndefined();
  });

  it('rejects on an HTTP error', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404, statusText: 'Not Found' }));
    await expect(fetchJson('/x.json')).rejects.toThrow('Failed to load /x.json: 404 Not Found');
  });

  it('passes network errors through unchanged', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(fetchJson('/x.json')).rejects.toThrow('Failed to fetch');
  });

  it('times out when no response arrives', async () => {
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => stall(init.signal!));
    const check = expect(fetchJson('/x.json', 5000)).rejects.toThrow(
      'Timed out loading /x.json after 5 seconds',
    );
    await vi.advanceTimersByTimeAsync(5000);
    await check;
  });

  it('times out when the body stalls after the headers', async () => {
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => ({
      ok: true,
      json: () => stall(init.signal!),
    }));
    const check = expect(fetchJson('/x.json', 5000)).rejects.toThrow('Timed out loading /x.json');
    await vi.advanceTimersByTimeAsync(5000);
    await check;
  });
});

describe('fetchJson, same file asked for twice', () => {
  it('shares a request in flight, and asks again afterwards', async () => {
    const fetchMock = vi.fn(async () => new Response('{"a":1}'));
    vi.stubGlobal('fetch', fetchMock);
    const [one, two] = await Promise.all([fetchJson('/data/x.json'), fetchJson('/data/x.json')]);
    expect(one).toEqual({ a: 1 });
    expect(two).toBe(one);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await fetchJson('/data/x.json');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
