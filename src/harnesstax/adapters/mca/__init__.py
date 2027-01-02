"""MCA (minimal-coding-agent) session adapter package.

Layout:
  discovery.py   storage paths, top-level & 3-era subagent discovery, portable blob reader
  messages.py    context blobs, `<mca-*>` runtime notice splitting, assistant replies, Usage math
  pricing.py     4-tier price resolution (user overrides, provider catalog, bundled prices, logged-cost fallback)
  prices.json    provider-aware API-equivalent USD price tables (including OpenCode Go & Sarvam INR)
  endings.py     how each task ended, and the user's stops
  side_costs.py  session titles and Auto mode's checks: what they cost, and what the checks decided
  replay.py      per-agent transcript replay state machine (tasks, rollbacks, 2-stage compaction)
"""

from __future__ import annotations

from pathlib import Path

from ...formatting import plural
from ...session import Agent, Session
from .. import Interned, read_jsonl
from .discovery import (
    category,
    own_rows,
    data_dir,
    discover_subagents,
    find,
    is_mca_header,
    is_subagent,
    is_subagent_header,
    rolled_up,
    sessions,
    sessions_dir,
    simulation_marker,
    subagent_logs,
)
from .endings import endings
from .pricing import INR_PER_USD
from .replay import Notes, load_agent
from .side_costs import add_up, auto_mode, side_costs

__all__ = [
    "INR_PER_USD",
    "data_dir",
    "find",
    "is_mca_header",
    "is_subagent",
    "is_subagent_header",
    "load",
    "rolled_up",
    "sessions",
    "sessions_dir",
    "subagent_logs",
]


def _metadata(header: dict, rows: list[dict]) -> dict:
    title = next((r.get("title") for r in reversed(rows) if r.get("type") == "title"), "")
    local = list(own_rows(rows, header))
    requests = [r for r in local if r.get("type") == "request"]
    auxiliary = [q for row in local if row.get("type") == "compaction"
                 for q in row.get("requests") or [] if isinstance(q, dict)]
    markers = [marker for req in requests + auxiliary if (marker := simulation_marker(req))]
    fake = len(markers)
    last = requests[-1] if requests else {}
    model = last.get("model") or header.get("model")
    launch = header.get("launch") or {}
    return {
        "category": category(header, title if isinstance(title, str) else ""),
        "finish": last.get("finishReason"),
        "simulated_calls": fake,
        "simulation_markers": sorted(set(markers)),
        "simulated_only": bool(fake and fake == len(requests) + len(auxiliary)),
        "forked_from": (header.get("parent") or {}).get("id"),
        "parent_session": launch.get("parentSessionId") or (launch.get("tags") or {}).get("host_session"),
        "created": header.get("t") or "", "attempts": len(requests),
        "model": model.get("id") if isinstance(model, dict) else model,
        "provider": last.get("provider") or header.get("provider"),
        **endings(rows, header),
        **({"auto_mode": auto} if (auto := auto_mode(rows, header)) else {}),
    }


def load(path: str | Path) -> Session:
    """Read an MCA session transcript and any inline subagent transcripts it spawned."""
    path = Path(path)
    rows = read_jsonl(path)
    header = next((r for r in rows if r.get("type") == "session"), {})
    session_id = header.get("id") or path.stem
    session = Session("MCA", str(path), str(session_id), [], {"main": Agent("main", "main")}, [])
    session.cwd = header.get("cwd") or ""
    session.mca = _metadata(header, rows)
    prefixes = Interned()
    notes = Notes()

    if not session.mca["simulated_only"]:
        session.side_costs += side_costs(rows, header, "main")
    tools_logged = load_agent(path, rows, header, "main", "main", session, prefixes, notes)

    for child_id, role_name, description, child_path in discover_subagents(path, rows, header):
        if not child_path.is_file():
            continue
        child_rows = read_jsonl(child_path)
        child_header = next((r for r in child_rows if r.get("type") == "session"), {})
        meta = _metadata(child_header, child_rows)
        meta.update(category="subagent", parent_session=session.id)
        session.mca.setdefault("children", {})[child_id] = meta
        if meta["simulated_only"]:
            continue
        if not role_name:
            tags = (child_header.get("launch") or {}).get("tags") or {}
            role_name = tags.get("role") or "subagent"
        session.side_costs += side_costs(child_rows, child_header, child_id)
        session.agents[child_id] = Agent(child_id, role_name, "main", description)
        child_tools = load_agent(child_path, child_rows, child_header, child_id, "subagent", session, prefixes, notes)
        tools_logged = tools_logged or child_tools

    children = [(session.agents[child_id], c["auto_mode"]) for child_id, c in session.mca.get("children", {}).items()
                if c.get("auto_mode") and not c["simulated_only"]]
    if auto := add_up(session.mca.get("auto_mode"), children):
        session.mca["auto_mode"] = auto
        if auto["unpriced"]:
            session.notes.append(f"{plural(auto['unpriced'], 'Auto mode check')} came back without a price, so the "
                                 "checks cost at least what is shown.")
    fake = session.mca["simulated_calls"] + sum(
        child["simulated_calls"] for child in session.mca.get("children", {}).values()
    )
    if fake:
        session.notes.append(f"Excluded {fake} simulated MCA request{'s' if fake != 1 else ''} from usage and cost.")
    session.tool_defs_logged = tools_logged
    session.notes.extend(notes.render())
    return session
