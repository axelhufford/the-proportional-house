"""Which past races are marked as lacking a Democrat or a Republican
(data-pipeline/build_retrospectives.py).

Run from repo root: pytest tests/test_retrospective_marks.py
"""

import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "data-pipeline"))

import build_retrospectives  # noqa: E402


def test_2024_marks_come_from_the_returns_not_from_the_replaced_districts():
    states = {s["code"]: s for s in build_retrospectives.build_cycles()["2024"]["states"]}

    def counts(code: str) -> tuple[int, int]:
        return states[code]["single_party_race_count"], states[code]["imputed_district_count"]

    assert counts("MA") == (7, 0) and counts("TX") == (8, 0)
    assert counts("LA") == (1, 1) and counts("WA") == (2, 2)
    # Vermont had both; the retrospective uses its House vote.
    assert counts("VT") == (0, 0)


def test_vermont_2024_uses_the_votes_cast():
    vt = next(s for s in build_retrospectives.build_cycles()["2024"]["states"] if s["code"] == "VT")
    assert vt["two_party_share"] == {"d_share": 0.676471, "r_share": 0.323529}
    assert vt["projected_pr"] == {"d_seats": 1, "r_seats": 0}
    # The same votes as the MIT returns and as the site's own copy.
    d, r = build_retrospectives.HOUSE_VOTES_2024["VT"]
    returns = (REPO_ROOT / "data-pipeline/baseline/1976-2024-house.tab").read_text()
    rows = [line for line in returns.splitlines() if line.startswith("2024,VERMONT,")]
    assert any("BALINT" in row and f",{d}," in row for row in rows)
    assert any("COESTER" in row and f",{r}," in row for row in rows)
    site = (REPO_ROOT / "src/lib/houseVote2024.ts").read_text()
    assert f"VT: {{ d: {d:_}, r: {r:_} }}" in site


def test_shares_print_the_same_as_the_baselines_they_come_from():
    cycles = build_retrospectives.build_cycles()
    for year, cycle in cycles.items():
        baseline = json.loads((REPO_ROOT / f"data-pipeline/baseline/house_{year}.json").read_text())
        if year == "2024":
            baseline = build_retrospectives.with_house_votes_2024(baseline)
        source = {s["code"]: build_retrospectives._share(s) for s in baseline["states"]}
        for s in cycle["states"]:
            printed = tuple(f"{s['two_party_share'][k] * 100:.1f}" for k in ("d_share", "r_share"))
            assert printed == tuple(f"{x * 100:.1f}" for x in source[s["code"]]), (year, s["code"])
    kansas = next(s for s in cycles["2024"]["states"] if s["code"] == "KS")
    assert kansas["two_party_share"]["d_share"] == 0.412498


def test_the_frozen_baseline_keeps_the_vermont_figure_it_was_published_with():
    baseline = json.loads((REPO_ROOT / "data-pipeline/baseline/house_2024.json").read_text())
    vt = next(s for s in baseline["states"] if s["code"] == "VT")
    assert vt["two_party_share_2024"]["d_share"] == 0.659795
    build_retrospectives.with_house_votes_2024(baseline)
    assert vt["two_party_share_2024"]["d_share"] == 0.659795 and vt["imputed_district_count"] == 1


def test_earlier_cycles_use_the_baselines_own_count():
    states = {s["code"]: s for s in build_retrospectives.build_cycles()["2022"]["states"]}
    assert states["TX"]["single_party_race_count"] == states["TX"]["uncontested_district_count"] == 6
