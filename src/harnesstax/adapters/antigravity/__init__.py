"""Google Antigravity (desktop app) session adapter.

Layout:
  store.py      where conversations are kept; finding them, their workspace and their subagents
  protobuf.py   a reader for protobuf messages without their schema
  snapshot.py   what the database adds: system prompt, tool definitions, reasoning tokens, a subagent's type
  messages.py   transcript steps -> items (background tasks, messages between agents, images)
  replay.py     one agent's transcript -> model calls
  pricing.py    Google's list prices, by day (prices.json)

docs/adapters/ANTIGRAVITY.md describes the format.
"""

from __future__ import annotations

from pathlib import Path

from ...formatting import listing
from ...session import Agent, Session
from .. import Interned
from .replay import replay
from .snapshot import read
from .store import (
    TRANSCRIPT,
    conversation_id,
    data_dir,
    database,
    files,
    find,
    is_row,
    is_subagent,
    is_transcript,
    root_of,
    sessions,
    subagents,
    summaries,
)

__all__ = ["conversation_id", "data_dir", "files", "find", "is_row", "is_subagent", "is_transcript", "load", "sessions"]


def load(path: str | Path) -> Session:
    """Read a conversation and the subagents it started."""
    path = Path(path)
    if path.with_name(TRANSCRIPT).is_file():  # given the transcript whose texts are cut short
        path = path.with_name(TRANSCRIPT)
    own, listed = conversation_id(path), summaries(root_of(path))
    session = Session("Antigravity", str(path), own, [], {"main": Agent("main", "main")}, [])
    started = subagents(path)
    ids = {own} | {conversation_id(log) for _, log in started}
    prefixes, unread = Interned(), 0
    for parent, log in [("", path), *started]:
        conversation = conversation_id(log)
        snapshot = read(database(log), prefixes)
        known = listed.get(conversation)
        if log is path:
            agent = "main"
            session.cwd = snapshot.workspace or (known.folders[0] if known and known.folders else "")
            session.tool_defs_logged = snapshot.has_tools
        else:
            agent = conversation
            kind = snapshot.kind or (known.kind if known else "") or "subagent"
            session.agents[agent] = Agent(agent, kind, "main" if parent == own else parent, snapshot.name)
        unread += not snapshot.prefix
        replay(log, agent, conversation, snapshot, ids, session)
    session.notes += _notes(session, unread)
    return session


def _notes(session: Session, unread: int) -> list[str]:
    """What the report cannot know from these logs."""
    notes = []
    if unread:
        notes.append("Antigravity's database could not be read for part of this session: its system prompt and tool "
                     "definitions are shown together, and its reasoning tokens are estimated.")
    dearer = sorted({c.model for c in session.calls if c.price and c.price.cache_write > c.price.input
                     and c.model.startswith("gemini")})
    if dearer:
        notes.append(f"Antigravity does not log cache writes, which {listing(dearer, 4)} charges more for than fresh "
                     "input: the real cost may be higher.")
    return notes
