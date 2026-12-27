"""MCA (minimal-coding-agent) session adapter package.

Layout:
  discovery.py   storage paths, top-level & 3-era subagent discovery, portable blob reader
  messages.py    context blobs, `<mca-*>` runtime notice splitting, assistant replies, Usage math
  pricing.py     4-tier price resolution (user overrides, provider catalog, bundled prices, logged-cost fallback)
  prices.json    provider-aware API-equivalent USD price tables (including OpenCode Go & Sarvam INR)
  replay.py      per-agent transcript replay state machine (tasks, rollbacks, 2-stage compaction)
"""

from __future__ import annotations

from pathlib import Path

from ...session import Agent, Session
from .. import Interned, read_jsonl
from .discovery import (
    data_dir,
    discover_subagents,
    find,
    is_mca_header,
    is_subagent,
    is_subagent_header,
    sessions,
    sessions_dir,
    subagent_logs,
)
from .pricing import INR_PER_USD
from .replay import Notes, load_agent

__all__ = [
    "INR_PER_USD",
    "data_dir",
    "find",
    "is_mca_header",
    "is_subagent",
    "is_subagent_header",
    "load",
    "sessions",
    "sessions_dir",
    "subagent_logs",
]


def load(path: str | Path) -> Session:
    """Read an MCA session transcript and any inline subagent transcripts it spawned."""
    path = Path(path)
    rows = read_jsonl(path)
    header = next((r for r in rows if r.get("type") == "session"), {})
    session_id = header.get("id") or path.stem
    session = Session("MCA", str(path), str(session_id), [], {"main": Agent("main", "main")}, [])
    session.cwd = header.get("cwd") or ""
    prefixes = Interned()
    notes = Notes()

    tools_logged = load_agent(path, rows, header, "main", "main", session, prefixes, notes)

    for child_id, role_name, description, child_path in discover_subagents(path, rows, header):
        if not child_path.is_file():
            continue
        child_rows = read_jsonl(child_path)
        child_header = next((r for r in child_rows if r.get("type") == "session"), {})
        if not role_name:
            tags = (child_header.get("launch") or {}).get("tags") or {}
            role_name = tags.get("role") or "subagent"
        session.agents[child_id] = Agent(child_id, role_name, "main", description)
        child_tools = load_agent(child_path, child_rows, child_header, child_id, "subagent", session, prefixes, notes)
        tools_logged = tools_logged or child_tools

    session.tool_defs_logged = tools_logged
    session.notes.extend(notes.render())
    return session
