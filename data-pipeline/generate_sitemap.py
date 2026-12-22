"""Generate public/sitemap.xml for search-engine discovery.

Lists every URL the site exposes:
  - /                       (home)
  - /rankings               (rankings leaderboards)
  - /retrospective          (interactive retrospective view)
  - /retrospectives         (static long-form write-up)
  - /methodology            (methodology page)
  - /about                  (about + FAQ)
  - /electoral-college      (companion experiment)
  - /senate                 (companion experiment)
  - /circuits               (companion experiment)
  - /state/{code_lower}     (one per state, 50 total — matches the static
                             HTML pages emitted by generate_state_og.py)

Keep the fixed-route list here in sync with ROUTE_META in src/lib/routeMeta.ts
(the per-route prerender source) so crawlers can discover every page.

`<lastmod>` is per-route, not one date for the whole file.

While the projection is updated daily, the pages that show it (the map, the
rankings, the per-state pages) get the pipeline's `generated_at` date from
public/data/meta.json. Once it is frozen for an election they change only when
results do, so they get the date of their own latest results, or of the last
change to the code that writes them if that is later. The other pages always
get the commit date of the sources that produce them.

Stamping today's date on all 60 URLs daily, which is what this used to do, is
the textbook way to get lastmod ignored altogether: Google treats the signal as
unreliable when a whole sitemap claims to change every day, and then the dates
on the pages that genuinely DO change stop being believed either.

The sitemap is regenerated automatically as part of `npm run pipeline`
(update.py calls main() here right after generate_state_og).

Run standalone:
    python data-pipeline/generate_sitemap.py
"""

from __future__ import annotations

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from io_utils import write_text_atomic

REPO_ROOT = Path(__file__).resolve().parent.parent
PROJECTION_PATH = REPO_ROOT / "public" / "data" / "projection.json"
META_PATH = REPO_ROOT / "public" / "data" / "meta.json"
SITEMAP_PATH = REPO_ROOT / "public" / "sitemap.xml"

# Update this when the custom domain is wired up. The sitemap MUST advertise
# the canonical hostname or Google will see two competing copies. See
# generate_state_og.SITE_URL — keep these in sync.
SITE_URL = "https://proportionalhouse.org"

# Fixed (non-state) routes as (path, priority, changefreq before the freeze;
# "daily" becomes "monthly" after it). Keep in sync with
# ROUTE_META in src/lib/routeMeta.ts (the prerender source) plus the static
# /retrospectives write-up. Listing every page here is what lets search engines
# and AI crawlers discover the companion experiments, which aren't in the nav.
FIXED_ROUTES: list[tuple[str, str, str]] = [
    ("/", "1.0", "daily"),                # homepage — refreshes each pipeline run
    ("/rankings", "0.9", "monthly"),      # the latest election's results
    ("/retrospective", "0.8", "monthly"),  # interactive: PR over 2016–2024 actuals
    ("/retrospectives", "0.8", "monthly"),  # static long-form write-up
    ("/methodology", "0.7", "monthly"),   # stable
    ("/about", "0.5", "monthly"),         # very stable
    ("/electoral-college", "0.6", "monthly"),  # companion experiment
    ("/senate", "0.6", "monthly"),        # companion experiment
    ("/circuits", "0.6", "monthly"),      # companion experiment
]

# Real routes deliberately left out of the sitemap because they are served
# with `X-Robots-Tag: noindex` (see public/_headers). /sandbox is an
# interactive build-your-own tool with no stable content of its own, and
# Google filed it under "Crawled - currently not indexed"; listing it here
# would only ask crawlers to spend time on a page we tell them not to index.
NOINDEX_ROUTES = {"/sandbox"}

# Pages that show the projection, and so change daily until it is frozen.
DAILY_ROUTES = {"/"}

# Pages that show this election's results: their lastmod is at least the date of
# the latest results (one state's, for a state page).
RESULTS_ROUTES = {"/", "/rankings", "/retrospectives"}

# The sources whose last commit is that page's real
# lastmod. A page is its component plus the dataset it renders; when either
# changes, the page changed.
ROUTE_SOURCES: dict[str, tuple[str, ...]] = {
    "/": ("src/pages/Home.tsx", "src/components/ResultsHero.tsx"),
    "/rankings": ("src/pages/Rankings.tsx", "src/lib/rankings.ts", "src/components/StateTable.tsx"),
    # Not retrospectives.json: the weekly snapshot commits it with a new
    # timestamp whether or not anything in it changed.
    "/retrospective": ("src/pages/Home.tsx", "data-pipeline/build_retrospectives.py"),
    "/retrospectives": ("data-pipeline/generate_content_pages.py",
                        "data-pipeline/build_retrospectives.py",
                        "data-pipeline/static_page.py"),
    "/methodology": ("src/pages/Methodology.tsx",),
    "/about": ("src/pages/About.tsx",),
    "/electoral-college": ("src/pages/ElectoralCollege.tsx",
                           "public/data/electoral_college.json"),
    "/senate": ("src/pages/Senate.tsx", "public/data/senate.json"),
    "/circuits": ("src/pages/Circuits.tsx", "public/data/circuits.json"),
}
STATE_PAGE_SOURCES = ("data-pipeline/generate_state_og.py", "data-pipeline/static_page.py")


