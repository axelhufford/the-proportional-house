"""Tests for the /retrospectives page (data-pipeline/generate_content_pages.py).

Run from repo root: pytest tests/test_content_pages.py
"""

import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "data-pipeline"))

import generate_content_pages as pages  # noqa: E402

RETRO = json.loads((REPO_ROOT / "public" / "data" / "retrospectives.json").read_text())


def results(certified: bool = False, called: bool = True) -> dict:
    return {"meta": {"cycle": 2026, "all_called": called, "all_certified": certified},
            "national": {"as_elected": {"d_seats": 260, "r_seats": 175, "other_seats": 0},
                         "under_pr": {"d_seats": 250, "r_seats": 185, "pending_seats": 0}}}


def text(**kw) -> str:
    return " ".join(pages.build_html(RETRO, results(**kw)).split())


def test_the_2016_text_is_computed_from_the_data():
    page = text()
    assert "about 49% of the two-party House vote but 45% of the seats: 194 of 435" in page
    assert "three seats each in North Carolina, Ohio, Pennsylvania and Texas" in page
    assert "led by California with five seats toward Republicans" in page


def test_2026_is_provisional_until_every_state_certifies():
    assert "a shift of 10 seats toward Republicans. These figures are provisional" in text()
    assert "a shift of 10 seats toward Republicans. See the" in text(certified=True)
    assert "The 2026 election" not in text(called=False)
    assert "The 2026 election" not in pages.build_html(RETRO)


def test_the_page_is_neutral_and_shows_no_house_numbers_card():
    page = text()
    for word in ("rogue", "gerrymander", "distortion", "striking", "cost Democrats", "og-card.png"):
        assert word not in page
