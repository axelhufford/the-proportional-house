import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType, type Location } from 'react-router-dom';
import { HOME_VIEW_PATHS } from '../lib/homeViews';

/** How long to wait for a hash target or a tall enough page to appear. */
const WAIT_MS = 10_000;
/** How long to keep a hash target in place while fonts and late text load. */
const HOLD_MS = 3_000;
const TICK_MS = 50;
const STORAGE_KEY = 'ph-scroll-positions';
/** Input that means the reader has taken over the scroll position. */
const READER_INPUT = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/** Identifies the current history entry (React Router stores a key in its state). */
function entryId(): string {
  const key = (window.history.state as { key?: string } | null)?.key ?? 'default';
  return `${key}|${window.location.pathname}${window.location.hash}`;
}

function loadPositions(): Map<string, number> {
  try {
    return new Map(JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? '[]'));
  } catch {
    return new Map(); // storage blocked or unreadable
  }
}

/**
 * Run `step` now and every TICK_MS until it returns true, the reader scrolls,
 * clicks or types, or the returned function is called.
 */
function repeatUntilDone(step: (elapsedMs: number) => boolean, onEnd: () => void): () => void {
  const start = performance.now();
  let timer = 0;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    READER_INPUT.forEach((type) => window.removeEventListener(type, end));
    onEnd();
  };
  const run = () => {
    if (ended) return;
    if (step(performance.now() - start)) end();
    else timer = window.setTimeout(run, TICK_MS);
  };
  READER_INPUT.forEach((type) => window.addEventListener(type, end, { passive: true }));
  run();
  return end;
}

/** Scroll to an element once it exists, and again if the text above it moves it. */
function alignStep(id: string): (elapsedMs: number) => boolean {
  let foundAt: number | null = null;
  let top = 0;
  return (elapsed) => {
    const el = document.getElementById(id);
    if (!el) return elapsed > WAIT_MS;
    if (foundAt === null) foundAt = elapsed;
    else if (Math.abs(el.getBoundingClientRect().top - top) <= 1) return elapsed - foundAt > HOLD_MS;
    el.scrollIntoView({ behavior: 'auto', block: 'start' });
    top = el.getBoundingClientRect().top;
    return false;
  };
}

/** Return to a saved position once the page is tall enough to reach it. */
function restoreStep(y: number): (elapsedMs: number) => boolean {
  return (elapsed) => {
    window.scrollTo({ top: y, behavior: 'auto' });
    return Math.abs(window.scrollY - y) <= 1 || elapsed > WAIT_MS;
  };
}

/**
 * Global scroll behavior for the SPA. Drop once near the router so every
 * route change is handled.
 *
 *   1. A new page starts at the top. React Router keeps the old scroll
 *      position, so leaving a long /rankings would land the reader mid-page.
 *   2. A hash link goes to its section, honoring the target's `scroll-mt-*`.
 *      Sections that render only after their data loads are waited for.
 *   3. Back and Forward return to where the reader was. The browser's own
 *      restoration runs before a page that loads its data has any height, so
 *      this keeps the position of each history entry instead.
 *
 * Search-param changes (e.g. ?state=NH) and switches between the Home views
 * don't scroll: they are control interactions, not navigations.
 */
export function ScrollManager() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const visit = useRef<{ from: Location | null; to: Location | null }>({ from: null, to: null });
  const positions = useRef<Map<string, number> | null>(null);
  const stop = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    // Compared by identity, so StrictMode's second run sees the same `from`.
    if (visit.current.to !== location) visit.current = { from: visit.current.to, to: location };
    const { from } = visit.current;
    const { pathname, search, hash } = location;
    const saved = (positions.current ??= loadPositions());

    const samePath = from?.pathname === pathname;
    const samePlace = samePath && from?.hash === hash;
    const begin = (step: (elapsedMs: number) => boolean) => {
      stop.current?.();
      let ended = false;
      const end = repeatUntilDone(step, () => {
        ended = true;
        stop.current = null;
      });
      stop.current = ended ? null : end;
    };

    if (from === null) {
      // The router gives the first page of each full page load no key, so a later
      // visit to the same address would inherit this one's scroll position.
      const state = window.history.state as { key?: string } | null;
      if (!state?.key) {
        window.history.replaceState({ ...state, key: Math.random().toString(36).slice(2, 10) }, '');
      }
      // First page of the visit: the browser handles everything but a late hash target.
      if (hash) begin(alignStep(hash.slice(1)));
      return;
    }
    // Clicking a plain #anchor also arrives as POP, on the same page with a new hash.
    if (navigationType === 'POP' && !(samePath && hash)) {
      const y = saved.get(entryId());
      if (y !== undefined) {
        begin(restoreStep(y));
        return;
      }
    }
    if (hash && !(samePlace && (navigationType !== 'PUSH' || from.search !== search))) {
      if (!samePath) window.scrollTo({ top: 0, behavior: 'auto' });
      begin(alignStep(hash.slice(1)));
      return;
    }
    if (samePath || (HOME_VIEW_PATHS.has(pathname) && HOME_VIEW_PATHS.has(from.pathname))) {
      // Leave the position alone, but remember it for this new entry.
      if (!stop.current) saved.set(entryId(), window.scrollY);
      return;
    }
    stop.current?.();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location, navigationType]);

  useEffect(() => {
    const record = () => {
      if (!stop.current) positions.current?.set(entryId(), window.scrollY);
    };
    // Restoration is ours within the app and the browser's across page loads.
    const setMode = (mode: ScrollRestoration) => {
      if ('scrollRestoration' in window.history) window.history.scrollRestoration = mode;
    };
    const onPageShow = () => setMode('manual');
    const onPageHide = () => {
      setMode('auto');
      try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...(positions.current ?? [])]));
      } catch {
        // Storage blocked: Back still works within this page load.
      }
    };
    setMode('manual');
    window.addEventListener('scroll', record, { passive: true });
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      setMode('auto');
      stop.current?.();
      window.removeEventListener('scroll', record);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  return null;
}
