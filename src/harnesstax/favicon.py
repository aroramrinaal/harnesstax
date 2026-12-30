"""The HarnessTax coin as the icon of every page: `public/harnesstax-logo.png` at 64 by 64 pixels.

Pages carry it inside them, so that a dashboard opened as a file shows it too, with nothing to fetch."""

from __future__ import annotations

import base64
from functools import cache
from pathlib import Path

_FILE = Path(__file__).with_name("dashboard_assets") / "favicon.png"


@cache
def png() -> bytes:
    """The icon, or nothing where its file is missing: a page without an icon still works."""
    try:
        return _FILE.read_bytes()
    except OSError:
        return b""


def link() -> str:
    """The `<link>` that gives a page the icon, or nothing where there is none."""
    data = base64.b64encode(png()).decode("ascii")
    return f'<link rel="icon" type="image/png" href="data:image/png;base64,{data}">' if data else ""
