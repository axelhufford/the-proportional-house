"""Generate static long-form content pages that search + AI crawlers can read
without running JS (the SPA route bodies are JS-only; only their <head> meta is
prerendered). Currently: the Retrospectives article.

Reads:  public/data/retrospectives.json
        public/data/results_<cycle>.json (optional: the comparison with 2026)
Writes: public/retrospectives.html  (Cloudflare serves it at /retrospectives)

Pure Python (no resvg), so it regenerates on every deploy. Called from
update.py after retrospectives.json is built.

Run from repo root:
    python data-pipeline/generate_content_pages.py
"""

from __future__ import annotations

import json
from pathlib import Path
from io_utils import write_text_atomic
from static_page import ANALYTICS, BASE_CSS, ICON_LINKS, TABLE_CSS, footer, header, seats_word, split

REPO_ROOT = Path(__file__).resolve().parent.parent
RETRO_PATH = REPO_ROOT / "public" / "data" / "retrospectives.json"
ELECTION_PATH = REPO_ROOT / "data-pipeline" / "election.json"
OUT_PATH = REPO_ROOT / "public" / "retrospectives.html"
SITE_URL = "https://proportionalhouse.org"


TITLE = "Retrospectives, 2016–2024: House elections under PR"
DESCRIPTION = (
    "How U.S. House seats would have split under proportional representation: 20 more for "
    "Democrats in 2016, and a net shift of two or fewer in 2018–2024."
)
CANONICAL = f"{SITE_URL}/retrospectives"
# The card without figures: the home card shows the latest election's.
OG_IMAGE = f"{SITE_URL}/og-site.png"


def _shift(d_gain: int) -> tuple[str, str]:
    if d_gain > 0:
        return f"+{d_gain} toward Democrats", "d"
    if d_gain < 0:
        return f"+{abs(d_gain)} toward Republicans", "r"
    return "No shift", ""


