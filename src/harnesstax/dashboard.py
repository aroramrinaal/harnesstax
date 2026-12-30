"""The dashboard: one self-contained offline HTML page over every session or a single session.

The React + TypeScript UI lives in `src/dashboard-ui/` and is bundled by esbuild into
`src/harnesstax/dashboard_assets/bundle.{js,css}`. This module serializes the session summary or
single-session report as XSS-safe JSON and embeds it alongside the compiled bundle into a single
HTML file with zero runtime network or Node.js dependencies.
"""

from __future__ import annotations

import json
import os
from datetime import datetime
from functools import cache
from pathlib import Path

from . import favicon, prices
from .adapters.mca.discovery import project_unavailable

_ASSETS_DIR = Path(__file__).with_name("dashboard_assets")


@cache
def _assets() -> tuple[str, str]:
    """Read the compiled CSS and JS bundle once per process."""
    css = (_ASSETS_DIR / "bundle.css").read_text(encoding="utf-8")
    js = (_ASSETS_DIR / "bundle.js").read_text(encoding="utf-8")
    return css, js


def _safe_json(data: object) -> str:
    """Serialize `data` as JSON safe to embed inside a `<script type="application/json">` tag."""
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"), default=str)
    return (
        raw.replace("&", "\\u0026")
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def _render_html(payload: dict, title: str = "HarnessTax") -> str:
    """Wrap `payload` and the compiled offline bundle into one self-contained HTML page."""
    css, js = _assets()
    data_json = _safe_json(payload)
    safe_js = js.replace("</script>", "<\\/script>")
    return (
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f"<title>{title}</title>\n"
        f"{favicon.link()}\n"
        f"<style>\n{css}\n</style>\n"
        "</head>\n"
        "<body>\n"
        '<div id="root"></div>\n'
        f'<script id="harnesstax-data" type="application/json">{data_json}</script>\n'
        f"<script>\n{safe_js}\n</script>\n"
        "</body>\n"
        "</html>\n"
    )


def _atomic_write(html_text: str, path: Path) -> Path:
    """Write `html_text` to `path` atomically with owner-only permissions (`0o600`)."""
    if path.parent == prices.home():
        prices.private_home()
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(f".{path.name}.{os.getpid()}.part")
    with os.fdopen(os.open(part, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8",
                   errors="replace") as f:
        f.write(html_text)
    os.replace(part, path)
    return path


def write(summary: dict, reports: list[dict], path: Path, notes: list[str], where: str = "on this host") -> Path:
    """Write the multi-session dashboard to `path`, and return it."""
    return _atomic_write(page(summary, reports, notes, where), path)


def page(summary: dict, reports: list[dict], notes: list[str], where: str = "on this host") -> str:
    """Render the self-contained single-file multi-session React dashboard HTML."""
    now = datetime.now()
    payload = {
        "mode": "overview",
        "summary": summary,
        "reports": {r["path"]: r for r in reports},
        "notes": list(notes),
        "where": where,
        "made": f"{now:%b} {now.day}, {now.year} at {now:%H:%M}",
    }
    return _render_html(payload, "HarnessTax")


def session_payload(report: dict, live: bool = False) -> dict:
    """Build the JSON payload for a single-session UI (used both embedded in HTML and by `/api/report`)."""
    now = datetime.now()
    payload: dict = {
        "mode": "session",
        "report": report,
        "made": f"{now:%b} {now.day}, {now.year} at {now:%H:%M}",
    }
    if project_unavailable(report):
        payload["report"] = {**report, "project_unavailable": True}
    elif report.get("project_unavailable"):
        payload["report"] = {k: v for k, v in report.items() if k != "project_unavailable"}
    if live:
        payload["live"] = True
    return payload


def write_session(report: dict, path: Path, live: bool = False) -> Path:
    """Write a dedicated single-session dashboard to `path`, and return it."""
    return _atomic_write(session_page(report, live=live), path)


def session_page(report: dict, live: bool = False) -> str:
    """Render the self-contained single-file Single-Session React UI HTML."""
    return _render_html(session_payload(report, live=live), "HarnessTax")
