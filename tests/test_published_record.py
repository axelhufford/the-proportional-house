"""The published record: the frozen 2026 projection, and one fact in several files.

validate_data.py checks each data file against itself (state seats add up to
the national totals). These pin what it can't: that the frozen projection is
byte for byte what was published, and that the files agree with each other.

Run from repo root: pytest tests/test_published_record.py
"""

import hashlib
import json
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "data-pipeline"))

import freeze  # noqa: E402

FROZEN = REPO_ROOT / "data-pipeline" / "frozen" / "2026"
DATA = REPO_ROOT / "public" / "data"

# The hash published with the final projection. Never update it to make this
# pass: a mismatch means the published record was changed.
PUBLISHED_SHA256 = "7d209ae74a577f20a589d726f884eb2fe21c1440eb55280eb408f5a4fd6c2d34"
FILE_SHA256 = {
    "manifest.json": "0f17d858a4e12c41ca15b94dc6b884d7533a61424ae747c6663ba55fcd0a6108",
    "polling_trend.json": "0e93d7e718710670ebbdd8c4114c0d725316549a69f6fb7aa93d162529b7c557",
    "projection.json": "151886362bfbbcbce82033812e675b85eed8ba367dd89ebc5e8ebad3323f4432",
}


def _load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def test_frozen_files_are_unchanged():
    for name, sha in FILE_SHA256.items():
        assert hashlib.sha256((FROZEN / name).read_bytes()).hexdigest() == sha, name


# The served files move on to the next election; the frozen files never do.
until_next_cycle = pytest.mark.skipif(
    _load(REPO_ROOT / "data-pipeline" / "election.json")["cycle"] != 2026, reason="a later cycle is live"
)


def test_frozen_projection_has_the_published_hash():
    assert freeze.canonical_sha256(_load(FROZEN / "projection.json")) == PUBLISHED_SHA256
    assert _load(FROZEN / "manifest.json")["sha256"] == PUBLISHED_SHA256


@until_next_cycle
def test_site_serves_the_frozen_projection():
    served = _load(DATA / "projection.json")
    assert freeze.canonical_sha256(served) == PUBLISHED_SHA256
    assert served["meta"]["election"]["final_projection"]["sha256"] == PUBLISHED_SHA256


@until_next_cycle
def test_2024_house_is_the_same_in_every_file():
    projection = _load(DATA / "projection.json")
    retro = _load(DATA / "retrospectives.json")["cycles"]["2024"]
    baseline = _load(DATA / "baseline_2024.json")
    by_code = {s["code"]: s["actual"] for s in projection["states"]}
    assert {s["code"]: s["actual"] for s in retro["states"]} == by_code
    assert {s["code"]: s["actual"] for s in baseline["states"]} == by_code


def test_retrospective_series_matches_its_states():
    retro = _load(DATA / "retrospectives.json")
    for point in retro["series"]:
        states = retro["cycles"][str(point["year"])]["states"]
        for key in ("actual", "projected_pr"):
            for party in ("d_seats", "r_seats"):
                assert sum(s[key][party] for s in states) == point[key][party], (point["year"], key)


@until_next_cycle
def test_history_ends_on_the_frozen_projection():
    final = _load(FROZEN / "projection.json")["national"]["projected"]
    last = _load(DATA / "history.json")["points"][-1]
    assert (last["projected_d"], last["projected_r"]) == (final["d_seats"], final["r_seats"])
