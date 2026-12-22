"""Tests for llms.txt and the sitemap's dates (data-pipeline/generate_llms.py,
data-pipeline/generate_sitemap.py).

Run from repo root: pytest tests/test_llms_sitemap.py
"""

import json
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "data-pipeline"))

import generate_llms  # noqa: E402
import generate_sitemap  # noqa: E402


def results(certified: int = 48, called: int = 435, pending: int = 0) -> dict:
    states = [{"name": f"State {i}", "status": "certified" if i < certified else "provisional",
               "under_pr": {"d_seats": 1, "r_seats": 0}} for i in range(50)]
    return {"meta": {"cycle": 2026, "all_called": called == 435, "all_certified": certified == 50,
                     "seats_called": called, "as_of": "2026-12-17T12:00:00-05:00",
                     "status_counts": {"certified": certified}},
            "national": {"as_elected": {"d_seats": 260, "r_seats": 175, "other_seats": 0},
                         "under_pr": {"d_seats": 250, "r_seats": 185, "pending_seats": pending},
                         "two_party_d_margin_points": 14.44},
            "states": states}


def test_llms_names_the_states_still_to_certify():
    text = generate_llms.build_results_section(results())
    assert "provisional: 48 of 50 states certified; latest update Dec 17, 2026" in text
    assert "Not yet certified, and may still change: State 48, State 49." in text
    assert "As elected: D 260 / R 175." in text and "so far" not in text


def test_llms_certified_and_mid_count():
    done = generate_llms.build_results_section(results(certified=50))
    assert "certified by all 50 states" in done and "Proportional allocation of the certified vote" in done
    for stale in ("provisional", "so far", "called", "Not yet"):
        assert stale not in done
    part = generate_llms.build_results_section(results(certified=0, called=399, pending=1))
    assert "Races called so far: 399 of 435" in part and "with 1 seat in states not yet reporting" in part


def test_llms_one_certified_state_is_singular():
    assert "1 of 50 states has certified" in generate_llms.build_results_section(results(certified=1, called=300))


def test_llms_uses_the_eastern_publication_date():
    assert generate_llms._day("2026-11-03T02:30:54Z") == "Nov 2, 2026"


@pytest.fixture
def data(tmp_path, monkeypatch):
    monkeypatch.setattr(generate_sitemap, "META_PATH", tmp_path / "meta.json")
    monkeypatch.setattr(generate_sitemap, "_git_lastmod", lambda sources: "2026-10-01")

    def write(phase: str) -> None:
        (tmp_path / "meta.json").write_text(json.dumps({
            "generated_at": "2026-12-20T11:42:00Z", "election": {"phase": phase, "cycle": 2026}}))
        (tmp_path / "results_2026.json").write_text(json.dumps({"states": [
            {"code": "AR", "as_of": "2026-11-24T12:00:00-05:00"},
            {"code": "NV", "as_of": "2026-12-17T12:00:00-05:00"}]}))
    return write


def entry(xml: str, path: str) -> str:
    return xml.split(f"<loc>https://proportionalhouse.org{path}</loc>")[1].split("</url>")[0]


def test_after_the_freeze_pages_are_dated_by_their_own_results(data):
    data("counting")
    xml = generate_sitemap.build_sitemap(["AR", "NV"])
    assert "2026-11-24" in entry(xml, "/state/ar") and "2026-12-17" in entry(xml, "/state/nv")
    assert "2026-12-17" in entry(xml, "/") and "2026-10-01" in entry(xml, "/retrospective")
    assert "daily" not in xml


def test_before_the_freeze_projection_pages_change_daily(data):
    data("projection")
    xml = generate_sitemap.build_sitemap(["AR"])
    for path in ("/", "/rankings", "/state/ar"):
        assert "2026-12-20" in entry(xml, path) and "daily" in entry(xml, path)
    assert "monthly" in entry(xml, "/retrospective")
