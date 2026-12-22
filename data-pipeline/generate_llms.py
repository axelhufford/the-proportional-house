"""Regenerate public/llms.txt with the latest results and projection numbers.

Runs at the end of update.py (generate_state_og pattern), so AI crawlers
reading llms.txt see live numbers instead of only static descriptions. The
static sections below are the file's single source of truth — public/llms.txt
is generated; edit the template here, not the output.

    python data-pipeline/generate_llms.py
"""

from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from io_utils import write_text_atomic

REPO_ROOT = Path(__file__).resolve().parent.parent
PROJECTION_PATH = REPO_ROOT / "public" / "data" / "projection.json"
COMPOSITION_PATH = REPO_ROOT / "public" / "data" / "house_composition.json"
OUT_PATH = REPO_ROOT / "public" / "llms.txt"


def _fmt_margin(m: float) -> str:
    if abs(m) < 0.05:
        return "Tie"
    return f"D+{m:.1f}" if m >= 0 else f"R+{abs(m):.1f}"


def _day(iso: str) -> str:
    """'2026-11-03T02:30:54Z' → 'Nov 2, 2026', the Eastern date the site uses."""
    try:
        ts = datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
    except ValueError:
        return str(iso)[:10]
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    d: date = ts.astimezone(ZoneInfo("America/New_York")).date()
    return f"{d:%b} {d.day}, {d.year}"


def _count(n: int, noun: str) -> str:
    return f"{n} {noun}{'' if n == 1 else 's'}"


def _ordinal(n: int) -> str:
    suffix = "th" if 11 <= n % 100 <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def _swing(pts: float) -> str:
    return "no swing" if abs(pts) < 0.05 else f"a swing of {abs(pts):.1f} pts toward {'D' if pts > 0 else 'R'}"


def build_results_section(r: dict) -> str | None:
    """Election results, once any state has votes counted (build_results.py)."""
    reporting = [s for s in r["states"] if s.get("under_pr")]
    if not reporting:
        return None
    meta, nat = r["meta"], r["national"]
    certified = meta["all_certified"]
    ae, pr = nat["as_elected"], nat["under_pr"]
    other = f" / other {ae['other_seats']}" if ae["other_seats"] else ""
    elected = f"D {ae['d_seats']} / R {ae['r_seats']}{other}"
    n_certified = meta["status_counts"]["certified"]
    detail = ("certified by all 50 states" if certified else
              f"provisional: {n_certified} of 50 states certified")
    as_of = f"; latest update {_day(meta['as_of'])}" if meta.get("as_of") else ""
    basis = ("the certified vote" if certified else "the vote" if meta["all_called"] else
             f"the votes counted so far, in {_count(len(reporting), 'state')}")
    lines = [
        f"## {meta['cycle']} election results ({detail}{as_of})",
        f"- As elected: {elected}." if meta["all_called"] else
        f"- Races called so far: {meta['seats_called']} of 435 ({elected}).",
        f"- Proportional allocation of {basis}: D {pr['d_seats']} / R {pr['r_seats']}"
        + (f", with {_count(pr['pending_seats'], 'seat')} in states not yet reporting." if pr["pending_seats"] else "."),
    ]
    if nat.get("two_party_d_margin_points") is not None:
        lines.append(f"- {'Two-party House vote' if meta['all_called'] else 'Two-party House vote counted so far'}: {_fmt_margin(nat['two_party_d_margin_points'])}.")
    if not certified:
        waiting = [s["name"] for s in r["states"] if s["status"] != "certified"]
        lines.append(
            f"- Not yet certified, and may still change: {', '.join(waiting)}." if len(waiting) <= 10 else
            f"- {n_certified} of 50 states {'has' if n_certified == 1 else 'have'} certified; the others' figures may still change."
        )
    lines.append(f"- Machine-readable: https://proportionalhouse.org/data/results_{meta['cycle']}.json")
    return "\n".join(lines)


