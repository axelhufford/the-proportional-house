"""Generate per-state Open Graph cards (one PNG + one HTML page per state)
for social-share previews.

Reads:
  - public/data/projection.json (per-state projected + actual seats)
  - public/data/results_<cycle>.json, once the election is under way
  - data-pipeline/baseline/ (past cycles, through build_retrospectives)

Writes:
  - public/og-card.png                 — 1200×630 home OG image with the live
                                          national headline (seat shift + splits).
  - public/og/state-{CODE}.png         — 1200×630 OG image, brand chrome.
  - public/state/{code}.html           — a real, indexable static content page:
                                          the state's actual vs. proportional
                                          delegation in readable HTML, with a
                                          link into the interactive map. No
                                          redirect, so search + AI crawlers can
                                          read it.

Run from repo root:
    python data-pipeline/generate_state_og.py

Called from update.py after projection.json is written, so a normal
`npm run pipeline` regenerates all 50 pairs.
"""

from __future__ import annotations

import html
import json
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import build_retrospectives
from static_page import ANALYTICS, BASE_CSS, ICON_LINKS, TABLE_CSS, footer, header, seats_word, split

# NOTE: resvg_py (a binary wheel for SVG→PNG) is imported lazily inside main(),
# not here. It's in requirements.txt so CI re-renders the cards on every deploy,
# but importing it lazily means a missing/broken wheel only skips the PNGs — the
# (pure-Python) per-state HTML content pages still regenerate.

REPO_ROOT = Path(__file__).resolve().parent.parent
PROJECTION_PATH = REPO_ROOT / "public" / "data" / "projection.json"
META_PATH = REPO_ROOT / "public" / "data" / "meta.json"


def frozen_on(meta: dict) -> str | None:
    """Publication date (YYYY-MM-DD, Eastern) of the frozen final projection,
    or None before the election freeze (see data-pipeline/freeze.py). Eastern,
    not UTC: the 2026 projection was published 9:30 PM ET on Nov 2, which is
    already Nov 3 in UTC."""
    election = meta.get("election") or {}
    if election.get("phase", "projection") == "projection":
        return None
    raw = str(meta.get("generated_at", "")).replace("Z", "+00:00")
    try:
        ts = datetime.fromisoformat(raw)
    except ValueError:
        return raw[:10] or None
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    return ts.astimezone(ZoneInfo("America/New_York")).date().isoformat()


def _long_date(iso_day: str) -> str:
    """'2026-11-02' → 'November&nbsp;2, 2026', for use in a sentence."""
    d = date.fromisoformat(iso_day)
    return f"{d:%B}&nbsp;{d.day}, {d.year}"


OG_DIR = REPO_ROOT / "public" / "og"
STATE_HTML_DIR = REPO_ROOT / "public" / "state"
# Home share card. index.html points og:image at /og-card.png, so we overwrite
# that committed file with a freshly-rendered one carrying the live headline.
HOME_OG_PATH = REPO_ROOT / "public" / "og-card.png"
# Share card with no numbers, for every other page (vite.config.ts and
# generate_content_pages.py point at it).
SITE_OG_PATH = REPO_ROOT / "public" / "og-site.png"
# Brand fonts (Source Serif 4 + Inter) shipped with the repo so the cards render
# identically everywhere — matched by family name, independent of the runner's
# installed fonts. See fonts/README.md.
FONTS_DIR = REPO_ROOT / "data-pipeline" / "fonts"

SITE_URL = "https://proportionalhouse.org"

# Refined Capitol logomark, lifted from public/logomark.svg, anchored at
# translate(80, 130) scale(2) which fits 200x200 logical size within the
# 1200x630 card.
LOGOMARK_SVG = """<g transform="translate(60, 95) scale(1.8)">
  <path d="M 100,10 L 103.5,32 L 96.5,32 Z" fill="#1F2E4D"/>
  <rect x="91" y="32" width="18" height="5" fill="#1F2E4D"/>
  <rect x="86" y="37" width="28" height="11" fill="#1F2E4D"/>
  <path d="M 50,132 C 50,82 72,55 100,55 C 128,55 150,82 150,132 Z" fill="#1F2E4D"/>
  <rect x="35" y="132" width="130" height="6" fill="#1F2E4D"/>
  <rect x="25" y="138" width="150" height="8" fill="#1F2E4D"/>
  <rect x="31" y="184" width="8" height="10" fill="#A04848"/>
  <rect x="44" y="181" width="8" height="13" fill="#974856"/>
  <rect x="57" y="178" width="8" height="16" fill="#8E4763"/>
  <rect x="70" y="174" width="8" height="20" fill="#844871"/>
  <rect x="83" y="171" width="8" height="23" fill="#774A80"/>
  <rect x="96" y="168" width="8" height="26" fill="#6B4C8E"/>
  <rect x="109" y="165" width="8" height="29" fill="#5F4F93"/>
  <rect x="122" y="162" width="8" height="32" fill="#535298"/>
  <rect x="135" y="158" width="8" height="36" fill="#475597"/>
  <rect x="148" y="155" width="8" height="39" fill="#3B5892"/>
  <rect x="161" y="152" width="8" height="42" fill="#2F5B8C"/>
  <rect x="20" y="194" width="160" height="6" fill="#1F2E4D"/>
</g>"""


