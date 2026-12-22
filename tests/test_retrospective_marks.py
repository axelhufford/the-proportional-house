"""Which past races are marked as lacking a Democrat or a Republican
(data-pipeline/build_retrospectives.py).

Run from repo root: pytest tests/test_retrospective_marks.py
"""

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
    # Vermont had a Republican; its vote was replaced all the same.
    assert counts("VT") == (0, 1)


def test_earlier_cycles_use_the_baselines_own_count():
    states = {s["code"]: s for s in build_retrospectives.build_cycles()["2022"]["states"]}
    assert states["TX"]["single_party_race_count"] == states["TX"]["uncontested_district_count"] == 6
