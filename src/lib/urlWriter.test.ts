import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { URL_SETTLE_MS, UrlWriter } from './urlWriter';

describe('UrlWriter', () => {
  let calls: string[];
  let fail: Error | null;
  let w: UrlWriter;
  beforeEach(() => {
    vi.useFakeTimers();
    calls = [];
    fail = null;
    w = new UrlWriter('/sandbox', (url, { replace }) => {
      if (fail) throw fail;
      calls.push(`${replace ? 'replace' : 'push'} ${url}`);
    });
  });
  afterEach(() => vi.useRealTimers());

  it('writes the first and last step of a drag, not every step', () => {
    for (let i = 1; i <= 120; i++) {
      w.write(`/sandbox?ballot=${i}`, false);
      vi.advanceTimersByTime(16);
    }
    expect(calls).toEqual(['replace /sandbox?ballot=1']);
    vi.advanceTimersByTime(URL_SETTLE_MS);
    expect(calls).toEqual(['replace /sandbox?ballot=1', 'replace /sandbox?ballot=120']);
  });

  it('flushes a waiting update on demand, and before a push', () => {
    w.write('/sandbox?ballot=1', false);
    w.write('/sandbox?ballot=2', false);
    w.flush();
    w.write('/sandbox?ballot=3', false);
    w.write('/sandbox?ballot=3&state=TX', true);
    vi.runAllTimers();
    expect(calls).toEqual([
      'replace /sandbox?ballot=1',
      'replace /sandbox?ballot=2',
      'replace /sandbox?ballot=3',
      'push /sandbox?ballot=3&state=TX',
    ]);
  });

  it('survives the browser refusing an update, and tries again', () => {
    fail = new DOMException('Attempt to use history.replaceState() more than 100 times', 'SecurityError');
    expect(() => w.write('/sandbox?ballot=1', false)).not.toThrow();
    fail = null;
    vi.runAllTimers();
    expect(calls).toEqual(['replace /sandbox?ballot=1']);
  });

  it('tells its own addresses from everyone else’s', () => {
    w.write('/sandbox?ballot=1', false);
    w.write('/sandbox?ballot=2&state=TX', true);
    expect(w.observe('/sandbox?ballot=1', false)).toBe(true);
    expect(w.observe('/sandbox?ballot=2&state=TX', false)).toBe(true);
    // Back to an address it once wrote is still someone else's move.
    expect(w.observe('/sandbox?ballot=1', true)).toBe(false);
    expect(w.observe('/', false)).toBe(false);
  });

  it('forgets its own addresses once the router reaches the newest, even if it skipped some', () => {
    w.write('/sandbox?state=TX', true);
    w.write('/sandbox', true);
    w.write('/sandbox?state=TX', true);
    expect(w.observe('/sandbox?state=TX', false)).toBe(true);
    // A link to an address written earlier is someone else's move.
    expect(w.observe('/sandbox', false)).toBe(false);
  });

  it('drops a waiting update when the page moves elsewhere', () => {
    w.write('/sandbox?ballot=1', false);
    w.write('/sandbox?ballot=2', false);
    w.observe('/', true);
    vi.runAllTimers();
    expect(calls).toEqual(['replace /sandbox?ballot=1']);
  });
});
