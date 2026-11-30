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
