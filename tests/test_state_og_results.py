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
    assert "CALLED SO FAR, 2026" in svg and "UNDER PR · 2026 COUNT" in svg
    assert "5 races not yet called" in svg
    assert "toward" not in svg


def test_state_card_certified():
    svg = og.build_results_card_svg(STATE, result("certified", 0, (7, 5)), 2026)
    assert "AS ELECTED 2026" in svg and "UNDER PR · 2026 VOTE" in svg
    assert "+1 seat toward Republicans under PR<" in svg  # called 8/4 vs PR 7/5


def test_state_card_uses_each_partys_color_and_says_provisional():
    toward_d = og.build_results_card_svg(STATE, result("provisional", 0, (10, 2)), 2026)
    toward_r = og.build_results_card_svg(STATE, result("provisional", 0, (6, 6)), 2026)
    assert 'fill="#2166ac">+2 seats toward Democrats under PR (provisional)<' in toward_d
    assert 'fill="#B2182B">+2 seats toward Republicans under PR (provisional)<' in toward_r


def test_a_seat_won_by_neither_party_is_shown_everywhere():
    res = result("certified", 0, (7, 5))
    res["as_elected"] = {"d_seats": 8, "r_seats": 3, "other_seats": 1, "uncalled_seats": 0}
    svg = og.build_results_card_svg(STATE, res, 2026)
    assert "1 seat won by neither major party" in svg and "toward" not in svg
    page = og.build_html_page(STATE, "", "2026-11-02", res, 2026)
    assert "D 8 / R 3 · 1 other elected" in page  # description
    assert page.count("&middot; 1&nbsp;other") == 2  # opening sentence and box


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
    assert "seats toward" not in svg and "UNDER PR · 2026 COUNT" in svg


def test_home_card_complete():
    svg = og.build_results_home_card_svg(_results(True, 0))
    assert "+2 seats toward Republicans" in svg
    assert "AS ELECTED 2026" in svg and "UNDER PR · 2026 VOTE" in svg
    assert "compared with the seats won in 2026 (certified)" in svg


def test_state_page_mid_count():
    html = og.build_html_page(STATE, "2026-11-05", "2026-11-02", result(), 2026)
    assert "2026 U.S. House races (provisional)" in html
    assert "called so far, with 5 races not yet called" in html
    assert "The final projection of that proportional split, published November&nbsp;2, 2026, was" in html
    assert "Called so far (2026)" in html and "Under PR (2026 votes counted)" in html
    assert "showing 2026 results as they are counted and the final projection of November&nbsp;2, 2026" in html


def test_state_page_provisional_after_every_race_is_called():
    html = og.build_html_page(STATE, "", "2026-11-02", result(uncalled=0), 2026, all_called=True)
    assert "to the U.S. House (provisional)" in html and "provisional two-party vote" in html
    assert "showing the 2026 results and" in html
    for stale in ("so far", "votes counted", "as they are counted", " called"):
        assert stale not in html


def test_state_page_certified():
    html = og.build_html_page(STATE, "2026-12-20", "2026-11-02", result("certified", uncalled=0), 2026)
    assert "to the U.S. House (certified)" in html and "certified two-party vote" in html
    assert "showing the 2026 results and the final projection of" in html
    assert "elected. Under proportional representation: D 7 / R 5." in html  # description
    for stale in ("so far", "votes counted", "as they are counted", " called", "provisional"):
        assert stale not in html


def test_one_seat_state_reads_as_one_seat():
    state = {"name": "Alaska", "code": "AK", "seats": 1, "actual": {"d_seats": 0, "r_seats": 1},
             "projected": {"d_seats": 1, "r_seats": 0}}
    res = {"status": "certified", "under_pr": {"d_seats": 0, "r_seats": 1},
           "as_elected": {"d_seats": 0, "r_seats": 1, "other_seats": 0, "uncalled_seats": 0}}
    html = og.build_html_page(state, "", "2026-11-02", res, 2026)
    assert "Alaska elected a Republican to its one U.S. House seat (certified)" in html
    assert "it would go to a Republican" in html and "gave it to a Democrat" in html


def test_one_seat_race_not_yet_called_reads_as_one_seat():
    res = {**result(uncalled=1, pr=(0, 1)), "as_elected": {"d_seats": 0, "r_seats": 0, "other_seats": 0, "uncalled_seats": 1}}
    state = {**STATE, "seats": 1, "projected": {"d_seats": 0, "r_seats": 1}}
    page = og.build_html_page(state, "", "2026-11-02", res, 2026)
    assert "one U.S. House seat has not been called. Under" in page
    assert "counted so far, it would go to a Republican" in page and "1-seat" not in page


def test_state_page_pending():
    html = og.build_html_page(STATE, "2026-11-05", "2026-11-02", result("pending"), 2026)
    assert "No 2026 votes have been reported for New Jersey yet." in html
    assert "was elected" in html  # still the projection lede
    assert "showing the final projection of November&nbsp;2, 2026" in html


def votes(**over) -> dict:
    return {**result("certified", 0), "votes": {"d": 3, "r": 2, "other": None}, "as_of": "2026-12-08T12:00:00-05:00",
            "source_url": "https://example.gov/r?a=1&b=2", "reporting_source": None, **over}


def test_certified_votes_link_the_states_own_results_with_the_address_escaped():
    html = og.build_votes_html("New Jersey", votes(), 2026)
    assert '(as of Dec&nbsp;8, 2026; <a href="https://example.gov/r?a=1&amp;b=2">official state results</a>)' in html
    # A state that reports no address gets no unlinked claim.
    assert "official" not in og.build_votes_html("New Jersey", votes(source_url=None), 2026)


