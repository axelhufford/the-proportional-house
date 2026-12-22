/**
 * Keeps the address bar in step with Home's controls without a navigation per
 * slider step.
 *
 * Safari allows about 100 history updates per 10 seconds and throws a
 * SecurityError past that, which used to take the whole page down in the middle
 * of a drag. So a run of quick changes writes the first one at once and then
 * only the last, once the control has been still for URL_SETTLE_MS. Anything
 * that reads the address (Copy link, Embed) must call `flush` first.
 */
export const URL_SETTLE_MS = 300;
/** How long to wait before trying again after the browser refuses an update. */
const RETRY_MS = 2_000;

type Navigate = (url: string, opts: { replace: boolean }) => void;

export class UrlWriter {
  private readonly navigate: Navigate;
  /** The address last written here or reported by the router: path + query. */
  private url: string;
  /** Addresses written here that the router hasn't reported back yet. */
  private own: string[] = [];
  private pending: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastChange = Number.NEGATIVE_INFINITY;

  constructor(url: string, navigate: Navigate) {
    this.url = url;
    this.navigate = navigate;
  }

  /** `push` adds a history entry, immediately; otherwise the current one is updated. */
  write(url: string, push: boolean): void {
    if (push) {
      // The entry being left should keep its own final state.
      this.flush();
      if (url !== this.url) this.go(url, false);
      return;
    }
    // Writing the same address again would add nothing and wipe out Forward.
    if (url === this.url) {
      this.cancel();
      return;
    }
    const now = Date.now();
    const settled = now - this.lastChange >= URL_SETTLE_MS;
    this.lastChange = now;
    if (settled && this.pending === null) this.go(url, true);
    else this.schedule(url, URL_SETTLE_MS);
  }

  /** Write a waiting update now. */
  flush(): void {
    const url = this.pending;
    this.cancel();
    if (url !== null && url !== this.url) this.go(url, true);
  }

  /** Drop a waiting update: the page has moved to another history entry. */
  cancel(): void {
    clearTimeout(this.timer);
    this.pending = null;
  }

  /**
   * The router reports a new address. Returns true when it was written here;
   * otherwise a link, the search box or Back/Forward put it there, and the
   * caller should read the page's state from it.
   */
  observe(url: string, isHistoryMove: boolean): boolean {
    const i = isHistoryMove ? -1 : this.own.indexOf(url);
    if (i >= 0) {
      // The router can skip addresses written in quick succession. Once it has
      // reached the newest one there is nothing left to wait for; a leftover
      // would later pass off someone else's move to that address as our own.
      this.own = url === this.url ? [] : this.own.slice(i + 1);
      return true;
    }
    this.cancel();
    this.own = [];
    this.url = url;
    return false;
  }

  private schedule(url: string, ms: number): void {
    this.cancel();
    this.pending = url;
    this.timer = setTimeout(() => this.flush(), ms);
  }

  private go(url: string, replace: boolean): void {
    try {
      this.navigate(url, { replace });
    } catch (e) {
      if ((e as { name?: string } | null)?.name !== 'SecurityError') throw e;
      this.schedule(url, RETRY_MS);
      return;
    }
    this.url = url;
    this.own.push(url);
  }
}
