"""public/404.html is edited by hand but must look like the generated pages.

Run from repo root: pytest tests/test_static_page.py
"""

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "data-pipeline"))

import static_page  # noqa: E402

PAGE = (REPO_ROOT / "public" / "404.html").read_text(encoding="utf-8")


def test_404_carries_the_shared_header_footer_icons_and_styles():
    for part in (static_page.header(), static_page.footer(), static_page.ICON_LINKS, static_page.BASE_CSS):
        assert part in PAGE


def test_404_has_no_placeholder_or_stale_cadence():
    assert "{code}" not in PAGE and "updated daily" not in PAGE


def test_fonts_are_copied_by_the_build():
    config = (REPO_ROOT / "vite.config.ts").read_text(encoding="utf-8")
    for name in ("source-serif-4.woff2", "inter.woff2"):
        assert f"/fonts/{name}" in static_page.BASE_CSS and f"'{name}'" in config
