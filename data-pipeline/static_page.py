"""The look shared by the static pages: /state/*, /retrospectives and 404.html.

These pages are plain HTML, outside the React app, so the header, footer, icons,
fonts and base styles the app gets from its components are written here once.
public/404.html is maintained by hand and carries a copy of BASE_CSS, header(),
footer() and ANALYTICS; tests/test_static_page.py fails if the copy falls behind.

The two fonts are the app's own, from public/fonts, so a reader who goes on to
the app already has them.
"""

from __future__ import annotations

REPO_URL = "https://github.com/axelhufford/the-proportional-house"

# The app's primary navigation (src/components/Masthead.tsx).
NAV = [("/", "Map"), ("/rankings", "Rankings"), ("/methodology", "Methodology"), ("/about", "About")]

ICON_LINKS = """<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate icon" type="image/png" href="/favicon-32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">"""

# Cloudflare Web Analytics, the same property as the app's (index.html). The
# token is a public site id, not a secret.
ANALYTICS = """<script defer src="https://static.cloudflareinsights.com/beacon.min.js"
  data-cf-beacon='{"token": "e3153a5143774f29a6f735ff545a8502"}'></script>"""

BASE_CSS = """  @font-face { font-family: "Source Serif 4 Variable"; src: url("/fonts/source-serif-4.woff2") format("woff2");
               font-weight: 200 900; font-display: swap; }
  @font-face { font-family: "Inter Variable"; src: url("/fonts/inter.woff2") format("woff2");
               font-weight: 100 900; font-display: swap; }
  /* System fonts scaled to the web fonts' widths, so the text keeps its line breaks when those load.
     The same numbers as in src/index.css. */
  @font-face { font-family: "Inter Fallback"; unicode-range: U+0000-218F, U+2200-FFFF; font-weight: 100 500; size-adjust: 106.4%;
               ascent-override: 91.1%; descent-override: 22.7%; line-gap-override: 0%;
               src: local("Arial"), local("ArialMT"), local("Liberation Sans"), local("Roboto"); }
  @font-face { font-family: "Inter Fallback"; unicode-range: U+0000-218F, U+2200-FFFF; font-weight: 600 900; size-adjust: 101.5%;
               ascent-override: 95.4%; descent-override: 23.8%; line-gap-override: 0%;
               src: local("Arial Bold"), local("Arial-BoldMT"), local("Liberation Sans Bold"), local("Roboto Bold"); }
  @font-face { font-family: "Source Serif Fallback"; size-adjust: 107.5%; ascent-override: 96.4%;
               descent-override: 31.2%; line-gap-override: 0%; src: local("Georgia"); }
  :root { --navy:#1F2E4D; --cream:#F4EDE0; --d:#2166ac; --r:#b2182b; --ink:#3f3f46; --mut:#62626a;
          --serif:"Source Serif 4 Variable", "Source Serif Fallback", Georgia, "Times New Roman", serif; }
  body { font-family: "Inter Variable", "Inter Fallback", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
         background: var(--cream); color: var(--ink); margin: 0; line-height: 1.6;
         border-top: 4px solid var(--navy); }
  .skip { position: absolute; left: -999px; }
  .skip:focus { left: .5rem; top: .5rem; background: var(--navy); color: #fff; padding: .5rem .75rem; }
  .site-head { max-width: 680px; margin: 0 auto; padding: 1rem 1.25rem 0; display: flex; flex-wrap: wrap;
               align-items: center; justify-content: space-between; gap: .5rem 1rem; }
  .brand { display: flex; align-items: center; gap: .6rem; color: var(--navy); text-decoration: none;
           font-family: var(--serif); font-size: 1.35rem; font-weight: 500; line-height: 1.1; }
  .brand img { width: 40px; height: 40px; }
  .site-head nav { display: flex; flex-wrap: wrap; gap: .25rem 1rem; font-size: .875rem; }
  .site-head nav a, .foot a { color: var(--mut); }
  .site-head nav a { text-decoration: none; padding: .25rem 0; }
  .site-head nav a:hover { text-decoration: underline; }
  main { max-width: 680px; margin: 0 auto; padding: 2rem 1.25rem 2.5rem; }
  main:focus { outline: none; }
  h1, h2 { font-family: var(--serif); color: var(--navy); font-weight: 500; line-height: 1.2;
           font-variant-numeric: lining-nums; text-wrap: balance; }
  h1, h2 { text-wrap: balance; }
  h1 { font-size: 2rem; line-height: 1.15; margin: 0 0 1rem; }
  h2 { font-size: 1.3rem; margin: 2.25rem 0 .75rem; }
  @media (max-width: 480px) { h2 { font-size: 1.2rem; } }
  a { color: var(--navy); }
  a:focus-visible { outline: 2px solid var(--navy); outline-offset: 2px; }
  .cta { display: inline-block; background: var(--navy); color: #fff; text-decoration: none;
         padding: .6rem 1.1rem; border-radius: 999px; font-weight: 600; }
  @media (max-width: 374px) { .cta { padding: .6rem .8rem; font-size: .85rem; } }
  .foot { max-width: 680px; margin: 0 auto; padding: 0 1.25rem 2rem; font-size: .8rem; color: var(--mut); }
  .foot p { border-top: 1px solid #e2dccf; margin: 0; padding-top: 1rem; }
  @media print { body { background: #fff; border-top: 0; }
                 .skip, .site-head nav, .cta, .states { display: none; } }"""