def build_current_section(p: dict, composition: dict | None = None) -> str:
    meta = p["meta"]
    nat = p["national"]
    day = _day(meta["generated_at"])
    election = meta.get("election") or {}
    # After the election freeze this is the final pre-election projection,
    # republished unchanged — never "current" (see data-pipeline/freeze.py).
    frozen = election.get("phase", "projection") != "projection"
    heading = (
        f"## Final {election.get('cycle', 2026)} projection (published {day}, before any votes were counted)"
        if frozen
        else f"## Current projection (updated {day})"
    )
    lines = [
        heading,
        # The parenthetical is the 2024 ELECTION RESULT, which is what the
        # projection is compared against. Labeling it "today" (as this line used
        # to) is wrong once anyone resigns — the live chamber gets its own line
        # below so an AI crawler quoting either one quotes it accurately.
        f"- Projected House under PR: D {nat['projected']['d_seats']} / R {nat['projected']['r_seats']} "
        f"(as elected in 2024: D {nat['actual']['d_seats']} / R {nat['actual']['r_seats']}).",
        f"- {'Final generic-ballot' if frozen else 'Generic-ballot'} average: "
        f"{_fmt_margin(meta['generic_ballot_margin'])} "
        f"({_swing(meta['swing'])} from the 2024 House vote).",
    ]
    if composition:
        c = composition["national"]
        parts = [f"D {c['d_seats']}", f"R {c['r_seats']}"]
        if c.get("other_seats"):
            parts.append(f"{c['other_seats']} other")
        if c.get("vacant"):
            parts.append(f"{c['vacant']} vacant")
        congress = composition["meta"].get("congress")
        which = f"{_ordinal(congress)} Congress, " if congress else ""
        lines.append(
            f"- House membership as of {composition['meta']['publish_date']} "
            f"({which}Clerk of the House): {', '.join(parts)}. "
            f"The projection is compared with the 2024 election result above, "
            f"not this figure, which moves with vacancies and special elections."
        )
    unc = meta.get("uncertainty")
    if unc:
        lines.append(
            f"- Range for a polling miss of the historical ±{unc['epsilon_points']} points: "
            f"D {unc['d_seats_low']}–{unc['d_seats_high']} seats."
        )
    majority = meta.get("majority")
    if majority:
        lines.append(
            f"- In this projection, control of a proportional House changes hands at a national "
            f"House vote of {_fmt_margin(majority['tipping_margin'])}."
        )
    flips = meta.get("closest_flips")
    if flips and not frozen:  # the national margin no longer moves once frozen
        nearest = flips[0]
        toward = "Democrats" if nearest["direction"] == "D" else "Republicans"
        lines.append(
            f"- Closest seat to flip: {nearest['name']}, toward {toward} if the margin "
            f"moves {nearest['margin_delta']:.1f} more points that way."
        )
    lines.append(
        "- Machine-readable: https://proportionalhouse.org/api/v1/projection.json"
    )
    return "\n".join(lines)


