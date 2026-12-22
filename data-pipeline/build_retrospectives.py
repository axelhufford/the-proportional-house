"""Assemble public/data/retrospectives.json — the PR-vs-actual retrospective for
each of the most recent completed House cycles (rolling window).

For each cycle we run the same Sainte-Laguë allocation the 2024 retrospective
uses (apply PR to the reported statewide two-party share, per state, vs the
actual seats won). 2024 reads the Clerk baseline (house_2024.json, legacy keys);
2016–2022 read the MIT-derived house_{year}.json. Only cycles whose baseline
file exists are included, so this is safe to run before/after the one-time MIT
distillation (fetch_mit_house.py).

Reads:  data-pipeline/baseline/house_{year}.json
        data-pipeline/baseline/1976-2024-house.tab (which 2024 races lacked a D or an R)
Writes: public/data/retrospectives.json

Called from update.py (offline — no network), and runnable standalone:
    python data-pipeline/build_retrospectives.py
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import fetch_mit_house
from allocation import AllocationInput, allocate
from io_utils import write_json_atomic

REPO_ROOT = Path(__file__).resolve().parent.parent
BASELINE_DIR = REPO_ROOT / "data-pipeline" / "baseline"
OUT_PATH = REPO_ROOT / "public" / "data" / "retrospectives.json"

# The rolling window: the 5 most recent completed cycles. Adding 2026 later =
# append it here (2016 falls off the front), rewrite the text around 2016 in
# generate_content_pages.py and src/pages/Home.tsx, and re-run.
RETRO_CYCLES = [2016, 2018, 2020, 2022, 2024]

SOURCES = {
    "2024": "U.S. House Clerk, Statistics of the Presidential and Congressional Election of November 5, 2024",
    "prior": "MIT Election Data and Science Lab, U.S. House 1976–2024 (doi:10.7910/DVN/IG0UN2)",
}


# As in the baseline files. Pages print one decimal of a percent, so four here
# would round twice: 41.2498% would be stored as 0.4125 and print as 41.3%.
SHARE_PRECISION = 6

# The 2024 baseline replaces the House vote with the presidential vote in four
# districts without both major parties. Vermont was one by mistake: a Republican
# ran (Mark Coester, listed as "Republican, Libertarian"). The frozen projection
# keeps the baseline it was published with; the retrospective uses the votes
# cast, (D, R) from the Clerk. Also in src/lib/houseVote2024.ts.
HOUSE_VOTES_2024 = {"VT": (218_398, 104_451)}


def with_house_votes_2024(baseline: dict) -> dict:
    """The 2024 baseline with those votes put back. The input is not changed."""
    states = []
    for s in baseline["states"]:
        if s["code"] in HOUSE_VOTES_2024:
            d, r = HOUSE_VOTES_2024[s["code"]]
            s = {
                **s,
                "two_party_share_2024": {"d_share": d / (d + r), "r_share": r / (d + r)},
                "imputed_district_count": 0,
                "imputed_district_ids": [],
            }
        states.append(s)
    return {**baseline, "states": states}


def _share(s: dict) -> tuple[float, float]:
    sh = s.get("two_party_share") or s.get("two_party_share_2024")
    return float(sh["d_share"]), float(sh["r_share"])


def _actual(s: dict) -> tuple[int, int]:
    d = s.get("actual_d_seats", s.get("actual_d_seats_119th"))
    r = s.get("actual_r_seats", s.get("actual_r_seats_119th"))
    return int(d), int(r)


def _national_d_margin(meta: dict) -> float | None:
    pv = meta.get("national_house_popular_vote")
    if not pv:
        return None
    if "d_margin_points" in pv:
        return round(float(pv["d_margin_points"]), 2)
    if "r_margin_points" in pv:
        return round(-float(pv["r_margin_points"]), 2)
    return None


def single_party_races_2024() -> dict[str, int]:
    """Per state, the 2024 races without both a Democrat and a Republican.

    The Clerk baseline only lists the districts whose vote was replaced, so
    this comes from the MIT returns, by the same rule as 2016–2022. The
    Clerk's 2024 report gives the same list of districts. Empty if the file is
    missing, and then 2024 carries no marks."""
    if not fetch_mit_house.MIT_CSV.exists():
        print("  (note) MIT returns not found; 2024 races without both major parties are not marked.")
        return {}
    cycle = fetch_mit_house.build_cycle(fetch_mit_house.load_rows(), 2024)
    return {s["code"]: s["uncontested_district_count"] for s in cycle["states"]}


def build_cycle(baseline: dict, single_party_races: dict[str, int] | None = None) -> dict:
    """One cycle's record. `single_party_races` supplies the per-state count
    when the baseline file has none of its own (2024)."""
    states_out = []
    for s in baseline["states"]:
        seats = int(s["seats"])
        d_share, r_share = _share(s)
        # NOTE: we deliberately do NOT impute a 50/50 share for states flagged
        # baseline_distortion_warning (one major party fielded no statewide
        # candidate). This is a *retrospective* of the actual votes — if no
        # Democrat ran, proportional allocation of the real vote keeps the seat
        # Republican (no distortion to show). A 50/50 counterfactual would, on a
        # single-seat state, hand the lone seat to the missing party (e.g. it
        # gave North Dakota 2022 a phantom Democratic seat). The warning flag is
        # still emitted for the per-state note.
        norm = d_share + r_share
        if norm:
            d_share, r_share = d_share / norm, r_share / norm
        res = allocate(
            AllocationInput(seats=seats, d_votes=d_share * 1_000_000, r_votes=r_share * 1_000_000),
            method="sainte-lague",
        )
        ad, ar = _actual(s)
        states_out.append({
            "fips": s["fips"],
            "code": s["code"],
            "name": s["name"],
            "seats": seats,
            "actual": {"d_seats": ad, "r_seats": ar},
            "projected_pr": {"d_seats": res.d_seats, "r_seats": res.r_seats},
            "two_party_share": {
                "d_share": round(d_share, SHARE_PRECISION),
                "r_share": round(r_share, SHARE_PRECISION),
            },
            "baseline_distortion_warning": bool(s.get("baseline_distortion_warning", False)),
            # For 2024 this older field holds the number of districts whose
            # House vote was replaced, not the number of one-party races. The
            # two fields below keep them apart; readers should use those.
            "uncontested_district_count": int(
                s.get("uncontested_district_count", s.get("imputed_district_count", 0))
            ),
            # Races without both a Democrat and a Republican.
            "single_party_race_count": int(
                s["uncontested_district_count"] if "uncontested_district_count" in s
                else (single_party_races or {}).get(s["code"], 0)
            ),
            # Districts whose House vote was replaced with the presidential vote.
            "imputed_district_count": int(s.get("imputed_district_count", 0)),
        })

    nat = {
        "seats": sum(s["seats"] for s in states_out),
        "projected_pr": {
            "d_seats": sum(s["projected_pr"]["d_seats"] for s in states_out),
            "r_seats": sum(s["projected_pr"]["r_seats"] for s in states_out),
        },
        "actual": {
            "d_seats": sum(s["actual"]["d_seats"] for s in states_out),
            "r_seats": sum(s["actual"]["r_seats"] for s in states_out),
        },
        "popular_vote_d_margin": _national_d_margin(baseline.get("meta", {})),
    }
    return {"national": nat, "states": states_out}


def build_cycles() -> dict[str, dict]:
    """Every cycle whose baseline file exists, keyed by year. Offline."""
    cycles: dict[str, dict] = {}
    for year in RETRO_CYCLES:
        path = BASELINE_DIR / f"house_{year}.json"
        if not path.exists():
            print(f"  (skip) {path.relative_to(REPO_ROOT)} not found — cycle {year} omitted")
            continue
        baseline = json.loads(path.read_text())
        if year == 2024:
            cycles["2024"] = build_cycle(with_house_votes_2024(baseline), single_party_races_2024())
        else:
            cycles[str(year)] = build_cycle(baseline)
    return cycles


def main() -> None:
    now = datetime.now(timezone.utc)
    cycles = build_cycles()
    available = [int(y) for y in cycles]
    series: list[dict] = []
    for year in available:
        n = cycles[str(year)]["national"]
        series.append({
            "year": year,
            "seats": n["seats"],
            "actual": n["actual"],
            "projected_pr": n["projected_pr"],
            "d_gain": n["projected_pr"]["d_seats"] - n["actual"]["d_seats"],
        })

    series.sort(key=lambda r: r["year"])
    payload = {
        "meta": {
            "generated_at": now.isoformat(),
            "cycles": available,
            "method": "sainte-lague",
            "sources": SOURCES,
        },
        "cycles": cycles,
        "series": series,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    write_json_atomic(OUT_PATH, payload)

    print(f"Wrote {OUT_PATH.relative_to(REPO_ROOT)} ({len(available)} cycles).")
    for r in series:
        d_gain = r["d_gain"]
        toward = "toward D" if d_gain > 0 else ("toward R" if d_gain < 0 else "even")
        print(
            f"  {r['year']}: PR D {r['projected_pr']['d_seats']}/R {r['projected_pr']['r_seats']}"
            f"  vs actual D {r['actual']['d_seats']}/R {r['actual']['r_seats']}"
            f"  → {d_gain:+d} {toward}"
        )


if __name__ == "__main__":
    main()
