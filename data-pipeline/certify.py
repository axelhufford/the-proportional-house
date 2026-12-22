"""Enter certified state results into the curated results file.

Two hand-reviewed inputs in data-pipeline/results/:

  certified_2026.csv        one row per district: official votes by candidate party
  certifications_2026.csv   one row per certified state: the official source, its
                            date, and what shows the results are final

Votes are summed by candidate party: every Democrat (or Republican) in a district
counts for that party, and so do a candidate's cross-endorsed ballot lines.
`o_votes` is everyone else, including the write-ins the state publishes; blank and
over-voted ballots are left out. Ranked-choice races use first choices.

For each state the script checks that every district is present and that the
official leader is the winner recorded in race_calls_2026.csv, then writes a
`certified` row. Nothing here certifies a state by itself: someone has to put the
state's official numbers and source in the two files first.

    python data-pipeline/certify.py            # check, change nothing
    python data-pipeline/certify.py --apply    # write house_2026.csv
"""

from __future__ import annotations

import argparse
import csv
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from results_file import APPORTIONMENT, COLUMNS, parse_rows  # noqa: E402

RESULTS = Path(__file__).resolve().parent / "results"
# Decided in a December 12 runoff; the votes counted are November 3's, when
# several candidates of one party were on the ballot, so the leader says nothing.
RUNOFF_DISTRICTS = {"LA-05", "LA-06"}


def district_id(code: str, number: int) -> str:
    """The id race_calls_2026.csv uses: WY-AL for an at-large seat, PA-07 otherwise."""
    return f"{code}-AL" if APPORTIONMENT[code] == 1 else f"{code}-{number:02d}"


def _as_of(official_on: str, now: datetime | None) -> str:
    """Noon Eastern on the day the results became official, or the current time if
    that noon is still to come. A later date stays in the future and is rejected."""
    now = now or datetime.now(ZoneInfo("America/New_York"))
    if official_on == now.date().isoformat() and now.hour < 12:
        return now.isoformat(timespec="seconds")
    return f"{official_on}T12:00:00-05:00"


def certified_rows(districts: list[dict], states: list[dict], calls: list[dict],
                   now: datetime | None = None) -> dict[str, dict]:
    """Certified values per state; raise ValueError listing every problem."""
    errors: list[str] = []
    winner = {c["district"]: c["party"] for c in calls}
    votes: dict[str, dict[str, tuple[int, int, int]]] = defaultdict(dict)
    for row in districts:
        d = row["district"]
        if d in votes[d[:2]]:
            errors.append(f"{d}: appears more than once")
        votes[d[:2]][d] = tuple(int(row[k]) for k in ("d_votes", "r_votes", "o_votes"))

    out: dict[str, dict] = {}
    for state in states:
        code = state["code"]
        expected = {district_id(code, n) for n in range(1, APPORTIONMENT[code] + 1)}
        if set(votes[code]) != expected:
            errors.append(f"{code}: districts don't match ({sorted(expected ^ set(votes[code]))})")
            continue
        for d, (dem, rep, other) in votes[code].items():
            if not dem + rep + other:
                continue  # uncontested and left off the ballot (FL-10)
            leader = "D" if dem > rep else "R"
            if d not in RUNOFF_DISTRICTS and winner.get(d) != leader:
                errors.append(f"{d}: official leader is {leader}, race call says {winner.get(d)}")
        seats = [winner.get(d) for d in expected]
        total = [sum(v[i] for v in votes[code].values()) for i in range(3)]
        out[code] = {
            "status": "certified",
            "d_votes": str(total[0]),
            "r_votes": str(total[1]),
            "other_votes": str(total[2]) if total[2] else "",
            "d_seats": str(seats.count("D")),
            "r_seats": str(seats.count("R")),
            "other_seats": str(seats.count("O") or ""),
            "reporting_pct": "",
            "reporting_source": "",
            "source_url": state["source_url"],
            "as_of": _as_of(state["official_on"], now),
        }
    stray = set(votes) - {s["code"] for s in states}
    if stray:
        errors.append(f"district votes without a certification row: {sorted(stray)}")
    if errors:
        raise ValueError("\n".join(errors))
    return out


def _read(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--apply", action="store_true", help="write house_2026.csv")
    args = ap.parse_args()
    house = RESULTS / "house_2026.csv"
    try:
        new = certified_rows(_read(RESULTS / "certified_2026.csv"),
                             _read(RESULTS / "certifications_2026.csv"),
                             _read(RESULTS / "race_calls_2026.csv"))
    except ValueError as e:
        print(f"ERROR:\n{e}", file=sys.stderr)
        return 1
    rows = _read(house)
    for row in rows:
        if row["code"] in new:
            before = [row[k] for k in ("d_votes", "r_votes", "other_votes")]
            row.update(new[row["code"]])
            after = [row[k] for k in ("d_votes", "r_votes", "other_votes")]
            if before != after:
                print(f"{row['code']}: D/R/other {'/'.join(before)} → {'/'.join(after)}")
    try:
        parse_rows(rows)
    except ValueError as e:
        print(f"ERROR:\n{e}", file=sys.stderr)
        return 1
    if args.apply:
        with house.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=COLUMNS)
            w.writeheader()
            w.writerows(rows)
    print(f"{len(new)} states certified ({'written' if args.apply else 'checked only'})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
