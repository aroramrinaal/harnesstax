"""What a conversation's database adds to its transcript: the system prompt and the tool definitions, the reasoning
tokens of each call, which tool call each output answers, and what a subagent is.

Each row of `gen_metadata` is one model call, as a protobuf message; only the latest keeps the prompt it sent.
"""

from __future__ import annotations

import json
import sqlite3
from collections import defaultdict, deque
from dataclasses import dataclass, field
from pathlib import Path

from ...session import Item
from .. import Interned, canonical
from .protobuf import every, number, text
from .store import connect, folder

# The fields of a call (gen_metadata.data)
SYSTEM, TOOLS, SECTIONS = (1, 1), (1, 8), (1, 16)
FRESH, OUTPUT, CACHED, REASONING = (1, 4, 2), (1, 4, 3), (1, 4, 5), (1, 4, 9)
# The fields of a step (steps.metadata): the tool call that it is the output of
TOOL, ARGS = (4, 2), (4, 3)
# The fields of a conversation (trajectory_metadata_blob.data)
WORKSPACE, KIND, NAME = (7,), (8, 1), (8, 2)
# The sections of the system prompt that carry the user's own rules, skills and plug-ins
INSTRUCTIONS = {"user_rules": "your rules", "skills": "skills", "featured_plugins": "plug-ins"}

Tokens = tuple[int, int, int]  # a call's fresh input, cache reads and output: how a transcript's call finds its row


@dataclass
class Snapshot:
    """What the database says of a conversation; empty when there is none that can be read."""

    prefix: list[Item] = field(default_factory=list)
    has_tools: bool = False
    reasoning: dict[Tokens, deque[int]] = field(default_factory=dict)
    answers: dict[int, tuple[str, str]] = field(default_factory=dict)  # by step: the name and arguments of its call
    workspace: str = ""
    kind: str = ""  # a subagent's type, such as "browser"
    name: str = ""  # what its parent called it

    def reasoning_of(self, call: Tokens) -> int | None:
        """The reasoning tokens of the next call with these counts, or None when the database does not have it."""
        left = self.reasoning.get(call)
        return left.popleft() if left else None


def read(file: Path, prefixes: Interned) -> Snapshot:
    """Read a conversation's database."""
    try:
        with connect(file) as db:
            rows = [r[0] or b"" for r in db.execute("SELECT data FROM gen_metadata ORDER BY idx")]
            answers = _answers(db)
            about = next((r[0] or b"" for r in db.execute("SELECT data FROM trajectory_metadata_blob")), b"")
    except (OSError, sqlite3.Error):
        return Snapshot()
    reasoning = defaultdict(deque)
    for row in rows:
        reasoning[number(row, *FRESH), number(row, *CACHED), number(row, *OUTPUT)].append(number(row, *REASONING))
    prompt = next((row for row in reversed(rows) if every(row, *SYSTEM)), b"")
    tools = _tools(prompt, prefixes)
    return Snapshot(tools + _system(prompt, prefixes), bool(tools), dict(reasoning), answers,
                    folder(text(about, *WORKSPACE)), text(about, *KIND), text(about, *NAME))


def _answers(db: sqlite3.Connection) -> dict[int, tuple[str, str]]:
    """The tool call that each step is the output of; {} when the database does not have the steps."""
    try:
        steps = db.execute("SELECT idx, metadata FROM steps").fetchall()
    except sqlite3.Error:
        return {}
    found = {}
    for index, data in steps:
        name = text(data or b"", *TOOL)
        if name:
            args = text(data, *ARGS)
            try:
                found[index] = name, canonical(json.loads(args) if args else {})
            except ValueError:
                continue
    return found


def _tools(prompt: bytes, prefixes: Interned) -> list[Item]:
    """The tool definitions: each a name, a description and a JSON schema."""
    return [prefixes.get("tool_defs", text(tool, 1), "".join(text(tool, n) for n in (1, 2, 3)))
            for tool in every(prompt, *TOOLS)]


def _system(prompt: bytes, prefixes: Interned) -> list[Item]:
    """The system prompt, section by section; whole when its sections are not named."""
    sections = [(text(s, 1), text(s, 2)) for s in every(prompt, *SECTIONS)]
    if not sections and prompt:
        sections = [("", text(prompt, *SYSTEM))]
    return [prefixes.get("instructions" if name in INSTRUCTIONS else "system", INSTRUCTIONS.get(name, ""), body)
            for name, body in sections]