def _lastmod() -> str:
    """The pipeline's own date: the latest any page can claim to have changed.

    Sitemap protocol allows date-only or full RFC-3339; we use date-only so
    Google's cache check is simpler and we don't trip "too-frequent updates"
    heuristics from minute-granular changes.
    """
    try:
        with META_PATH.open() as f:
            meta = json.load(f)
        ts = meta.get("generated_at")
        if ts:
            # Parse and re-emit as YYYY-MM-DD; tolerate trailing 'Z'.
            return datetime.fromisoformat(ts.replace("Z", "+00:00")).date().isoformat()
    except (FileNotFoundError, ValueError, KeyError):
        pass
    return datetime.now(timezone.utc).date().isoformat()


def _git_lastmod(paths: tuple[str, ...]) -> str | None:
    """Commit date (YYYY-MM-DD) of the newest commit touching any of `paths`.

    Returns None when git can't answer — no repo, git missing, or a shallow
    clone deep enough only for HEAD. Callers fall back to the pipeline date,
    which is what this module did for every URL before.
    """
    existing = [p for p in paths if (REPO_ROOT / p).exists()]
    if not existing:
        return None
    try:
        out = subprocess.run(
            ["git", "log", "-1", "--format=%cs", "--", *existing],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            timeout=10,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    date = out.stdout.strip()
    # Sanity-check the shape rather than trusting whatever git printed.
    try:
        datetime.strptime(date, "%Y-%m-%d")
    except ValueError:
        return None
    return date


def _results_dates() -> tuple[str | None, dict[str, str]]:
    """(latest, by state code) Eastern dates of this election's results, or
    (None, {}) while the projection is still updated daily."""
    try:
        election = json.loads(META_PATH.read_text()).get("election") or {}
        if election.get("phase", "projection") == "projection":
            return None, {}
        path = META_PATH.with_name(f"results_{election['cycle']}.json")
        states = json.loads(path.read_text())["states"] if path.exists() else []
        by_state = {s["code"]: _eastern(s["as_of"]) for s in states if s.get("as_of")}
        published = (election.get("final_projection") or {}).get("generated_at")
        latest = max([*by_state.values(), *([_eastern(published)] if published else [])], default=None)
        return latest, by_state
    except (FileNotFoundError, ValueError, KeyError):
        return None, {}


def _eastern(iso: str) -> str:
    ts = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    return ts.astimezone(ZoneInfo("America/New_York")).date().isoformat()


def _changed(sources: tuple[str, ...], results_date: str | None, pipeline_date: str) -> str:
    """The later of the sources' last commit and the results date, never later
    than the data build the page ships with."""
    dates = [d for d in (_git_lastmod(sources), results_date) if d]
    return min(max(dates, default=pipeline_date), pipeline_date)


def _route_lastmod(path: str, pipeline_date: str, results_date: str | None = None) -> str:
    """The honest lastmod for one fixed route. `results_date` is None until the
    projection is frozen."""
    if path in DAILY_ROUTES and results_date is None:
        return pipeline_date
    sources = ROUTE_SOURCES.get(path)
    if not sources:
        return pipeline_date
    return _changed(sources, results_date if path in RESULTS_ROUTES else None, pipeline_date)


def _url_entry(loc: str, lastmod: str, priority: str, changefreq: str) -> str:
    return (
        "  <url>\n"
        f"    <loc>{loc}</loc>\n"
        f"    <lastmod>{lastmod}</lastmod>\n"
        f"    <changefreq>{changefreq}</changefreq>\n"
        f"    <priority>{priority}</priority>\n"
        "  </url>\n"
    )


def build_sitemap(state_codes: list[str]) -> str:
    lastmod = _lastmod()
    results_date, state_dates = _results_dates()
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>\n',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n',
    ]
    # Fixed (non-state) routes.
    for path, priority, changefreq in FIXED_ROUTES:
        loc = f"{SITE_URL}/" if path == "/" else f"{SITE_URL}{path}"
        if results_date:
            changefreq = "monthly"
        parts.append(_url_entry(loc, _route_lastmod(path, lastmod, results_date), priority, changefreq))
    # Per-state pages — these mirror the static HTML pages in /state/.
    for code in state_codes:
        changed, freq = lastmod, "daily"
        if results_date:
            changed, freq = _changed(STATE_PAGE_SOURCES, state_dates.get(code), lastmod), "monthly"
        parts.append(_url_entry(f"{SITE_URL}/state/{code.lower()}", changed, "0.8", freq))
    parts.append("</urlset>\n")
    return "".join(parts)


def main() -> None:
    if not PROJECTION_PATH.exists():
        raise SystemExit(
            f"Missing {PROJECTION_PATH.relative_to(REPO_ROOT)} — run the pipeline first."
        )
    with PROJECTION_PATH.open() as f:
        payload = json.load(f)
    state_codes = sorted(s["code"] for s in payload["states"])
    sitemap = build_sitemap(state_codes)
    write_text_atomic(SITEMAP_PATH, sitemap)
    # len(FIXED_ROUTES) fixed routes + one per state.
    print(
        f"Wrote sitemap with {len(state_codes) + len(FIXED_ROUTES)} URLs to "
        f"{SITEMAP_PATH.relative_to(REPO_ROOT)}"
    )


if __name__ == "__main__":
    main()
