import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fmtMargin } from './src/lib/format';
import { buildLiveSummary } from './src/lib/liveSummary';
import { ROUTE_META, SITE_ORIGIN } from './src/lib/routeMeta';

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const escText = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Read public/data/meta.json at build time, or null when missing/garbled.
 * In CI the pipeline runs before the build, so this is the day's data; the
 * CI fallback path can ship older meta.json lacking newer fields — every
 * consumer must optional-chain.
 */
function readPublicMetaJson(): Record<string, any> | null {
  try {
    return JSON.parse(readFileSync(resolve('public/data/meta.json'), 'utf8'));
  } catch {
    return null;
  }
}

/** public/data/results_<cycle>.json at build time, or null when absent/garbled. */
function readPublicResultsJson(cycle: unknown): Record<string, any> | null {
  if (typeof cycle !== 'number') return null;
  try {
    return JSON.parse(readFileSync(resolve(`public/data/results_${cycle}.json`), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The <noscript> block for /retrospective, built from
 * public/data/retrospectives.json so its numbers can't drift from what the page
 * renders. Returns '' when the file is missing or garbled — the hand-written
 * ROUTE_META['/retrospective'].noscript prose ships in that case.
 */
function buildRetrospectiveNoscript(): string {
  let data: Record<string, any> | null = null;
  try {
    data = JSON.parse(readFileSync(resolve('public/data/retrospectives.json'), 'utf8'));
  } catch {
    return '';
  }
  const cycles = data?.cycles;
  if (!cycles || typeof cycles !== 'object') return '';
  const rows = Object.keys(cycles)
    .sort()
    .map((year) => {
      const national = cycles[year]?.national;
      const actual = national?.actual;
      const pr = national?.projected_pr;
      if (!actual || !pr) return '';
      return (
        `<li>${escText(year)}: popular vote ${escText(fmtMargin(national?.popular_vote_d_margin))};` +
        ` as elected D ${actual.d_seats} / R ${actual.r_seats};` +
        ` under PR D ${pr.d_seats} / R ${pr.r_seats}.</li>`
      );
    })
    .filter(Boolean);
  if (!rows.length) return '';
  return (
    '<p>Proportional allocation applied to the votes of past U.S. House elections:</p>' +
    `<ul>${rows.join('')}</ul>`
  );
}

/**
 * Read public/data/projection.json at build time, or null when missing/garbled.
 */
function readProjectionJson(): Record<string, any> | null {
  try {
    return JSON.parse(readFileSync(resolve('public/data/projection.json'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The <noscript> navigation block: real <a href> links from every prerendered
 * page to every other one.
 *
 * This exists because the prerendered HTML is the SPA shell — <div id="root">
 * and nothing else. Before React runs there is not a single internal link on
 * any route, so a crawler's first pass sees nine unconnected orphan pages and
 * discovers them only through sitemap.xml. Sitemap discovery carries no
 * internal link equity and no anchor text, which is the likeliest reason
 * /senate sat in "Crawled - currently not indexed" while the genuinely linked
 * static pages (/retrospectives, /state/*) indexed without trouble.
 *
 * `current` is omitted from its own list — a page shouldn't link to itself.
 */
function buildNavNoscript(current: string): string {
  const links = Object.values(ROUTE_META)
    .filter((m) => m.canonicalPath !== current)
    .map((m) => `<li><a href="${escAttr(m.canonicalPath)}">${escText(m.navLabel)}</a></li>`)
    .join('');
  const retrospectives =
    current === '/retrospectives'
      ? ''
      : '<li><a href="/retrospectives">Retrospectives, 2016–2024 (written summary)</a></li>';
  return `<nav><p>More from The Proportional House:</p><ul>${links}${retrospectives}</ul></nav>`;
}

/**
 * A linked index of all 50 per-state pages, from public/data/projection.json.
 *
 * The state pages are real prose with their own canonicals and they index
 * fine, but nothing in the pre-JS HTML linked to them either — /rankings only
 * mentioned "/state/" as plain text. Returns '' when the data is unavailable.
 */
function buildStateIndexNoscript(): string {
  const states = readProjectionJson()?.states;
  if (!Array.isArray(states) || !states.length) return '';
  const items = states
    .filter((st: any) => typeof st?.code === 'string' && typeof st?.name === 'string')
    .sort((a: any, b: any) => a.name.localeCompare(b.name))
    .map((st: any) => {
      const href = `/state/${escAttr(String(st.code).toLowerCase())}`;
      return `<li><a href="${href}">${escText(st.name)} under proportional representation</a></li>`;
    })
    .join('');
  if (!items) return '';
  return `<nav><p>Every state:</p><ul>${items}</ul></nav>`;
}

/**
 * The data files a page shows nothing without. The browser asks for them as
 * soon as the HTML arrives, alongside the scripts, instead of after the scripts
 * have run (about half a second sooner on a slow phone).
 *
 * Only for pages that wait for their data. The others show their text first: on
 * Rankings and Circuits the early downloads delayed that by 0.2 seconds.
 */
const PAGE_DATA: Record<string, string[]> = {
  '/': ['projection', 'states-10m', 'results'],
  '/retrospective': ['projection', 'states-10m', 'retrospectives'],
  '/sandbox': ['projection', 'states-10m'],
  '/electoral-college': ['electoral_college', 'states-10m'],
};

function preloadPageData(html: string, page: string): string {
  const cycle = readPublicMetaJson()?.election?.cycle;
  const links = (PAGE_DATA[page] ?? [])
    .map((name) => (name === 'results' ? `results_${cycle}` : name))
    .filter((name) => existsSync(resolve(`public/data/${name}.json`)))
    .map((name) => `    <link rel="preload" href="/data/${name}.json" as="fetch" />\n`)
    .join('');
  return html.replace('  </head>', `${links}  </head>`);
}

/**
 * Build-time per-route meta prerender.
 *
 * This writes the head and a short <noscript> fallback; scripts/prerender.mjs then
 * swaps that fallback for the page's full content (it stays if prerendering fails).
 *
 * The app is a client-rendered SPA, and useDocumentTitle only
 * patches the head *after* JS runs — so social/AI/non-JS crawlers see the
 * homepage's title + Open Graph card on /rankings, /methodology, /about.
 *
 * This plugin clones the built index.html into a static file per route with the
 * head rewritten from ROUTE_META (title, description, canonical, og:* and
 * twitter:*). Cloudflare Pages serves dist/rankings.html at /rankings via clean
 * URLs (same mechanism as the per-state pages), and the body is the unchanged
 * SPA shell with the correct hashed assets, so the app still hydrates normally.
 * The '/' entry also re-stamps dist/index.html so the homepage's static meta
 * matches the richer client-set values.
 */
function prerenderRouteMeta(): Plugin {
  let outDir = 'dist';
  return {
    name: 'prerender-route-meta',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      let template: string;
      try {
        template = readFileSync(resolve(outDir, 'index.html'), 'utf8');
      } catch {
        return; // no index.html (e.g. lib build) — nothing to do
      }
      // Live numbers for the home route: appended to the description (before
      // escaping) and swapped into the <noscript> placeholder. Empty strings
      // when meta.json is missing/old — static copy ships unchanged.
      const meta = readPublicMetaJson();
      const { todayLine, noscriptSummary } = buildLiveSummary(meta, readPublicResultsJson(meta?.election?.cycle));
      const retrospectiveNoscript = buildRetrospectiveNoscript();
      // The 50 per-state links are long, so they go on the two routes they
      // actually belong to rather than on every page: the national map and the
      // rankings leaderboards, both of which are about the states.
      const stateIndex = buildStateIndexNoscript();
      for (const route of Object.values(ROUTE_META)) {
        const isHome = route.canonicalPath === '/';
        const url =
          route.canonicalPath === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${route.canonicalPath}`;
        const title = escAttr(route.title);
        const desc = escAttr(isHome ? route.description + todayLine : route.description);
        // Every route gets its own <noscript> body. Shipping the same generic
        // "requires JavaScript" fallback on all of them made each route look
        // like thin duplicate content to crawlers that don't run our JS.
        // Home and /retrospective are generated from public/data so they track
        // the numbers on the page; the rest is static prose from ROUTE_META.
        const routeNoscript = isHome
          ? noscriptSummary
          : route.canonicalPath === '/retrospective'
            ? retrospectiveNoscript || route.noscript || ''
            : (route.noscript ?? '');
        const wantsStateIndex =
          route.canonicalPath === '/' || route.canonicalPath === '/rankings';
        const body =
          routeNoscript +
          buildNavNoscript(route.canonicalPath) +
          (wantsStateIndex ? stateIndex : '');
        let html = template
          .replace(/<title>[\s\S]*?<\/title>/, `<title>${escText(route.title)}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${desc}$2`)
          .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`)
          .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
          .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
          .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${desc}$2`)
          .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${title}$2`)
          .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${desc}$2`)
          // Per-route <noscript> body: the route's own prose, then the
          // cross-links that give the pre-JS HTML an internal link graph.
          .replace('<!--LIVE-SUMMARY-->', body);
        // The home card carries this year's House numbers, which would be the
        // wrong picture for a link to any other page.
        if (!isHome) html = html.replace(/\/og-card\.png(\?v=[^"]*)?(?=")/g, '/og-site.png');
        const file =
          route.canonicalPath === '/' ? 'index.html' : `${route.canonicalPath.slice(1)}.html`;
        writeFileSync(resolve(outDir, file), preloadPageData(html, route.canonicalPath));
      }
      writeEmbedShells(outDir, template);
    },
  };
}

/**
 * Emit a static shell for every /embed/* route.
 *
 * These used to be served by the `/*  /index.html  200` catch-all in
 * _redirects. That catch-all is gone — it was what made every unknown path
 * answer HTTP 200 with the homepage, i.e. a soft 404 on the whole URL space —
 * so each embed route now needs a real file, exactly like the per-route and
 * per-state pages. Cloudflare Pages serves a nested asset at its clean URL
 * (dist/state/ca.html is already served at /state/ca in production), so
 * dist/embed/state/ca.html answers /embed/state/ca.
 *
 * Every shell is noindex: an embed is a chrome-less copy of content that has a
 * real page elsewhere, and newsrooms iframe these into articles, so they are
 * genuinely reachable by a crawler. Links are still followed, so the link back
 * to the full page below keeps working.
 */
function writeEmbedShells(outDir: string, template: string): void {
  const states = readProjectionJson()?.states;
  const codes: string[] = Array.isArray(states)
    ? states
        .map((st: any) => (typeof st?.code === 'string' ? st.code.toLowerCase() : ''))
        .filter(Boolean)
    : [];

  const shell = (canonicalPath: string, backLink: string) =>
    template
      .replace(
        /<link rel="canonical" href="[^"]*"\s*\/?>/,
        '<meta name="robots" content="noindex" />',
      )
      .replace('<!--LIVE-SUMMARY-->', backLink)
      // Not a page anyone should land on from search or a shared link.
      .replace(/<title>[\s\S]*?<\/title>/, `<title>The Proportional House</title>`)
      .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${SITE_ORIGIN}${canonicalPath}$2`);

  mkdirSync(resolve(outDir, 'embed/state'), { recursive: true });
  writeFileSync(
    resolve(outDir, 'embed/national.html'),
    shell('/embed/national', '<p><a href="/">The full interactive map &rarr;</a></p>'),
  );
  for (const code of codes) {
    writeFileSync(
      resolve(outDir, `embed/state/${code}.html`),
      shell(
        `/embed/state/${code}`,
        `<p><a href="/state/${code}">The full page for this state &rarr;</a></p>`,
      ),
    );
  }
}

/**
 * Drop the indentation from the published data files (public/data keeps it, so
 * diffs stay readable). The Electoral College file goes from 829 to 357 KB, 43
 * to 33 KB as downloaded.
 *
 * Only the spacing goes. Parsing and rewriting the file would turn 1.0 into 1,
 * and the final projection would no longer match its published SHA-256 hash.
 */
function compactData(): Plugin {
  let outDir = 'dist';
  return {
    name: 'compact-data',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const dir = resolve(outDir, 'data');
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
        const file = resolve(dir, name);
        const json = readFileSync(file, 'utf8');
        // Keep strings whole; drop white space everywhere else.
        writeFileSync(file, json.replace(/("(?:[^"\\]|\\.)*")|\s+/g, '$1'));
      }
    },
  };
}

/**
 * Cache-bust the home OG share card.
 *
 * og:image points at a fixed /og-card.png that the daily pipeline overwrites in
 * place, so messaging apps (iMessage, Slack, Twitter…) keep showing the version
 * they first cached. Stamping the URL with the data date — ?v=YYYY-MM-DD from
 * public/data/meta.json — makes the URL change whenever the numbers do, so they
 * re-fetch. Runs in transformIndexHtml, so the per-route clones that
 * prerenderRouteMeta makes from the built index.html inherit the stamped URL.
 * (The pipeline stamps the same date on the per-state pages.)
 */
function ogCacheBust(): Plugin {
  let version = '';
  return {
    name: 'og-cache-bust',
    apply: 'build',
    buildStart() {
      const meta = readPublicMetaJson();
      version = String(meta?.generated_at ?? '').slice(0, 10);
      if (!version) version = new Date().toISOString().slice(0, 10);
    },
    transformIndexHtml(html) {
      return html.replace(/\/og-card\.png(?=")/g, `/og-card.png?v=${version}`);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), prerenderRouteMeta(), compactData(), ogCacheBust()],
  build: {
    rollupOptions: {
      output: {
        // Split vendor code into long-lived cacheable chunks so app updates
        // don't bust the React + d3 + topojson bytes on repeat visits.
        // Recharts gets its own chunk automatically via React.lazy() in
        // src/pages/Home.tsx — no need to declare it here.
        // Rolldown (Vite 8) only takes the function form; scheduler and
        // react-router are listed because the old object form swept in each
        // package's exclusive deps, and these two must stay in the react
        // chunk to keep it self-contained.
        manualChunks(id) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/.test(id)) {
            return 'react';
          }
          if (/[\\/]node_modules[\\/](d3-geo|topojson-client)[\\/]/.test(id)) {
            return 'd3-geo';
          }
        },
      },
    },
  },
});
