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
 */
export async function fetchJson<T>(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Failed to load ${url}: ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (timedOut) {
      throw new Error(`Timed out loading ${url} after ${Math.round(timeoutMs / 1000)} seconds`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