TEMPLATE = """# The Proportional House

> The Proportional House (proportionalhouse.org) is a non-partisan visualization of how
> the U.S. House of Representatives would look under proportional representation (PR)
> instead of today's winner-take-all districts. State by state, it shows how seats would
> be allocated if each state's delegation matched its statewide vote: for the {cycle} election
> (the results, and the projection made from generic-ballot polls before it), and for the
> 2016, 2018, 2020, 2022 and 2024 elections.
> Built by Axel Hufford. Code: open source, MIT license. Data: CC BY 4.0.

{current_section}

## Key pages
- [Home / interactive map](https://proportionalhouse.org/): the national totals and a clickable 50-state map. {views}
- [Rankings](https://proportionalhouse.org/rankings): state delegations ranked by how far they are from a proportional result, using the 2024 election and the {cycle} projection.
- [Retrospectives, 2016–2024](https://proportionalhouse.org/retrospectives): a written summary of each election as decided and as it would be under PR. The [retrospective map](https://proportionalhouse.org/retrospective) shows the same elections state by state.
- [Methodology](https://proportionalhouse.org/methodology): data sources, Sainte-Laguë allocation, state elasticity, the polling-error range, the Sandbox's allocation methods (pure PR, multi-member districts, mixed-member proportional), House-size expansion, races without both major parties, and limitations.
- [About / FAQ](https://proportionalhouse.org/about): what the project is, why the House (not the Senate), whether it's partisan, and a detailed FAQ.

## Companion pages
- [The Proportional Electoral College](https://proportionalhouse.org/electoral-college): every presidential election since 1976 recomputed as if each state split its electoral votes in proportion to its popular vote, including how often no candidate reaches 270 (which would send the choice to the U.S. House).
- [The Senate's malapportionment](https://proportionalhouse.org/senate): equal representation of states in the Senate, measured by population per senator.
- [The federal circuit map](https://proportionalhouse.org/circuits): the U.S. Courts of Appeals by population and judges (the 9th covers about 1 in 5 Americans), with an illustrative, more equal redraw. It is not a reform proposal.

## Per-state pages
- One page per state at its lowercase postal code, such as https://proportionalhouse.org/state/tx, https://proportionalhouse.org/state/ca and https://proportionalhouse.org/state/pa: the delegation as elected and under PR, for the {cycle} election and for 2016–2024.

## Data and sitemap
{results_data}- [Projection data (JSON)](https://proportionalhouse.org/data/projection.json)
- [Versioned API](https://proportionalhouse.org/api/v1/projection.json)
- [Retrospectives data (JSON)](https://proportionalhouse.org/data/retrospectives.json)
- [Sitemap](https://proportionalhouse.org/sitemap.xml)

## Sources
- {cycle} results: the Associated Press count as published by NBC News until a state certifies, then the state's official results.
- 2024 House baseline: U.S. House Clerk, official election statistics.
- Earlier elections (2016–2022): MIT Election Data and Science Lab, U.S. House 1976–2024 (doi:10.7910/DVN/IG0UN2).
- Generic-ballot polling: Silver Bulletin (Nate Silver).

*(This file is regenerated with each site update; the numbers above are as of the dates shown.)*
"""

VIEWS = {
    "projection": "Three views: Current Projection, Retrospective (2016–2024) and an interactive Sandbox.",
    "final": "Three views: Final Projection, Retrospective (2016–2024) and an interactive Sandbox.",
    "results": "Three views: {cycle} Results (the House as elected and under PR, with the final projection for comparison), Retrospective (2016–2024) and an interactive Sandbox.",
}


def main() -> None:
    with PROJECTION_PATH.open() as f:
        projection = json.load(f)
    # Optional: absent if the Clerk feed was unavailable this run.
    composition = None
    if COMPOSITION_PATH.exists():
        with COMPOSITION_PATH.open() as f:
            composition = json.load(f)
    section = build_current_section(projection, composition)
    # Results (after the election): lead with them, above the frozen projection.
    election = projection.get("meta", {}).get("election") or {}
    cycle = election.get("cycle", 2026)
    view = "projection" if election.get("phase", "projection") == "projection" else "final"
    results_data = ""
    results_path = REPO_ROOT / "public" / "data" / f"results_{cycle}.json"
    if results_path.exists():
        with results_path.open() as f:
            results_section = build_results_section(json.load(f))
        if results_section:
            section = results_section + "\n\n" + section
            view = "results"
            results_data = (
                f"- [{cycle} results (JSON)](https://proportionalhouse.org/data/results_{cycle}.json)\n"
            )
    write_text_atomic(OUT_PATH, TEMPLATE.format(
        current_section=section, cycle=cycle, results_data=results_data,
        views=VIEWS[view].format(cycle=cycle),
    ))
    print(f"Wrote {OUT_PATH.relative_to(REPO_ROOT)}.")


if __name__ == "__main__":
    main()