# Tables of party splits, on the state pages and /retrospectives.
TABLE_CSS = """  .d { color: var(--d); font-weight: 700; } .r { color: var(--r); font-weight: 700; }
  .split { white-space: nowrap; font-variant-numeric: lining-nums tabular-nums; }
  .nowrap { white-space: nowrap; }
  .mut { color: var(--mut); font-weight: 400; }
  sup { line-height: 0; font-size: .7em; }
  table { width: 100%; border-collapse: collapse; font-size: .9rem; background: #fff;
          border: 1px solid #e7e5e4; font-variant-numeric: lining-nums tabular-nums; }
  th, td { text-align: left; padding: .5rem .65rem; border-bottom: 1px solid #efedeb; vertical-align: top; }
  thead th { font-size: .7rem; letter-spacing: .05em; text-transform: uppercase; color: var(--mut); font-weight: 600; }
  tbody tr:last-child th, tbody tr:last-child td { border-bottom: 0; }
  tbody th { font-weight: 600; }
  tr { break-inside: avoid; }
  @media (max-width: 480px) { th, td { padding: .45rem .35rem; } table { font-size: .82rem; }
                              thead th { font-size: .65rem; letter-spacing: 0; } }
  /* On the narrowest phones a split breaks after its slash instead of widening the page. */
  @media (max-width: 374px) { table .split { white-space: normal; } }"""


def header() -> str:
    links = "\n    ".join(f'<a href="{href}">{label}</a>' for href, label in NAV)
    return f"""<a class="skip" href="#main">Skip to main content</a>
<header class="site-head">
  <a class="brand" href="/"><img src="/logomark.svg" alt="" width="40" height="40">The Proportional House</a>
  <nav aria-label="Primary">
    {links}
  </nav>
</header>"""


def footer() -> str:
    return f"""<footer class="foot">
  <p>A website by <a href="https://axelhufford.com">Axel Hufford</a> &middot;
    <a href="{REPO_URL}">Open source on GitHub</a></p>
</footer>"""


def split(d: int, r: int) -> str:
    """'D 250 / R 185', each party in its color, kept on one line."""
    return (f'<span class="split"><span class="d">D&nbsp;{d}</span>&nbsp;/ '
            f'<span class="r">R&nbsp;{r}</span></span>')


def seats_word(n: int) -> str:
    return "seat" if n == 1 else "seats"