def test_ap_count_names_who_published_it():
    html = og.build_votes_html("Indiana", votes(status="provisional", reporting_source="AP",
                                                source_url="https://www.nbcnews.com/x"), 2026)
    assert ">Associated Press count, published by NBC News</a>" in html
    assert "2026 House votes in Indiana (provisional):" in html


def past(year: str, single: int = 0, replaced: int = 0) -> dict:
    return {"year": year, "actual": {"d_seats": 9, "r_seats": 3}, "projected_pr": {"d_seats": 7, "r_seats": 5},
            "two_party_share": {"d_share": 0.6, "r_share": 0.4},
            "single_party_race_count": single, "imputed_district_count": replaced}


def test_races_without_both_parties_are_marked_in_every_year():
    res = {**result("certified", 0), "two_party_share": {"d_share": 0.6, "r_share": 0.4}, "uncontested_district_count": 4}
    html = og.build_history_html("Massachusetts", [past("2022", 1), past("2024", 7)], res, 2026)
    assert "2026<sup>&dagger;</sup> <span" in html and "2024<sup>&dagger;</sup>" in html
    assert "(4 in 2026, 7 in 2024, 1 in 2022). Any votes in them count as cast, which raises that party’s share" in html


def test_replaced_2024_votes_are_not_said_to_count_as_cast():
    two = og.build_history_html("Washington", [past("2024", 2, 2), past("2020", 1)], None, None)
    assert "count as cast, except in 2024, when the House vote in those districts was replaced" in two
    one = og.build_history_html("Louisiana", [past("2024", 1, 1)], None, None)
    assert "the House vote in that district was replaced" in one
    # Votes counted as cast lift one party's share; replaced ones don't.
    assert "there. Counting a one-party race as cast raises that party’s share" in two
    assert "party’s share" not in one


def test_alaska_2022_is_explained_with_the_votes_on_file():
    first = {"DEMOCRAT": 0, "REPUBLICAN": 0}
    with open(REPO_ROOT / "data-pipeline/baseline/1976-2024-house.tab", encoding="utf-8") as f:
        for line in f:
            if line.startswith("2022,ALASKA,"):
                row = line.split(",")
                if row[12] in first:
                    first[row[12]] += int(row[15])
    assert first["REPUBLICAN"] > first["DEMOCRAT"] > 0
    html = og.build_history_html("Alaska", [past("2022")], None, None)
    assert f"({first['DEMOCRAT']:,})" in html and f"({first['REPUBLICAN']:,})" in html
    assert "Peltola" not in og.build_history_html("Maine", [past("2022")], None, None)


def test_frozen_date_is_the_eastern_publication_date():
    # Published 9:30 PM ET on Nov 2 = 02:30 UTC on Nov 3: the page says Nov 2.
    meta = {"generated_at": "2026-11-03T02:30:54.616945+00:00", "election": {"phase": "counting"}}
    assert og.frozen_on(meta) == "2026-11-02"
    assert og.frozen_on({"generated_at": "2026-11-03T02:30:54Z", "election": {"phase": "projection"}}) is None


def test_state_page_history_votes_and_links():
    history = [
        {"year": "2024", "actual": {"d_seats": 9, "r_seats": 3}, "projected_pr": {"d_seats": 7, "r_seats": 5},
         "two_party_share": {"d_share": 0.6065, "r_share": 0.3935}, "single_party_race_count": 0},
        {"year": "2016", "actual": {"d_seats": 7, "r_seats": 5}, "projected_pr": {"d_seats": 6, "r_seats": 6},
         "two_party_share": {"d_share": 0.52, "r_share": 0.48}, "single_party_race_count": 2},
    ]
    res = {**result(), "votes": {"d": 1200000, "r": 900000, "other": 0},
           "two_party_share": {"d_share": 0.5714, "r_share": 0.4286},
           "reporting_pct": 97.5, "reporting_source": "AP", "source_url": "https://example.com/nj",
           "as_of": "2026-11-21T14:04:23Z"}
    html = og.build_html_page(STATE, "2026-11-05", "2026-11-02", res, 2026, history=history,
                              all_states=[("NJ", "New Jersey"), ("NY", "New York")])
    # Votes paragraph: real counts, reporting level, dated, sourced.
    assert "Democrats&nbsp;1,200,000&nbsp;&middot; Republicans&nbsp;900,000 (97.5% of the expected vote reported as of Nov&nbsp;21, 2026" in html
    assert '<a href="https://example.com/nj">AP count</a>' in html
    # History table, newest first; shares always sum to 100.0.
    assert html.index("2026 <span") < html.index(">2024<") < html.index(">2016<")
    assert "D&nbsp;60.7% / R&nbsp;39.3%" in html and "D&nbsp;57.1% / R&nbsp;42.9%" in html
    assert "Races without both a Democrat and a Republican (2 in 2016)" in html
    # Every-state nav links the others, not itself; breadcrumb + credit present.
    assert '<a href="/state/ny">New York</a>' in html and "<strong>New Jersey</strong>" in html
    assert '"@type": "BreadcrumbList"' in html and "https://axelhufford.com" in html


def test_state_page_without_history_still_renders():
    html = og.build_html_page(STATE, "2026-11-05", "2026-11-02", result("pending"), 2026)
    assert "election by election" not in html and "Every state under" not in html
