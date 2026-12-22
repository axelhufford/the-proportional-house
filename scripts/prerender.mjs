// Write each route's real content into its built HTML.
//
// The app is client-rendered, so without this a crawler that doesn't run our
// JavaScript (most AI crawlers) gets a title and a short <noscript> paragraph.
// This runs the actual app in jsdom, against the same public/data the build
// ships, and saves what each page says: headings, prose, tables, links and
// structured data. Nothing is written by hand, so it can't drift.
//
// The content goes in <div id="prerender">, next to #root. Browsers that run
// scripts never show it (the `scripting` media query in index.html) and
// main.tsx removes it on start, so visitors and rendering crawlers see one copy.
//
// A route that fails keeps its <noscript> fallback and logs a CI warning; a
// prerendering problem must not stop the daily deploy.
//
// Run after `vite build`: node scripts/prerender.mjs [distDir]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const DIST = resolve(process.argv[2] ?? 'dist');
const ORIGIN = 'https://proportionalhouse.org';
const SETTLE_MS = 400;
const LIMIT_MS = 20_000;
/** Fewer words than this in a page's content means it never finished loading. */
const MIN_WORDS = 120;

process.env.NODE_ENV = 'production';

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', {
  url: `${ORIGIN}/`,
  pretendToBeVisual: true,
});
const { window } = dom;