D_BLUE, R_RED, GRAY = "#2166ac", "#B2182B", "#5C5C5A"


def _shift_text(d_gain: int) -> tuple[str, str]:
    """('+3 seats toward Republicans', its color): the same wording and the
    matching party color for either direction."""
    if d_gain == 0:
        return "No shift", GRAY
    n = abs(d_gain)
    party, color = ("Democrats", D_BLUE) if d_gain > 0 else ("Republicans", R_RED)
    return f"+{n} {seats_word(n)} toward {party}", color


def _svg_split(x: int, y: int, size: int, d: int, r: int) -> str:
    return f"""<text x="{x}" y="{y}" font-family="'Inter', -apple-system, sans-serif" font-size="{size}" font-weight="600">
    <tspan fill="{D_BLUE}">D {d}</tspan>
    <tspan fill="{GRAY}" font-weight="400">/</tspan>
    <tspan fill="{R_RED}">R {r}</tspan>
  </text>"""


def build_card_svg(
    state: dict, *, left_label: str = "AS ELECTED 2024", right_label: str = "PROJECTED UNDER PR",
    shift_override: tuple[str, str] | None = None, provisional: bool = False,
) -> str:
    """Return a 1200x630 SVG OG card for a single state.

    The keyword arguments relabel it for election results (see
    build_results_card_svg); the defaults are the projection card."""
    name = state["name"]
    code = state["code"]
    actual = state["actual"]
    projected = state["projected"]
    if shift_override is not None:
        shift_label, shift_color = shift_override
    else:
        shift_label, shift_color = _shift_text(projected["d_seats"] - actual["d_seats"])
        shift_label += " under PR"
    if provisional:
        shift_label += " (provisional)"

    # Layout: logomark on left, content on right.
    # Right column starts at x ≈ 480, runs to ≈ 1140 (660px wide).
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F4EDE0"/>
  {LOGOMARK_SVG}
  <text x="500" y="200" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="64" font-weight="500" fill="#1F2E4D" letter-spacing="-0.01em">{name}</text>
  <text x="500" y="240" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="22" font-style="italic" fill="{GRAY}">{state['seats']} House {seats_word(state['seats'])} under proportional representation (PR)</text>

  <text x="500" y="318" font-family="'Inter', -apple-system, sans-serif" font-size="22" letter-spacing="1" fill="{GRAY}">{left_label}</text>
  {_svg_split(500, 370, 48, actual['d_seats'], actual['r_seats'])}

  <text x="820" y="318" font-family="'Inter', -apple-system, sans-serif" font-size="22" letter-spacing="1" fill="{GRAY}">{right_label}</text>
  {_svg_split(820, 370, 48, projected['d_seats'], projected['r_seats'])}

  <text x="500" y="450" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="28" font-style="italic" fill="{shift_color}">{shift_label}</text>

  <text x="500" y="555" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="20" fill="#1F2E4D">The Proportional House</text>
  <text x="500" y="585" font-family="'Inter', -apple-system, sans-serif" font-size="18" fill="{GRAY}">proportionalhouse.org/state/{code.lower()}</text>