WORDS = {1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine"}


def _names(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def _largest(cycle: dict, sign: int) -> tuple[int, list[str]]:
    """The largest one-state shift toward Democrats (sign 1) or Republicans
    (sign -1) in a cycle, and the states that had it, in alphabetical order."""
    gains = {s["name"]: sign * (s["projected_pr"]["d_seats"] - s["actual"]["d_seats"]) for s in cycle["states"]}
    top = max(gains.values())
    return top, sorted(n for n, g in gains.items() if g == top)


def _largest_shifts(cycle: dict) -> str:
    """'The largest shifts toward Democrats were three seats each in …. Other
    states moved the other way, led by California with five seats toward
    Republicans.' The same sentences as the 2016 note in src/pages/Home.tsx."""
    d, d_states = _largest(cycle, 1)
    r, r_states = _largest(cycle, -1)
    d_count, r_count = (f"{WORDS.get(n, n)} {seats_word(n)}" for n in (d, r))
    first = (f"The largest shift toward Democrats was {d_count} in {d_states[0]}." if len(d_states) == 1
             else f"The largest shifts toward Democrats were {d_count} each in {_names(d_states)}.")
    each = " each" if len(r_states) > 1 else ""
    return f"{first} Other states moved the other way, led by {_names(r_states)} with {r_count}{each} toward Republicans."


def _latest_results_html(results: dict | None) -> str:
    """One paragraph on the election since the table ends, or '' until every
    race is called and every state is counted."""
    if not results:
        return ""
    meta, nat = results["meta"], results["national"]
    ae, pr = nat["as_elected"], nat["under_pr"]
    if not meta["all_called"] or pr["pending_seats"] or ae["other_seats"]:
        return ""
    cycle, gain = meta["cycle"], pr["d_seats"] - ae["d_seats"]
    shift = (f"a shift of {abs(gain)} {seats_word(abs(gain))} toward {'Democrats' if gain > 0 else 'Republicans'}"
             if gain else "no change")
    status = "" if meta["all_certified"] else " These figures are provisional until every state certifies its results."
    return (
        f"  <h2>The {cycle} election</h2>\n"
        f"  <p>In {cycle}, voters elected {split(ae['d_seats'], ae['r_seats'])}. Under proportional representation the\n"
        f"    same votes give {split(pr['d_seats'], pr['r_seats'])}, {shift}.{status}\n"
        f'    See the <a href="/">{cycle} results</a>.</p>\n\n'
    )


def build_html(retro: dict, results: dict | None = None) -> str:
    series = sorted(retro.get("series", []), key=lambda r: r["year"])

    rows = ""
    for r in series:
        ad, ar = r["actual"]["d_seats"], r["actual"]["r_seats"]
        pd, pr = r["projected_pr"]["d_seats"], r["projected_pr"]["r_seats"]
        label, cls = _shift(r["d_gain"])
        rows += (
            f'    <tr><th scope="row"><a href="/retrospective?year={r["year"]}">{r["year"]}</a></th>'
            f'<td>{split(ad, ar)}</td><td>{split(pd, pr)}</td>'
            f'<td class="{cls}">{label}</td></tr>\n'
        )

    c16 = retro["cycles"]["2016"]
    seats16 = c16["national"]
    d_vote = round(50 + seats16["popular_vote_d_margin"] / 2)
    d_seats = round(100 * seats16["actual"]["d_seats"] / seats16["seats"])

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{TITLE}</title>
<meta name="description" content="{DESCRIPTION}">
<link rel="canonical" href="{CANONICAL}">

<meta property="og:type" content="article">
<meta property="og:site_name" content="The Proportional House">
<meta property="og:title" content="Retrospectives, 2016–2024: U.S. House elections under proportional representation">
<meta property="og:description" content="{DESCRIPTION}">
<meta property="og:url" content="{CANONICAL}">
<meta property="og:image" content="{OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Retrospectives, 2016–2024: U.S. House elections under proportional representation">
<meta name="twitter:description" content="{DESCRIPTION}">
<meta name="twitter:image" content="{OG_IMAGE}">

<meta name="theme-color" content="#1F2E4D">
{ICON_LINKS}

<style>
{BASE_CSS}
{TABLE_CSS}
  p {{ margin: 0 0 1rem; }}
  table {{ margin: 1rem 0 1.5rem; }}
  @media (max-width: 400px) {{ table {{ font-size: .78rem; }} th, td {{ padding: .45rem .25rem; }} }}
  @media (min-width: 375px) and (max-width: 480px) {{ th:nth-child(3), td:nth-child(3) {{ padding-left: .6rem; }} }}
  .note {{ font-size: .9rem; color: var(--mut); margin-top: 2rem; }}
</style>
{ANALYTICS}
</head>
<body>
{header()}
<main id="main" tabindex="-1">
  <h1>How proportional representation would have changed the U.S.&nbsp;House, 2016&ndash;2024</h1>

  <p>For each U.S. House election from 2016 to 2024, this page takes the <strong>actual statewide
    vote</strong> and asks how the seats would have split if every state had divided its seats
    <strong>in proportion to it</strong>, using the Sainte-Lagu&euml; method (a standard formula for turning
    votes into whole seats). No polling or projection is involved. The last column shows the
    net change in seats nationwide under proportional representation, and which party gains.</p>

  <table>
    <thead><tr><th scope="col">Election</th><th scope="col">As elected</th><th scope="col">Under PR</th><th scope="col">Shift under PR</th></tr></thead>
    <tbody>
{rows}    </tbody>
  </table>

  <p>In four of these five elections the shift is two seats or fewer. The exception is <strong>2016</strong>.</p>

  <h2>Why 2016 is the exception</h2>
  <p>In 2016, Democrats won about {d_vote}% of the two-party House vote but {d_seats}% of the seats: {seats16["actual"]["d_seats"]}
    of {seats16["seats"]}. Under proportional representation they would have won {seats16["projected_pr"]["d_seats"]}.
    {_largest_shifts(c16)}</p>
  <p>District lines are only part of the explanation. Democratic voters are concentrated in cities, so the
    party wins some districts by very large margins. Some races also had only one major party on the
    ballot. Pennsylvania&rsquo;s map was struck down and redrawn before the 2018 election.</p>

  <h2>After 2016</h2>
  <p>From 2018 to 2024, shifts toward each party in different states nearly canceled out, and the
    proportional result was within two seats of the actual one each time. Some states
    still shifted by more than that in 2024. {_largest_shifts(retro["cycles"]["2024"])}</p>

{_latest_results_html(results)}  <p><a class="cta" href="/retrospective">Open the retrospective map&nbsp;&rarr;</a></p>

  <p class="note">Vote totals for 2016&ndash;2022 come from the MIT Election Data and Science Lab (U.S. House
    <span class="nowrap">1976&ndash;2024</span>); those for 2024 come from the U.S. House Clerk. In three 2024 districts (LA-4, WA-4
    and WA-9) the presidential vote stands in for the House vote. See the <a href="/methodology#retrospectives">methodology</a>, the
    <a href="/rankings">most distorted delegations</a>, or the <a href="/">national map</a>. Data is
    CC&nbsp;BY&nbsp;4.0; cite as &ldquo;The Proportional House (proportionalhouse.org), accessed [date].&rdquo;</p>
</main>
{footer()}
</body>
</html>
"""


def main() -> None:
    if not RETRO_PATH.exists():
        print(f"  (skip) {RETRO_PATH.relative_to(REPO_ROOT)} not found — retrospectives page not written.")
        return
    retro = json.loads(RETRO_PATH.read_text())
    cycle = json.loads(ELECTION_PATH.read_text())["cycle"]
    results_path = RETRO_PATH.with_name(f"results_{cycle}.json")
    results = json.loads(results_path.read_text()) if results_path.exists() else None
    write_text_atomic(OUT_PATH, build_html(retro, results))
    print(f"Wrote {OUT_PATH.relative_to(REPO_ROOT)} ({len(retro.get('series', []))} cycles).")


if __name__ == "__main__":
    main()
