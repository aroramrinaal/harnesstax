"""Tests for the single-file React + esbuild dashboard."""

from __future__ import annotations

import json
import os
import re
import stat
import sys

from test_overview import sessions

from harnesstax import dashboard, favicon, logs, overview


def _built(tmp_path, notes=()):
    sessions(tmp_path)
    reports, _ = overview.collect(logs.everywhere([tmp_path]))
    summary = overview.summarize(reports)
    return summary, reports, dashboard.page(summary, reports, list(notes))


def _extract_payload(html_page: str) -> dict:
    match = re.search(r'<script id="harnesstax-data" type="application/json">(.*?)</script>', html_page, re.S)
    assert match is not None
    return json.loads(match.group(1))


def test_single_file_html_embeds_bundle_palette_and_paper_credits(tmp_path):
    _, _, html_page = _built(tmp_path, ["a note"])
    assert html_page.startswith("<!doctype html>")
    assert '<div id="root"></div>' in html_page
    # Zero external CDN links in the offline dashboard
    assert "cdn." not in html_page and "<script src=" not in html_page and '<link rel="stylesheet"' not in html_page
    # The coin is the page's icon, inside the page itself
    assert favicon.link().startswith('<link rel="icon" type="image/png" href="data:image/png;base64,')
    assert favicon.link() in html_page.split("</head>")[0]
    # Original HarnessTax color palette preserved in compiled CSS
    for token in ("--prefix:", "--user:", "--context:", "--output:", "--waste:", "--neutral:"):
        assert token in html_page
    # Paper credit and links preserved in compiled JS bundle
    assert "HarnessTax authors" in html_page
    assert "https://arxiv.org/abs/2612.05657" in html_page
    assert "https://github.com/HarnessTax/harnesstax" in html_page


def test_payload_contains_all_harnesses_reports_and_escapes_html_for_xss_safety(tmp_path):
    summary, reports, html_page = _built(tmp_path, ["6 sessions left out.", "</script><script>alert(1)</script>"])
    # Raw HTML tags from session cwds (`<b>project</b>`) and notes must never appear unescaped in the HTML!
    assert "<b>project</b>" not in html_page
    assert "</script><script>alert(1)</script>" not in html_page

    payload = _extract_payload(html_page)
    assert list(payload["summary"]["harnesses"]) == ["Claude Code", "Codex", "Pi"]
    assert payload["summary"]["all"]["sessions"] == 3
    assert len(payload["reports"]) == 3
    assert payload["notes"][0] == "6 sessions left out."
    assert payload["where"] == "on this host"
    assert payload["made"]


def test_write_creates_owner_only_file_atomically(tmp_path):
    summary, reports, _ = _built(tmp_path)
    out = tmp_path / "out" / "dashboard.html"
    written = dashboard.write(summary, reports, out, ["note"])
    assert written == out and out.is_file()
    if sys.platform != "win32":
        assert stat.S_IMODE(os.stat(out).st_mode) == 0o600
    assert _extract_payload(out.read_text())["summary"]["all"]["sessions"] == 3


def test_single_session_page_embeds_session_mode_report_and_credits(tmp_path):
    _, reports, _ = _built(tmp_path)
    rep = reports[0]
    out = tmp_path / "one.html"
    written = dashboard.write_session(rep, out)
    assert written == out and out.is_file()
    html_page = out.read_text()
    assert html_page.startswith("<!doctype html>")
    assert "HarnessTax authors" in html_page
    payload = _extract_payload(html_page)
    assert payload["mode"] == "session"
    assert favicon.link() in html_page.split("</head>")[0]
    assert payload["report"]["session"] == rep["session"]
    assert payload["report"]["total"] == rep["total"]
