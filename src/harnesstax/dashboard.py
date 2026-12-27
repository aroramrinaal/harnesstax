"""The dashboard: one self-contained offline HTML page over every session on this host.

The React + TypeScript UI lives in `src/dashboard-ui/` and is bundled by esbuild into
`src/harnesstax/dashboard_assets/bundle.{js,css}`. This module serializes the session summary and
per-session reports as XSS-safe JSON and embeds them alongside the compiled bundle into a single
HTML file with zero runtime network or Node.js dependencies.
"""

from __future__ import annotations

import json
import os
from datetime import datetime
from functools import cache
from pathlib import Path

from . import prices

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


def write(summary: dict, reports: list[dict], path: Path, notes: list[str], where: str = "on this host") -> Path:
    """Write the dashboard to `path`, and return it. Written to a sibling temp file first and swapped
    atomically with owner-only permissions (`0o600`)."""
    if path.parent == prices.home():
        prices.private_home()
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(f".{path.name}.{os.getpid()}.part")
    with os.fdopen(os.open(part, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8",
                   errors="replace") as f:
        f.write(page(summary, reports, notes, where))
    os.replace(part, path)
    return path


def page(summary: dict, reports: list[dict], notes: list[str], where: str = "on this host") -> str:
    """Render the self-contained single-file React dashboard HTML."""
    css, js = _assets()
    now = datetime.now()
    payload = {
        "summary": summary,
        "reports": {r["path"]: r for r in reports},
        "notes": list(notes),
        "where": where,
        "made": f"{now:%b} {now.day}, {now.year} at {now:%H:%M}",
    }
    data_json = _safe_json(payload)
    # Escape any closing script tag inside the minified JS bundle just in case.
    safe_js = js.replace("</script>", "<\\/script>")
    return (
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        "<title>HarnessTax</title>\n"
        f"<style>\n{css}\n</style>\n"
        "</head>\n"
        "<body>\n"
        '<div id="root"></div>\n'
        f'<script id="harnesstax-data" type="application/json">{data_json}</script>\n'
        f"<script>\n{safe_js}\n</script>\n"
        "</body>\n"
        "</html>\n"
    )
