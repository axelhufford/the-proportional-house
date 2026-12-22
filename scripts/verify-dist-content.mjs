// Check what the built pages say and link to, before they are deployed.
//
//   Fails: a link to a page, file or #section of this site that doesn't exist,
//          a page that has grown past its size limit, or a data file whose
//          text differs from public/data by more than spacing (the final
//          projection must keep matching its published SHA-256 hash).
//   Warns: a link that can't be read, a #section on a page that failed to
//          prerender, a straight quote, or a stray "undefined" or "NaN", in visible text.
//          (Text can come from the results CSV; a typo there shouldn't hold up
//          a results deploy.)
//
// Run against the built output: node scripts/verify-dist-content.mjs [distDir]
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = resolve(process.argv[2] ?? 'dist');
const ORIGIN = 'https://proportionalhouse.org';
// Served by a Function or a redirect rule, not by a file in dist.
const NOT_FILES = [/^\/api\/v1\//, /^\/embed\/state\/[A-Z]{2}$/, /^\/state\/?$/];
// Kilobytes sent for a first visit, compressed: the page, its scripts and
// styles. About 15% above the December 2026 sizes. Raise one only on purpose.
const LIMIT_KB = { app: 185, static: 8 };

const isFile = (f) => existsSync(f) && statSync(f).isFile();
const pages = ['', 'state', 'embed', 'embed/state'].flatMap((dir) =>
  existsSync(join(DIST, dir))
    ? readdirSync(join(DIST, dir)).filter((f) => f.endsWith('.html')).map((f) => join(dir, f))
    : [],
);
const html = new Map(pages.map((p) => [p, readFileSync(join(DIST, p), 'utf8')]));
const idsIn = (text) => new Set([...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const urlOf = (page) => '/' + page.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');

/** The dist file that answers a path, as Cloudflare Pages resolves it. */
function fileFor(pathname) {
  const p = decodeURIComponent(pathname).replace(/^\//, '');
  return [p || 'index.html', `${p}.html`, join(p, 'index.html')].find((f) => isFile(join(DIST, f)));
}

const errors = [];
const warnings = [];
let links = 0;

for (const [page, text] of html) {
  const base = new URL(urlOf(page), ORIGIN);
  // Links and assets.
  for (const [, raw] of text.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    let url;
    try {
      url = new URL(raw.replace(/&amp;/g, '&'), base);
    } catch {
      warnings.push(`${page}: unreadable link ${raw}`); // from the results CSV
      continue;
    }
    if (url.origin !== ORIGIN || NOT_FILES.some((re) => re.test(url.pathname))) continue;
    links += 1;
    const target = fileFor(url.pathname);
    if (!target) errors.push(`${page}: broken link ${raw}`);
    else if (url.hash && html.has(target)) {
      // The app adds <main id="main"> itself; every other section is in the file.
      const id = decodeURIComponent(url.hash.slice(1));
      const to = html.get(target);
      if (id !== 'main' && !idsIn(to).has(id)) {
        // prerender.mjs lets a page ship without its text; its sections can't be checked then.
        if (/id="root"/.test(to) && !/id="prerender"/.test(to)) warnings.push(`${page}: ${raw} not checked, that page was not prerendered`);
        else errors.push(`${page}: no such section ${raw}`);
      }
    }
  }
  // Size.
  const assets = [...text.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  const bytes = [page, ...new Set(assets)].reduce((n, f) => n + gzipSync(readFileSync(join(DIST, f))).length, 0);
  const limit = assets.length ? LIMIT_KB.app : LIMIT_KB.static;
  if (bytes / 1024 > limit) errors.push(`${page}: ${Math.round(bytes / 1024)} KB compressed, over the ${limit} KB limit`);
  // Visible text.
  const visible = text
    .replace(/<(script|style|code|pre|template)\b[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&(#39|#x27|apos);/g, "'")
    .replace(/&quot;/g, '"');
  for (const line of visible.split('\n')) {
    if (/["']/.test(line)) warnings.push(`${page}: straight quote in “${line.trim().slice(0, 90)}”`);
    if (/\b(undefined|NaN|\[object Object\])\b/.test(line)) warnings.push(`${page}: “${line.trim().slice(0, 90)}”`);
  }
}

for (const w of warnings) console.warn(`::warning title=Page text::${w}`);
// Every value character for character: 1.0 and 1 are equal, but hash differently.
const values = (file) => readFileSync(file, 'utf8').match(/"(?:[^"\\]|\\.)*"|[^\s"]+/g).join('');
for (const name of readdirSync('public/data').filter((f) => f.endsWith('.json'))) {
  const built = join(DIST, 'data', name);
  if (!isFile(built) || values(built) !== values(join('public/data', name))) errors.push(`data/${name}: not the same as public/data/${name}`);
}

if (errors.length) {
  console.error(`verify-dist-content: ${errors.length} problem(s):`);
  for (const e of [...new Set(errors)]) console.error(`  ${e}`);
  process.exit(1);
}
console.log(`verify-dist-content: OK. ${html.size} pages, ${links} internal links and assets, ${warnings.length} text warnings.`);
