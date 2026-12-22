"""public/404.html is edited by hand but must look like the generated pages.

Run from repo root: pytest tests/test_static_page.py
"""

import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "data-pipeline"))

import generate_content_pages  # noqa: E402
import generate_state_og  # noqa: E402
import static_page  # noqa: E402

PAGE = (REPO_ROOT / "public" / "404.html").read_text(encoding="utf-8")


def test_404_carries_the_shared_header_footer_icons_and_styles():
    for part in (static_page.header(), static_page.footer(), static_page.ICON_LINKS, static_page.BASE_CSS):
        assert part in PAGE


def test_404_has_no_placeholder_or_stale_cadence():
    assert "{code}" not in PAGE and "updated daily" not in PAGE


def test_fonts_are_the_apps_own_files():
    app_css = (REPO_ROOT / "src" / "index.css").read_text(encoding="utf-8")
    for name in ("source-serif-4.woff2", "inter.woff2"):
        assert (REPO_ROOT / "public" / "fonts" / name).is_file()
        assert f"/fonts/{name}" in static_page.BASE_CSS and f"/fonts/{name}" in app_css


def test_every_page_reports_to_the_same_analytics_property():
    tag = re.compile(r"data-cf-beacon='\{\"token\": \"(\w+)\"\}'")
    app = tag.findall((REPO_ROOT / "index.html").read_text())
    assert len(app) == 1
    assert tag.findall(static_page.ANALYTICS) == app
    assert PAGE.count(static_page.ANALYTICS) == 1
    for generator in (generate_state_og, generate_content_pages):
        assert Path(generator.__file__).read_text().count("{ANALYTICS}\n</head>") == 1