</svg>"""


def build_home_card_svg(national: dict, meta: dict) -> str:
    """Return the 1200x630 home OG card carrying the live national headline.

    Mirrors build_card_svg's frame/colors but shows the national finding:
    the seat shift under PR, plus the as-elected-2024 and Projected-under-PR
    splits and the current polling margin.

    The card's numbers stay on the 2024 election result — the same basis the
    projection is compared against — so the card can't disagree with the
    headline. Today's live chamber (with vacancies) is a site/API figure, not
    something a static social card should carry.
    """
    actual = national["actual"]
    projected = national["projected"]
    headline, headline_color = _shift_text(projected["d_seats"] - actual["d_seats"])

    margin = meta.get("generic_ballot_margin", 0.0)
    polling = f"D+{margin:.1f}" if margin >= 0 else f"R+{abs(margin):.1f}"
    average = "the final polls" if frozen_on(meta) else "today’s polls"
    return _home_card(
        headline, headline_color, f"under PR in {average} ({polling}), compared with 2024",
        "AS ELECTED 2024", actual, "PROJECTED UNDER PR", projected,
    )


def _home_card(headline: str, headline_color: str, subline: str,
               left_label: str, left: dict, right_label: str, right: dict) -> str:
    """The home card's frame: headline, italic subline, two labeled D/R splits.
    src/lib/shareNational.ts draws the "Save as image" card the same way."""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F4EDE0"/>
  {LOGOMARK_SVG}
  <text x="500" y="150" font-family="'Inter', -apple-system, sans-serif" font-size="16" letter-spacing="3" fill="{GRAY}">THE PROPORTIONAL HOUSE</text>
  <text x="500" y="218" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="46" font-weight="600" fill="{headline_color}" letter-spacing="-0.01em">{headline}</text>
  <text x="500" y="258" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="22" font-style="italic" fill="{GRAY}">{subline}</text>

  <text x="500" y="343" font-family="'Inter', -apple-system, sans-serif" font-size="20" letter-spacing="1" fill="{GRAY}">{left_label}</text>
  {_svg_split(500, 393, 42, left['d_seats'], left['r_seats'])}

  <text x="820" y="343" font-family="'Inter', -apple-system, sans-serif" font-size="20" letter-spacing="1" fill="{GRAY}">{right_label}</text>
  {_svg_split(820, 393, 42, right['d_seats'], right['r_seats'])}

  <text x="500" y="555" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="20" fill="#1F2E4D">The Proportional House</text>
  <text x="500" y="585" font-family="'Inter', -apple-system, sans-serif" font-size="18" fill="{GRAY}">proportionalhouse.org</text>
</svg>"""


def build_site_card_svg() -> str:
    """The card for pages that aren't about the current House numbers (Senate,
    circuits, Electoral College, retrospectives…): the site's name, no figures."""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F4EDE0"/>
  {LOGOMARK_SVG}
  <text x="500" y="295" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="56" font-weight="500" fill="#1F2E4D" letter-spacing="-0.01em">The Proportional House</text>
  <text x="500" y="345" font-family="'Source Serif 4', 'Times New Roman', Georgia, serif" font-size="25" font-style="italic" fill="{GRAY}">Mapping the U.S. House under proportional representation</text>
  <text x="500" y="585" font-family="'Inter', -apple-system, sans-serif" font-size="18" fill="{GRAY}">proportionalhouse.org</text>
