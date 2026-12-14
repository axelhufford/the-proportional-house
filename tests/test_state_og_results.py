"""Tests for the election-results variants of the share cards and per-state pages
(data-pipeline/generate_state_og.py).

Run from repo root: pytest tests/test_state_og_results.py

The rule they pin is the site's: no PR "shift" is claimed while a race is
uncalled — a gap between two partial counts isn't a finding.
"""

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "data-pipeline"))

import generate_state_og as og  # noqa: E402

STATE = {
    "name": "New Jersey", "code": "NJ", "seats": 12,
    "actual": {"d_seats": 9, "r_seats": 3},
    "projected": {"d_share": 0.58, "r_share": 0.42, "d_seats": 7, "r_seats": 5},
}


def result(status: str = "provisional", uncalled: int = 5, pr=(7, 5)) -> dict:
    called_d, called_r = (5, 2) if uncalled == 5 else (8, 4)
    return {
        "code": "NJ", "status": status,
        "as_elected": {"d_seats": called_d, "r_seats": called_r, "other_seats": 0, "uncalled_seats": uncalled},
        "under_pr": None if status == "pending" else {"d_seats": pr[0], "r_seats": pr[1]},
    }


def test_state_card_mid_count_claims_no_shift():
    svg = og.build_results_card_svg(STATE, result(), 2026)
    assert "CALLED SO FAR" in svg and "UNDER PR · VOTES COUNTED" in svg
    assert "5 races not yet called" in svg
    assert "under PR</text>" not in svg  # no "+N D under PR" shift label


def test_state_card_certified():
    svg = og.build_results_card_svg(STATE, result("certified", 0, (7, 5)), 2026)
    assert "AS ELECTED 2026" in svg and "UNDER PR · 2026 VOTE" in svg
    assert "+1 D under PR" not in svg and "+1 R under PR" in svg  # called 8/4 vs PR 7/5


def _results(all_called: bool, pending_seats: int) -> dict:
    return {
        "meta": {"cycle": 2026, "all_called": all_called, "all_certified": all_called and not pending_seats,
                 "seats_called": 435 if all_called else 300},
        "national": {
            "as_elected": {"d_seats": 215 if all_called else 150, "r_seats": 220 if all_called else 150,
                           "other_seats": 0, "uncalled_seats": 0 if all_called else 135},
            "under_pr": {"d_seats": 213, "r_seats": 222 - pending_seats, "pending_seats": pending_seats},
        },
        "states": [{"under_pr": {"d_seats": 1, "r_seats": 0}}] * (50 if not pending_seats else 30),
    }


def test_home_card_counting():
    svg = og.build_results_home_card_svg(_results(False, 40))
    assert "2026 results: counting" in svg
    assert "300 of 435 races called · 30 of 50 states reporting" in svg
    assert "seats toward" not in svg


def test_home_card_complete():
    svg = og.build_results_home_card_svg(_results(True, 0))
    assert "+2 seats toward Republicans" in svg
    assert "AS ELECTED 2026" in svg and "UNDER PR · 2026 VOTE" in svg


def test_state_page_with_results():
    html = og.build_html_page(STATE, "2026-11-05", "2026-11-03", result(), 2026)
    assert "2026 U.S. House results (provisional)" in html
    assert "5 races not yet called" in html
    assert "The final pre-election projection was" in html
    assert "Called so far (2026)" in html and "Under PR (votes counted)" in html
    assert "showing 2026 results as they are counted, beside the final pre-election projection made 2026-11-03" in html


def test_state_page_certified():
    html = og.build_html_page(STATE, "2026-12-20", "2026-11-03", result("certified", uncalled=0), 2026)
    assert "2026 U.S. House results (certified)" in html and "elected. Allocated" in html
    assert "showing the 2026 results, beside the final pre-election projection" in html
    for stale in ("so far", "votes counted", "as they are counted", " called"):
        assert stale not in html


def test_state_page_pending():
    html = og.build_html_page(STATE, "2026-11-05", "2026-11-03", result("pending"), 2026)
    assert "No 2026 votes have been reported for New Jersey yet." in html
    assert "was elected" in html  # still the projection lede
    assert "frozen at the final pre-election projection, made 2026-11-03" in html


def test_frozen_date_is_the_eastern_publication_date():
    # Published 9:30 PM ET on Nov 2 = 02:30 UTC on Nov 3: the page says Nov 2.
    meta = {"generated_at": "2026-11-03T02:30:54.616945+00:00", "election": {"phase": "counting"}}
    assert og.frozen_on(meta) == "2026-11-02"
    assert og.frozen_on({"generated_at": "2026-11-03T02:30:54Z", "election": {"phase": "projection"}}) is None


def test_state_page_history_votes_and_links():
    history = [
        {"year": "2024", "actual": {"d_seats": 9, "r_seats": 3}, "projected_pr": {"d_seats": 7, "r_seats": 5},
         "two_party_share": {"d_share": 0.6065, "r_share": 0.3935}, "uncontested_district_count": 0},
        {"year": "2016", "actual": {"d_seats": 7, "r_seats": 5}, "projected_pr": {"d_seats": 6, "r_seats": 6},
         "two_party_share": {"d_share": 0.52, "r_share": 0.48}, "uncontested_district_count": 2},
    ]
    res = {**result(), "votes": {"d": 1200000, "r": 900000, "other": 0},
           "two_party_share": {"d_share": 0.5714, "r_share": 0.4286},
           "reporting_pct": 97.5, "reporting_source": "AP", "source_url": "https://example.com/nj",
           "as_of": "2026-11-21T14:04:23Z"}
    html = og.build_html_page(STATE, "2026-11-05", "2026-11-03", res, 2026, history=history,
                              all_states=[("NJ", "New Jersey"), ("NY", "New York")])
    # Votes paragraph: real counts, reporting level, dated, sourced.
    assert "Democrats 1,200,000 &middot; Republicans 900,000 (97.5% of the expected vote reported as of Nov 21, 2026" in html
    assert '<a href="https://example.com/nj">AP count</a>' in html
    # History table, newest first; shares always sum to 100.0.
    assert html.index("2026 <span") < html.index(">2024<") < html.index(">2016<")
    assert "D 60.7% &middot; R 39.3%" in html and "D 57.1% &middot; R 42.9%" in html
    assert "no major-party opponent (2 in 2016)" in html
    # Every-state nav links the others, not itself; breadcrumb + credit present.
    assert '<a href="/state/ny">New York</a>' in html and "<strong>New Jersey</strong>" in html
    assert '"@type": "BreadcrumbList"' in html and "https://axelhufford.com" in html


def test_state_page_without_history_still_renders():
    html = og.build_html_page(STATE, "2026-11-05", "2026-11-03", result("pending"), 2026)
    assert "election by election" not in html and "Every state under" not in html
