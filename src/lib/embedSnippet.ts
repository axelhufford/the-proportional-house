/**
 * Builds the copy-paste iframe snippet for the embeddable views.
 *
 * Single source of truth for the snippet: the Methodology "Embeddable
 * widgets" section renders it, and the Embed buttons (national share row,
 * state detail panel) copy it to the clipboard. The script half pairs with
 * the postMessage protocol in embedPostMessage.ts — the embed posts its
 * height, the snippet resizes the iframe.
 */
import { EMBED_RESIZE_MESSAGE_TYPE } from './embedPostMessage';
import { SITE_ORIGIN } from './routeMeta';

/** Escape a string for use inside a double-quoted HTML attribute. */
function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/**
 * State embeds are served at lowercase paths only (/embed/state/tx). The
 * uppercase spelling redirects, but a new snippet shouldn't need to.
 */
function lowercaseStateCode(path: string): string {
  return path.replace(/^\/embed\/state\/[a-z]{2}(?![^/?#])/i, (m) => m.toLowerCase());
}

/**
 * The host-page snippet for one embed: an iframe plus the resize listener.
 *
 * `path` is the embed path with a leading slash, optionally with query
 * params, e.g. "/embed/national?view=sandbox&ballot=5.0" or
 * "/embed/state/tx".
 *
 * The script finds the iframe by the window that sent the message, not by
 * address: an address with "&" is written "&amp;" in the attribute but would
 * have to stay "&" in the script. It also means that several embeds on one
 * page, even the same one twice, each get their own height, and that pasting
 * the script more than once is harmless. No "&" or "<" in the script, because
 * some editors escape them.
 */
export function buildEmbedSnippet(path: string, title: string): string {
  const src = `${SITE_ORIGIN}${lowercaseStateCode(path)}`;
  return `<iframe
  src="${escapeAttr(src)}"
  style="width:100%; border:0;"
  title="${escapeAttr(title)}"
  loading="lazy"
></iframe>
<script>
  window.addEventListener('message', (e) => {
    if (e.data?.type !== '${EMBED_RESIZE_MESSAGE_TYPE}') return;
    document.querySelectorAll('iframe').forEach((f) => {
      if (f.contentWindow === e.source) f.style.height = e.data.height + 'px';
    });
  });
</script>`;
}

/**
 * Embed src params for the national view, whitelisted to what
 * EmbedNational actually reads (?view, ?color, ?ballot, ?year). Everything
 * else on the current URL (minors, method, house, open state…) has no effect
 * on the embed, so including it would only mislead.
 *
 * `currentUrl` is the canonical scenario URL Home keeps in sync (same
 * source the Copy-link button trusts). Callers disable the button for states
 * the embed can't show, i.e. the extended sandbox.
 *
 * `margin` is the national margin on screen. With ?avg= the Sandbox leaves its
 * ballot out of the address, and the embed doesn't read ?avg=.
 */
export function nationalEmbedPath(currentUrl: string | URL, margin?: number): string {
  const url = new URL(currentUrl);
  const params = new URLSearchParams();
  const view =
    url.pathname === '/retrospective' ? 'retrospective'
    : url.pathname === '/sandbox' ? 'sandbox'
    : null;
  if (view) params.set('view', view);
  const year = url.searchParams.get('year');
  if (view === 'retrospective' && year !== null) params.set('year', year);
  const color = url.searchParams.get('color');
  if (color === 'distortion') params.set('color', color);
  const ballot =
    url.searchParams.get('ballot') ??
    (margin !== undefined && url.searchParams.has('avg') ? margin.toFixed(1) : null);
  if (view === 'sandbox' && ballot !== null) params.set('ballot', ballot);
  const search = params.toString();
  return search ? `/embed/national?${search}` : '/embed/national';
}

/** Path of one state's embed: the final projection, or with `results` the election result. */
export function stateEmbedPath(code: string, { results = false }: { results?: boolean } = {}): string {
  return `/embed/state/${code.toLowerCase()}${results ? '?view=results' : ''}`;
}