</svg>"""


def _uncalled_phrase(n: int) -> str:
    return f"{n} {'race' if n == 1 else 'races'} not yet called"


def build_results_card_svg(state: dict, result: dict, cycle: int) -> str:
    """A state's OG card once it has votes counted: races called vs. PR of the
    vote counted. No shift is claimed while a race is uncalled, or when a seat
    went to neither major party (the two splits then don't cover the same seats)."""
    ae, pr = result["as_elected"], result["under_pr"]
    certified = result["status"] == "certified"
    uncalled, other = ae["uncalled_seats"], ae["other_seats"]
    shift = None
    if uncalled:
        shift = (_uncalled_phrase(uncalled), GRAY)
    elif other:
        shift = (f"{other} {seats_word(other)} won by neither major party", GRAY)
    return build_card_svg(
        {**state, "actual": {"d_seats": ae["d_seats"], "r_seats": ae["r_seats"]}, "projected": pr},
        left_label=f"AS ELECTED {cycle}" if uncalled == 0 else f"CALLED SO FAR, {cycle}",
        right_label=f"UNDER PR · {cycle} VOTE" if uncalled == 0 else f"UNDER PR · {cycle} COUNT",
        shift_override=shift, provisional=not certified and uncalled == 0,
    )


def build_results_home_card_svg(results: dict) -> str:
    """The home OG card once votes are counted. The headline seat shift appears
    only when every race is called and every state is reporting."""
    meta, nat = results["meta"], results["national"]
    cycle = meta["cycle"]
    ae, pr = nat["as_elected"], nat["under_pr"]
    complete = meta["all_called"] and pr["pending_seats"] == 0
    status = "certified" if meta["all_certified"] else "provisional"
    reporting = sum(1 for s in results["states"] if s.get("under_pr"))
    if complete:
        if ae["other_seats"]:
            headline, color = f"{cycle} House under PR", "#1F2E4D"
        else:
            headline, color = _shift_text(pr["d_seats"] - ae["d_seats"])
        sub = f"under PR, compared with the seats won in {cycle} ({status})"
    else:
        headline, color = f"{cycle} results: counting", "#1F2E4D"
        sub = f"{meta['seats_called']} of 435 races called · {reporting} of 50 states reporting"
    return _home_card(
        headline, color, sub,
        f"AS ELECTED {cycle}" if meta["all_called"] else f"CALLED SO FAR, {cycle}", ae,
        f"UNDER PR · {cycle} VOTE" if complete else f"UNDER PR · {cycle} COUNT", pr,
    )


def _two_party(tp: dict) -> str:
    """'D 60.7% / R 39.3%' — R is 100 minus the rounded D so the pair always
    sums to 100.0 (rounding each share separately can show 100.1%)."""
    d = round(tp["d_share"] * 100, 1)
    return f"D&nbsp;{d:.1f}% / R&nbsp;{100 - d:.1f}%"


def _other_seats(ae: dict) -> str:
    return f" &middot; {ae['other_seats']}&nbsp;other" if ae.get("other_seats") else ""


def _eastern_day(iso: str) -> str:
    """'2026-11-21T14:04:23Z' → 'Nov&nbsp;21, 2026' (Eastern), or '' if unparseable."""
    try:
        ts = datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
    except ValueError:
        return ""
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    d = ts.astimezone(ZoneInfo("America/New_York"))
    return f"{d:%b}&nbsp;{d.day}, {d.year}"


def _one_seat_winner(s: dict) -> str:
    """Who holds a one-seat state's seat: 'a Democrat', 'a Republican', …"""
    if s["d_seats"]:
        return "a Democrat"
    return "a Republican" if s["r_seats"] else "a candidate from neither major party"


def build_votes_html(name: str, result: dict | None, cycle: int | None) -> str:
    """One paragraph with the raw 2026 vote counts behind the PR allocation,
    with its reporting level and source. '' when the counts aren't there."""
    votes = (result or {}).get("votes")
    if not votes or not result.get("under_pr"):
        return ""
    certified = result.get("status") == "certified"
    parts = [f"Democrats&nbsp;{votes['d']:,}", f"Republicans&nbsp;{votes['r']:,}"]
    if votes.get("other"):
        parts.append(f"other&nbsp;candidates&nbsp;{votes['other']:,}")
    reporting = []
    if result.get("reporting_pct") is not None and not certified:
        reporting.append(f"{result['reporting_pct']:g}% of the expected vote reported")
    as_of = _eastern_day(result.get("as_of", ""))
    if as_of:
        reporting.append(f"as of {as_of}")
    source = result.get("reporting_source")
    url = result.get("source_url") or ""
    # certify.py clears reporting_source, so a certified state's credit comes
    # from its status: source_url is then the state's own certified results.
    if certified:
        credit = "official state results"
    elif source == "AP" and "nbcnews.com" in url:
        credit = "Associated Press count, published by NBC News"
    else:
        credit = f"{html.escape(source)} count" if source else ""
    if credit and url:
        credit = f'<a href="{html.escape(url, quote=True)}">{credit}</a>'
    elif certified:
        credit = ""
    inner = " ".join(reporting)
    if credit:
        inner = f"{inner}; {credit}" if inner else credit
    tail = f" ({inner})" if inner else ""
    uncalled = (result.get("as_elected") or {}).get("uncalled_seats")
    progress = "" if certified else ", counted so far" if uncalled else " (provisional)"
    label = f"{cycle} House votes in {name}{progress}"
    note = f" {html.escape(result['note'])}" if result.get("note") else ""
    return f'  <p class="votes">{label}: {"&nbsp;&middot; ".join(parts)}{tail}.{note}</p>\n'


# Past results that look wrong without an explanation, shown under the table.
# Votes are first choices, from baseline/1976-2024-house.tab.
HISTORY_NOTES = {
    "Alaska": (
        "In 2022, Democrat Mary Peltola won the ranked-choice count. She had the most first choices "
        "(128,553), but the two Republicans together had slightly more (129,379), so this method gives "
        "the seat to a Republican."
    ),
}


def build_history_html(
    name: str, history: list[dict] | None, result: dict | None, cycle: int | None,
) -> str:
    """The state's House delegation election by election — two-party vote, seats
    as elected, seats under PR — newest first, 2026 included once it reports.
    Every number comes straight from results_<cycle>.json / build_retrospectives.

    &dagger; marks races without both a Democrat and a Republican. The footnote
    says their votes count as cast, except where the 2024 baseline replaced them."""
    dagger = "<sup>&dagger;</sup>"
    rows: list[str] = []
    marked: list[str] = []  # "7 in 2022", newest first
    exception = ""
    counted_as_cast = False  # some marked race kept its own votes
    if result and result.get("under_pr") and result.get("two_party_share"):
        ae, upr, tp = result["as_elected"], result["under_pr"], result["two_party_share"]
        word = "certified" if result.get("status") == "certified" else "provisional"
        elected = split(ae["d_seats"], ae["r_seats"]) + _other_seats(ae)
        n = result.get("uncontested_district_count") or 0
        if n:
            marked.append(f"{n} in {cycle}")
            counted_as_cast = True
        if ae.get("uncalled_seats"):
            elected += f' <span class="mut">+{ae["uncalled_seats"]}&nbsp;uncalled</span>'
        rows.append(
            f'      <tr><th scope="row">{cycle}{dagger if n else ""} <span class="mut">({word})</span></th>'
            f'<td>{_two_party(tp)}</td>'
            f'<td>{elected}</td><td>{split(upr["d_seats"], upr["r_seats"])}</td></tr>'
        )
    for h in sorted(history or [], key=lambda h: -int(h["year"])):
        n = h.get("single_party_race_count") or 0
        replaced = h.get("imputed_district_count") or 0
        mark = dagger if n else ""
        if n:
            marked.append(f"{n} in {h['year']}")
            counted_as_cast = counted_as_cast or n > replaced
        if n and replaced:
            where = ("that district" if n == 1 else "those districts") if replaced >= n else f"{replaced} of those districts"
            exception = (f", except in {h['year']}, when the House vote in {where} was replaced "
                         f"with the presidential vote there")
        tp, act, pr = h["two_party_share"], h["actual"], h["projected_pr"]
        rows.append(
            f'      <tr><th scope="row">{h["year"]}{mark}</th>'
            f'<td>{_two_party(tp)}</td>'
            f'<td>{split(act["d_seats"], act["r_seats"])}</td>'
            f'<td>{split(pr["d_seats"], pr["r_seats"])}</td></tr>'
        )
    if not rows:
        return ""
    footnote = ""
    if marked:
        varies = "of the state’s vote and can make one year look very different from the next."
        if not counted_as_cast:
            effect = "."
        elif exception:
            effect = f". Counting a one-party race as cast raises that party’s share {varies}"
        else:
            effect = f", which raises that party’s share {varies}"
        footnote = (f" {dagger}Races without both a Democrat and a Republican ({', '.join(marked)}). "
                    f"Any votes in them count as cast{exception}{effect}")
    if history and name in HISTORY_NOTES:
        footnote += f" {HISTORY_NOTES[name]}"
    return f"""  <h2>{name} under proportional representation, election by election</h2>
  <table>
    <thead><tr><th scope="col">Election</th><th scope="col">Two-party vote</th><th scope="col">As elected</th><th scope="col">Under PR</th></tr></thead>
    <tbody>
{chr(10).join(rows)}
    </tbody>
  </table>
  <p class="src">Seats under PR are divided in proportion to the statewide Democratic and Republican House
    vote with the Sainte-Lagu&euml; method, a standard formula for turning votes into whole seats. Votes for
    other candidates are not included. Past results: U.S. House Clerk (2024) and the MIT Election Data and
    Science Lab (2016&ndash;2022).{footnote} See the <a href="/retrospective">retrospective map</a> of every
    state, <span class="nowrap">2016&ndash;2024</span>, and the <a href="/methodology">methodology</a>.</p>
"""


def build_html_page(
    state: dict, og_version: str = "", frozen_date: str | None = None,
    result: dict | None = None, cycle: int | None = None,
    history: list[dict] | None = None, all_states: list[tuple[str, str]] | None = None,
    all_called: bool = False,
) -> str:
    """Return the static /state/{code}.html page — a real, indexable content
    page (no redirect) that search + AI crawlers can read, with a link into the
    interactive SPA map.

    og_version, when set, is appended to the og:image URL (?v=...) so social
    platforms re-fetch the regenerated card instead of a stale cached copy.

    frozen_date, when set, is the date the final pre-election projection was
    frozen; the page then says so instead of "updated daily".

    result, when set, is this state's entry in results_<cycle>.json: once it
    has votes counted, the page leads with the results; while pending it notes
    that nothing is reported yet. all_called says every race in the country is
    called, so no page describes the count as still under way."""
    name = state["name"]
    code = state["code"]
    code_lower = code.lower()
    seats = state["seats"]
    actual = state["actual"]
    projected = state["projected"]
    ad, ar = actual["d_seats"], actual["r_seats"]
    pd, pr = projected["d_seats"], projected["r_seats"]
    d_gain = pd - ad
    if d_gain > 0:
        shift = f"a shift of {d_gain} {seats_word(d_gain)} toward Democrats"
    elif d_gain < 0:
        shift = f"a shift of {-d_gain} {seats_word(-d_gain)} toward Republicans"
    else:
        shift = "no net change in the partisan split"
    description = (
        f"{name}’s U.S. House delegation ({seats} {seats_word(seats)}) was elected D {ad} / R {ar} in 2024. "
        f"Under proportional representation it would be D {pd} / R {pr}, {shift}."
    )
    final = f"the final projection of {_long_date(frozen_date)}" if frozen_date else ""
    if result and result.get("under_pr"):
        # The map now shows results; the projection is kept for comparison.
        done = all_called or result["status"] == "certified"
        cadence = "showing " + (f"the {cycle} results" if done else f"{cycle} results as they are counted")
        if final:
            cadence += f" and {final}"
    elif final:
        cadence = f"showing {final}"
    else:
        cadence = "updated daily from current polling"

    def stat(label: str, d: int, r: int, extra: str = "") -> str:
        return (f'    <div class="stat"><div class="lab">{label}</div>\n'
                f'      <div class="val">{split(d, r)}{extra}</div></div>')

    lede_html = (
        f"{name}&rsquo;s {seats}-seat U.S. House delegation was elected\n    {split(ad, ar)} in 2024.\n"
        f"    Allocated in proportion to its projected statewide House vote, it would be\n"
        f"    {split(pd, pr)}, {shift}."
    )
    stats_html = stat("As elected (2024)", ad, ar) + "\n" + stat("Under proportional representation", pd, pr)
    if result and result.get("under_pr"):
        ae, upr = result["as_elected"], result["under_pr"]
        certified = result["status"] == "certified"
        uncalled = ae["uncalled_seats"]
        word = "certified" if certified else "provisional"
        other = _other_seats(ae)
        verb = "called so far" if uncalled else "elected"
        not_called = f", with {_uncalled_phrase(uncalled)}" if uncalled else ""
        vote = ("certified two-party vote" if certified
                else "two-party votes counted so far" if uncalled
                else "provisional two-party vote")
        published = f", published {_long_date(frozen_date)}," if frozen_date else ""
        under = (f"Under proportional representation (PR), with {'the seat' if seats == 1 else 'seats'} "
                 f"allocated in proportion to the {vote},")
        if seats == 1:
            lede_html = (
                f"The {cycle} race for {name}&rsquo;s one U.S. House seat has not been called. " if uncalled else
                f"In {cycle}, {name} elected {_one_seat_winner(ae)} to its one U.S. House seat ({word}). "
            ) + (
                f"{under} it would go to {_one_seat_winner(upr)}. The final projection{published} "
                f"gave it to {_one_seat_winner(projected)}."
            )
        else:
            lede_html = (
                f"In {cycle}, {name} elected {split(ae['d_seats'], ae['r_seats'])}{other} to the U.S. House ({word}). "
                if not uncalled else
                f"{name}&rsquo;s {cycle} U.S. House races ({word}): {split(ae['d_seats'], ae['r_seats'])}{other} "
                f"called so far{not_called}. "
            ) + (
                f"{under} the {seats}-seat delegation would be {split(upr['d_seats'], upr['r_seats'])}. "
                f"The final projection of that proportional split{published} was {split(pd, pr)}."
            )
        stats_html = (
            stat(f"As elected ({cycle})" if uncalled == 0 else f"Called so far ({cycle})",
                 ae["d_seats"], ae["r_seats"], other)
            + "\n"
            + stat(f"Under PR ({cycle} vote)" if uncalled == 0 else f"Under PR ({cycle} votes counted)",
                   upr["d_seats"], upr["r_seats"])
        )
        description = (
            f"{name}’s {cycle} U.S. House results ({word}): D {ae['d_seats']} / R {ae['r_seats']}"
            f"{html.unescape(other)} {verb}{not_called}. Under proportional representation"
            f"{' of the votes counted' if uncalled else ''}: D {upr['d_seats']} / R {upr['r_seats']}."
        ).replace("\u00a0", " ")
    elif result:
        lede_html += f" No {cycle} votes have been reported for {name} yet."

    og_image = f"{SITE_URL}/og/state-{code}.png"
    if og_version:
        og_image += f"?v={og_version}"
    spa_url = f"/?state={code}"
    # Self-canonical keeps each /state/{code} page indexable in its own right
    # (the sitemap lists them for exactly this reason).
    canonical_url = f"{SITE_URL}/state/{code_lower}"
    votes_html = build_votes_html(name, result, cycle)
    history_html = build_history_html(name, history, result, cycle)
    states_html = ""
    if all_states:
        links = "&nbsp;&middot;\n    ".join(
            f"<strong>{n}</strong>" if c == code else f'<a href="/state/{c.lower()}">{n}</a>'
            for c, n in all_states
        )
        states_html = (
            f'  <nav class="states" aria-label="Every state">\n'
            f"  <h2>Every state under proportional representation</h2>\n"
            f"  <p>{links}</p>\n  </nav>\n"
        )
    # Breadcrumb (Home › State) so search results show where the page sits.
    breadcrumb = json.dumps({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "The Proportional House", "item": f"{SITE_URL}/"},
            {"@type": "ListItem", "position": 2, "name": name, "item": canonical_url},
        ],
    }, ensure_ascii=False)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{name} under proportional representation: U.S. House</title>
