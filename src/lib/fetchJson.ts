/** Long enough for a slow connection; short enough that a stalled one surfaces. */
export const FETCH_TIMEOUT_MS = 30_000;

/**
 * Fetch JSON with an explicit HTTP status check and a time limit.
 *
 * Plain `fetch(url).then(r => r.json())` does NOT reject on 4xx/5xx — it
 * happily tries to parse the error response, so a 404 that serves an HTML
 * page surfaces as an opaque "Unexpected token '<'" SyntaxError. Checking
 * `res.ok` first turns that into a clear, actionable error and gives every
 * call site one consistent failure mode to `.catch`.
 *
 * Nor does plain fetch give up on a stalled connection by itself (some proxies hold
 * a response open indefinitely). The limit covers the body as well as the
 * headers, so the timer is cleared only after parsing.
 *
 * Callers that ask for the same file while it is still on its way share one
 * request (the header search, the footer and the page all read
 * projection.json). A later call asks again, so a retry gets fresh data. The
 * result is shared too: treat it as read-only.
 */
export function fetchJson<T>(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
  let request = inFlight.get(url);
  if (!request) {
    request = load(url, timeoutMs).finally(() => inFlight.delete(url));
    inFlight.set(url, request);
  }
  return request as Promise<T>;
}

const inFlight = new Map<string, Promise<unknown>>();

/** For tests that leave a request hanging on purpose. */
export const forgetRequests = () => inFlight.clear();

async function load(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, ...matchPreload() });
    if (!res.ok) {
      throw new Error(`Failed to load ${url}: ${res.status} ${res.statusText}`);
    }
    return await res.json();
  } catch (e) {
    if (timedOut) {
      throw new Error(`Timed out loading ${url} after ${Math.round(timeoutMs / 1000)} seconds`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Safari uses the early downloads that vite.config.ts puts in the page (PAGE_DATA)
 * only for a request with this mode and credentials; otherwise it fetches the file
 * again. They work for the site's own files, so not in an embed whose sandboxed
 * iframe takes away the site's origin.
 */
function matchPreload(): RequestInit {
  return window.origin === 'null' ? {} : { mode: 'no-cors', credentials: 'include' };
}