/** Built-in data files, straight from the build output. */
async function fetchFromDist(input) {
  const { pathname } = new URL(String(input), ORIGIN);
  const file = join(DIST, pathname);
  if (!file.startsWith(DIST) || !existsSync(file)) return new Response('', { status: 404, statusText: 'Not Found' });
  return new Response(readFileSync(file), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
window.matchMedia = (media) => ({
  media,
  matches: media.includes('prefers-reduced-motion'), // final values, no count-up frames
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});
window.scrollTo = () => {};
window.Element.prototype.scrollIntoView = () => {};
delete window.IntersectionObserver; // what waits to be scrolled to (LoadWhenNear) then loads at once
window.ResizeObserver = NoopObserver;
window.fetch = fetchFromDist;

const GLOBALS = {
  window,
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  history: window.history,
  localStorage: window.localStorage,
  sessionStorage: window.sessionStorage,
  fetch: fetchFromDist,
  matchMedia: window.matchMedia,
  ResizeObserver: NoopObserver,
  MutationObserver: window.MutationObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLIFrameElement: window.HTMLIFrameElement,
  SVGElement: window.SVGElement,
  Event: window.Event,
  CustomEvent: window.CustomEvent,
};
for (const [key, value] of Object.entries(GLOBALS)) {
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wait for the page's heading, then for the DOM to stop changing. */
async function settle(root) {
  const start = Date.now();
  let last = '';
  let since = Date.now();
  while (Date.now() - start < LIMIT_MS) {
    await sleep(50);
    const html = root.innerHTML;
    if (html !== last) {
      last = html;
      since = Date.now();
    } else if (root.querySelector('main h1') && Date.now() - since >= SETTLE_MS) {
      return;
    }
  }
  throw new Error(`not settled after ${LIMIT_MS / 1000} seconds`);
}

// Controls, their labels, and text about a map or chart ([data-interactive-hint])
// mean nothing without JavaScript. Neither does the phone copy of a text written twice.
const DROP = 'script:not([type="application/ld+json"]), style, svg, canvas, input, select, textarea, label, [aria-hidden="true"], [role="tablist"], [role="radiogroup"], [role="tooltip"], [hidden], [data-interactive-hint], [class~="sm:hidden"]:not([class~="lg:inline"])';
const KEEP_ATTRS = new Set(['href', 'scope', 'colspan', 'rowspan', 'datetime', 'type']);
const ID_TAGS = new Set(['SECTION', 'LI', 'H2', 'H3']);
const INLINE = new Set(['A', 'STRONG', 'EM', 'B', 'I', 'CODE', 'SUP', 'SUB', 'ABBR', 'TIME', 'BR']);

/** The page's content as plain markup: no chart drawings, controls or styling. */
function simplify(main) {
  const copy = main.cloneNode(true);
  copy.querySelectorAll(DROP).forEach((el) => el.remove());
  // A button is a control, unless it is a glossary term, heads a table column or opens a row.
  copy.querySelectorAll('button, [role="button"]').forEach((el) => {
    const inText = [...el.parentNode.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (inText || el.hasAttribute('data-term') || el.closest('th, td, summary, h1, h2, h3, p, li')) el.replaceWith(...el.childNodes);
    else el.remove();
  });
  // Menus of links to this page's own sections.
  copy.querySelectorAll('nav, details, aside').forEach((el) => {
    const links = [...el.querySelectorAll('a')];
    if (links.length && links.every((a) => a.getAttribute('href')?.startsWith('#'))) el.remove();
  });
  // A margin stood in for the space in "D 213 (49%)".
  copy.querySelectorAll('span[class*="ml-"]').forEach((el) => el.before(' '));
  for (const el of [...copy.querySelectorAll('*')]) {
    if (el.tagName === 'SCRIPT') continue;
    for (const { name } of [...el.attributes]) {
      if (KEEP_ATTRS.has(name) && !(name === 'type' && el.tagName !== 'OL')) continue;
      if (name === 'id' && ID_TAGS.has(el.tagName)) continue;
      el.removeAttribute(name);
    }
  }
  // Styled spans sit side by side with no space between; give each one.
  copy.querySelectorAll('span, div').forEach((el) => {
    if (el.nextSibling && el.nextSibling.nodeType === 1 && !INLINE.has(el.nextSibling.tagName)) el.after(' ');
  });
  copy.querySelectorAll('span').forEach((el) => el.replaceWith(...el.childNodes));
  // Links laid out side by side as buttons would run together.
  copy.normalize();
  copy.querySelectorAll('a + a').forEach((el) => {
    const prev = el.previousSibling;
    if (prev.nodeType === 1) el.before(' · ');
    else if (!prev.textContent.trim()) prev.replaceWith(' · ');
  });
  let emptied = true;
  while (emptied) {
    emptied = false;
    copy.querySelectorAll('div, p, section, li, ul, ol, header, a, strong, em, td:only-child').forEach((el) => {
      if (!el.textContent.trim() && !el.querySelector('img, br')) {
        el.remove();
        emptied = true;
      }
    });
  }
  return copy.innerHTML.replace(/\s+/g, ' ').replace(/> </g, '>\n<');
}

const words = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;

const vite = await createServer({ appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const failed = [];
try {
  const { createElement } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { default: App } = await vite.ssrLoadModule('/src/App.tsx');
  const { ROUTE_META } = await vite.ssrLoadModule('/src/lib/routeMeta.ts');

  for (const path of Object.keys(ROUTE_META)) {
    const file = join(DIST, path === '/' ? 'index.html' : `${path.slice(1)}.html`);
    let reactRoot;
    try {
      dom.reconfigure({ url: `${ORIGIN}${path}` });
      window.document.body.innerHTML = '<div id="root"></div>';
      const root = window.document.getElementById('root');
      let crashed = null;
      reactRoot = createRoot(root, { onCaughtError: (e) => (crashed = e), onUncaughtError: (e) => (crashed = e) });
      reactRoot.render(createElement(App));
      await settle(root);
      if (crashed) throw crashed;
      const content = simplify(root.querySelector('main'));
      const count = words(content);
      if (count < MIN_WORDS || !/<h1[\s>]/.test(content)) throw new Error(`only ${count} words`);

      const html = readFileSync(file, 'utf8');
      const nav = [...(html.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? '').matchAll(/<nav>[\s\S]*?<\/nav>/g)].map((m) => m[0]).join('\n');
      const body = `<div id="prerender"><main>${content}</main>\n${nav}</div>`;
      const out = html.replace(/<noscript>[\s\S]*?<\/noscript>/, () => body);
      if (out === html) throw new Error('no <noscript> block to replace');
      writeFileSync(file, out);
      console.log(`prerender: ${path} ${count} words, ${Math.round(Buffer.byteLength(out) / 1024)} KB`);
    } catch (e) {
      failed.push(path);
      console.warn(`::warning title=Prerender failed::${path} keeps its noscript fallback: ${e?.message ?? e}`);
    } finally {
      reactRoot?.unmount();
      await sleep(20);
    }
  }
} catch (e) {
  failed.push('all routes');
  console.warn(`::warning title=Prerender failed::every page keeps its noscript fallback: ${e?.stack ?? e}`);
} finally {
  await vite.close();
}
console.log(failed.length ? `prerender: ${failed.join(', ')} not prerendered` : 'prerender: OK');
// Vite's dev server can hold the process open; a failure here is a warning, never a failed build.
process.exit(0);