<meta name="description" content="{description}">
<link rel="canonical" href="{canonical_url}">

<meta property="og:type" content="website">
<meta property="og:site_name" content="The Proportional House">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="{name} under proportional representation">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{canonical_url}">
<meta property="og:image" content="{og_image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{name} under proportional representation">
<meta name="twitter:description" content="{description}">
<meta name="twitter:image" content="{og_image}">

<meta name="theme-color" content="#1F2E4D">
{ICON_LINKS}
<script type="application/ld+json">{breadcrumb}</script>

<style>
{BASE_CSS}
{TABLE_CSS}
  .lede {{ font-size: 1.1rem; color: var(--navy); margin: 0 0 1.5rem; }}
  .stats {{ display: flex; flex-wrap: wrap; gap: .75rem; margin: 0 0 1.5rem; }}
  .stat {{ flex: 1 1 200px; background: #fff; border: 1px solid #e7e5e4; border-radius: .5rem; padding: .85rem 1rem; }}
  .stat .lab {{ font-size: .75rem; letter-spacing: .04em; text-transform: uppercase; color: var(--mut); }}
  .stat .val {{ font-size: 1.5rem; font-weight: 700; margin-top: .15rem; }}
  .votes {{ font-size: .95rem; margin: 0 0 1.5rem; }}
  .src {{ font-size: .82rem; color: var(--mut); margin: .6rem 0 0; }}
  .note {{ font-size: .9rem; color: var(--mut); margin-top: 2rem; }}
  .states p {{ font-size: .85rem; line-height: 1.9; color: var(--mut); margin: 0; }}
  .states a, .states strong {{ white-space: nowrap; }}
  .states strong {{ color: var(--ink); }}
  @media (max-width: 480px) {{ tbody th .mut {{ display: block; }} tbody .mut {{ font-size: .72rem; }} }}
  @media (min-width: 375px) and (max-width: 480px) {{ th, td {{ padding: .45rem .28rem; }} thead th {{ white-space: nowrap; }} }}
  @media (min-width: 390px) and (max-width: 480px) {{ table {{ font-size: .8rem; }} td:nth-child(2) {{ white-space: nowrap; }} }}
</style>
{ANALYTICS}
</head>
<body>
{header()}
<main id="main" tabindex="-1">
  <h1>{name} under proportional representation</h1>
  <p class="lede">{lede_html}</p>
  <div class="stats">
{stats_html}
  </div>
{votes_html}  <p><a class="cta" href="{spa_url}">Explore {name} on the map&nbsp;&rarr;</a></p>
{history_html}  <p class="note">{name} is one of 50 states in an interactive map of the U.S. House under
    proportional representation, {cadence}. See the
    <a href="/rankings">most distorted delegations</a>, the
    <a href="/methodology">methodology and data sources</a> or the
    <a href="/">national map</a>.</p>
{states_html}</main>
{footer()}
</body>
</html>
"""


def main() -> None:
    if not PROJECTION_PATH.exists():
        raise SystemExit(
            f"Missing {PROJECTION_PATH.relative_to(REPO_ROOT)} — run the pipeline first."
        )
    with PROJECTION_PATH.open() as f:
        payload = json.load(f)
    OG_DIR.mkdir(parents=True, exist_ok=True)
    STATE_HTML_DIR.mkdir(parents=True, exist_ok=True)

    # PNG cards need resvg_py (a binary wheel, in requirements.txt). Render them
    # only when it imports so a missing/broken wheel degrades to HTML-only rather
    # than failing the whole deploy; the (pure-Python) HTML pages always write.
    try:
        import resvg_py
    except Exception as e:  # noqa: BLE001 — any import failure → skip PNGs
        resvg_py = None
        print(f"  (note) resvg_py unavailable ({e}); writing HTML pages only, skipping PNG cards.")

    # Render with the repo's bundled brand fonts (matched by family name, so the
    # output is identical on every machine — local + CI). System fonts stay as a
    # last-resort fallback only, so a font-load failure degrades to a readable
    # serif rather than blank text. See fonts/README.md.
    render_kw = {"width": 1200, "height": 630, "font_dirs": [str(FONTS_DIR)]}

    # Cache-buster: the cards are overwritten in place on every deploy, so stamp
    # the og:image URLs with the data date and social platforms re-fetch instead
    # of showing a stale cached image. (index.html's home-card URL is stamped at
    # build time by the og-cache-bust Vite plugin — same date, same effect.)
    #
    # meta.json's date, not projection.json's: after the election freeze the
    # projection's timestamp stops moving, but the cards' wording changed.
    try:
        og_version = str(json.loads(META_PATH.read_text())["generated_at"])[:10]
    except (FileNotFoundError, ValueError, KeyError):
        og_version = str(payload.get("meta", {}).get("generated_at", ""))[:10]
    frozen_date = frozen_on(payload.get("meta", {}))

    # Election results (after the freeze): build_results runs before this
    # builder, so results_<cycle>.json is this run's.
    results = None
    cycle = (payload.get("meta", {}).get("election") or {}).get("cycle")
    results_path = REPO_ROOT / "public" / "data" / f"results_{cycle}.json"
    if frozen_date and cycle and results_path.exists():
        results = json.loads(results_path.read_text())
    result_by_code = {r["code"]: r for r in results["states"]} if results else {}
    any_reporting = any(r.get("under_pr") for r in result_by_code.values())

    # Past cycles per state for each page's election-by-election table, from the
    # builder rather than retrospectives.json: update.py writes that file after
    # this step, so on disk it is still the previous run's. A failure just drops
    # the table — the page still writes.
    history_by_code: dict[str, list[dict]] = {}
    try:
        for year, cyc in build_retrospectives.build_cycles().items():
            for s in cyc["states"]:
                history_by_code.setdefault(s["code"], []).append({**s, "year": year})
    except (OSError, ValueError, KeyError) as e:
        print(f"  (note) past cycles unavailable ({e}); state pages skip the history table.")
    all_states = sorted(((s["code"], s["name"]) for s in payload["states"]), key=lambda cn: cn[1])

    # Home share card (live national headline) → public/og-card.png.
    national = payload.get("national")
    if resvg_py and national:
        home_svg = (
            build_results_home_card_svg(results) if any_reporting
            else build_home_card_svg(national, payload.get("meta", {}))
        )
        HOME_OG_PATH.write_bytes(resvg_py.svg_to_bytes(svg_string=home_svg, **render_kw))
        SITE_OG_PATH.write_bytes(resvg_py.svg_to_bytes(svg_string=build_site_card_svg(), **render_kw))
        print(f"Wrote home OG card to {HOME_OG_PATH.relative_to(REPO_ROOT)}")

    n_html = 0
    n_png = 0
    for state in payload["states"]:
        # HTML content page — always written (pure Python, no resvg).
        result = result_by_code.get(state["code"])
        (STATE_HTML_DIR / f"{state['code'].lower()}.html").write_text(
            build_html_page(
                state, og_version, frozen_date, result, cycle,
                history=history_by_code.get(state["code"]), all_states=all_states,
                all_called=bool(results and results["meta"].get("all_called")),
            ),
            encoding="utf-8", newline="\n",
        )
        n_html += 1
        # PNG share-card — only when resvg is available.
        if resvg_py:
            svg = (
                build_results_card_svg(state, result, cycle) if result and result.get("under_pr")
                else build_card_svg(state)
            )
            png = resvg_py.svg_to_bytes(svg_string=svg, **render_kw)
            (OG_DIR / f"state-{state['code']}.png").write_bytes(png)
            n_png += 1

    print(f"Wrote {n_html} per-state HTML pages to {STATE_HTML_DIR.relative_to(REPO_ROOT)}/")
    if n_png:
        print(f"Wrote {n_png} per-state OG cards to {OG_DIR.relative_to(REPO_ROOT)}/")


if __name__ == "__main__":
    main()
