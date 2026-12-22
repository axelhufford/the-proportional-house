"""Tests for entering certified state results (data-pipeline/certify.py)."""

import csv
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "data-pipeline"))

from certify import RESULTS, certified_rows  # noqa: E402

STATE = [{"code": "ID", "source_url": "https://example.gov/canvass", "official_on": "2026-11-24", "basis": "x"}]
CALLS = [{"district": "ID-01", "party": "R"}, {"district": "ID-02", "party": "D"}]


def votes(*rows):
    return [dict(zip(("district", "d_votes", "r_votes", "o_votes"), r)) for r in rows]


def test_sums_districts_and_takes_seats_from_race_calls():
    row = certified_rows(votes(("ID-01", 10, 20, 1), ("ID-02", 30, 5, 0)), STATE, CALLS)["ID"]
    assert (row["status"], row["d_votes"], row["r_votes"], row["other_votes"]) == ("certified", "40", "25", "1")
    assert (row["d_seats"], row["r_seats"]) == ("1", "1")
    assert row["source_url"] == "https://example.gov/canvass"


def test_missing_district_is_refused():
    with pytest.raises(ValueError, match="districts don't match"):
        certified_rows(votes(("ID-01", 10, 20, 1)), STATE, CALLS)


def test_leader_that_contradicts_the_race_call_is_refused():
    with pytest.raises(ValueError, match="ID-02: official leader is R"):
        certified_rows(votes(("ID-01", 10, 20, 1), ("ID-02", 5, 30, 0)), STATE, CALLS)


def test_published_file_matches_the_district_file():
    def read(name):
        with (RESULTS / name).open(newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    new = certified_rows(read("certified_2026.csv"), read("certifications_2026.csv"), read("race_calls_2026.csv"))
    house = {r["code"]: r for r in read("house_2026.csv")}
    assert {c for c, r in house.items() if r["status"] == "certified"} == set(new)
    for code, row in new.items():
        filed = {k: house[code][k] for k in row}
        # The date only: a state entered on the morning it certified has that time.
        filed["as_of"], row["as_of"] = filed["as_of"][:10], row["as_of"][:10]
        assert filed == row


def test_a_state_can_be_entered_on_the_morning_it_certifies():
    from datetime import datetime
    from zoneinfo import ZoneInfo

    from certify import _as_of

    morning = datetime(2026, 12, 22, 9, 30, tzinfo=ZoneInfo("America/New_York"))
    assert _as_of("2026-12-22", morning) == "2026-12-22T09:30:00-05:00"
    assert _as_of("2026-12-21", morning) == "2026-12-21T12:00:00-05:00"
    assert _as_of("2027-12-22", morning) == "2027-12-22T12:00:00-05:00"  # still rejected as a future date
