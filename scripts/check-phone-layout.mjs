// Open every page of the built site at phone widths and fail if anything runs
// off the side of the screen, an image is missing, or the page logs an error.
//
// Uses the Google Chrome already on the machine (nothing is downloaded):
//   npm run build && npm run check:phone
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const PORT = 4187;
const ORIGIN = `http://localhost:${PORT}`;
const WIDTHS = [390, 320];
// Not in the sitemap: noindex pages, saved scenarios, an open panel, a 404.
const EXTRA = [
  '/sandbox',
  '/sandbox?ballot=-4.0&minor1=prog:8.0:85:15&minor2=custom:9.0:50:50:6E6E6E:A+party+with+quite+a+long+name&method=mmd-3',
  '/?state=CA',
  '/embed/national',
  '/embed/state/ca',
  '/no-such-page',
];
const sitemap = readFileSync('public/sitemap.xml', 'utf8');
const paths = [...sitemap.matchAll(/<loc>https:\/\/proportionalhouse\.org(.*?)<\/loc>/g)].map((m) => m[1] || '/');

const server = spawn(process.execPath, ['scripts/preview-with-headers.mjs', 'dist', 'public/_headers', String(PORT)], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((ready) => server.stdout.once('data', ready));

const problems = [];
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const queue = WIDTHS.flatMap((width) => [...paths, ...EXTRA].map((path) => ({ width, path })));
  const total = queue.length;
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { width, path } = job;
      const context = await browser.newContext({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
      await context.route(/cloudflareinsights/, (route) => route.abort());
      const page = await context.newPage();
      const note = (text) => problems.push(`${path} at ${width}px: ${text}`);
      page.on('pageerror', (e) => note(`error: ${e.message.slice(0, 160)}`));
      await page.goto(ORIGIN + path, { waitUntil: 'networkidle' });
      const { over, missing } = await page.evaluate(() => ({
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        missing: [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src),
      }));
      if (over > 0) note(`scrolls sideways by ${over}px`);
      for (const src of missing) note(`missing image ${src}`);
      await context.close();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (problems.length) {
    console.error(`check-phone-layout: ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
    process.exitCode = 1;
  } else {
    console.log(`check-phone-layout: OK. ${total} page views at ${WIDTHS.join(' and ')}px.`);
  }
} finally {
  await browser.close();
  server.kill();
}
