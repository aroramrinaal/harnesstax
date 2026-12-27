"""Where Antigravity keeps its conversations, and finding them and their subagents.

Under a data folder, each conversation has a transcript, `brain/<id>/.system_generated/logs/transcript_full.jsonl`,
and a database, `conversations/<id>.db`. `conversation_summaries.db` lists every conversation, with its workspace
and its parent. A subagent is a conversation of its own.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import sqlite3
import tempfile
from contextlib import closing, contextmanager
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from urllib.parse import unquote, urlparse

from .. import read_jsonl

TRANSCRIPT = "transcript_full.jsonl"  # beside it: transcript.jsonl, with texts cut short, and both again in chunks/
LOGS = Path(".system_generated", "logs")
ID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
SENDER = re.compile(rf"\bsender=({ID})(?:/task-(\d+))?")  # who a system message is from: an agent, or its task
STARTED = re.compile(rf'"conversationId":\s*"({ID})"')  # in the output of invoke_subagent


@dataclass(frozen=True)
class Summary:
    """What conversation_summaries.db says of a conversation."""

    parent: str = ""
    kind: str = ""  # a subagent's type, such as "browser"
    folders: tuple[str, ...] = ()


def data_dir() -> Path:
    """Antigravity's data folder: $ANTIGRAVITY_DATA_DIR, else ~/.gemini/antigravity."""
    own = (os.environ.get("ANTIGRAVITY_DATA_DIR") or "").strip()
    return Path(own).expanduser() if own else Path.home() / ".gemini" / "antigravity"


def transcript(root: Path, conversation: str) -> Path:
    """A conversation's transcript under a data folder."""
    return root / "brain" / conversation / LOGS / TRANSCRIPT


def conversation_id(path: Path) -> str:
    """The conversation a transcript belongs to: every transcript has the same name, so its folder tells. (A copy
    kept elsewhere has only its own name.)"""
    return path.absolute().parents[2].name if _in_place(path) else path.stem


def root_of(path: Path) -> Path:
    """The data folder a transcript is in."""
    return path.absolute().parents[4] if _in_place(path) else path.absolute().parent


def _in_place(path: Path) -> bool:
    """Whether a file is where Antigravity writes a conversation's transcripts."""
    folders = path.absolute().parent.parts
    return folders[-2:] == LOGS.parts and folders[-4:-3] == ("brain",)


def database(path: Path) -> Path:
    """The database of a transcript's conversation."""
    return root_of(path) / "conversations" / f"{conversation_id(path)}.db"


def is_row(row: dict) -> bool:
    """Whether a log's entry is a step of an Antigravity transcript."""
    return "step_index" in row and "source" in row and "type" in row


def is_transcript(path: Path) -> bool:
    """Whether a file is a conversation's full transcript, not one of the copies Antigravity keeps beside it."""
    return path.name == TRANSCRIPT and _in_place(path)


def sessions() -> list[Path]:
    """The transcript of every conversation, except subagents'."""
    found = sorted(data_dir().glob(f"brain/*/{LOGS.as_posix()}/{TRANSCRIPT}"))
    return [f for f in found if not is_subagent(f)]


def find(cwd: str) -> Path | None:
    """The latest conversation whose workspace is `cwd`."""
    here = os.path.realpath(cwd)
    listed = summaries(data_dir())
    found = [f for f in sessions()
             if here in map(os.path.realpath, listed.get(conversation_id(f), Summary()).folders)]
    return max(found, key=lambda f: f.stat().st_mtime, default=None)


def is_subagent(path: Path) -> bool:
    """Whether a transcript is a subagent's."""
    return bool(parent(path))


def parent(path: Path) -> str:
    """The conversation that started this one, or "". When the summaries do not list it (a copied folder, say), its
    first step tells: a subagent's is a message from its parent, not a user's prompt."""
    own = conversation_id(path)
    listed = summaries(root_of(path)).get(own)
    if listed:
        return listed.parent
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            first = json.loads(f.readline())
    except (OSError, ValueError):
        return ""
    if not isinstance(first, dict) or first.get("type") != "SYSTEM_MESSAGE":
        return ""
    sender = SENDER.search(str(first.get("content") or ""))
    return sender.group(1) if sender and sender.group(1) != own else ""


def subagents(path: Path) -> list[tuple[str, Path]]:
    """The subagents of a conversation, and theirs, each as (its parent's id, its transcript); parents come first.
    The summaries name them; for a conversation they do not list, the outputs of its tool calls do."""
    root = root_of(path)
    listed = summaries(root)
    seen, found, queue = {conversation_id(path)}, [], [path]
    for log in queue:  # grows as subagents are found
        own = conversation_id(log)
        children = [c for c, s in listed.items() if s.parent == own] if own in listed else _started(log)
        for child in children:
            file = transcript(root, child)
            if child not in seen and file.is_file():
                seen.add(child)
                found.append((own, file))
                queue.append(file)
    return found


def files(path: Path) -> list[Path]:
    """The files besides its transcript that a conversation's report reads: its database, and its subagents'
    transcripts and databases. (Not the summaries: they change with every conversation.)"""
    transcripts = [log for _, log in subagents(path)]
    databases = [Path(f"{database(log)}{end}") for log in [path, *transcripts] for end in ("", "-wal")]
    return transcripts + [f for f in databases if f.is_file()]


def _started(path: Path) -> list[str]:
    """The conversations a transcript's tool outputs say were started, in order."""
    return [i for row in read_jsonl(path) if row.get("type") == "GENERIC"
            and "Created the following subagent" in str(row.get("content") or "")
            for i in STARTED.findall(row["content"])]


def summaries(root: Path) -> dict[str, Summary]:
    """What conversation_summaries.db says of each conversation, by id; {} when it cannot be read."""
    file = root / "conversation_summaries.db"
    try:
        stamps = [f.stat().st_mtime_ns if f.exists() else 0 for f in (file, Path(f"{file}-wal"))]
    except OSError:
        return {}
    return _summaries(file, *stamps)


@cache
def _summaries(file: Path, _changed: int, _wal_changed: int) -> dict[str, Summary]:
    """The summaries, read again only once the file has changed."""
    try:
        with connect(file) as db:
            rows = db.execute("SELECT conversation_id, parent_conversation_id, agent_name, workspace_uris "
                              "FROM conversation_summaries ORDER BY last_modified_time").fetchall()
    except (OSError, sqlite3.Error):
        return {}
    return {i: Summary(up or "", kind or "", _folders(uris)) for i, up, kind, uris in rows}


def _folders(uris: str) -> tuple[str, ...]:
    """The folders of a JSON list of file:// addresses."""
    try:
        listed = json.loads(uris or "[]")
    except ValueError:
        return ()
    return tuple(folder(u) for u in listed if isinstance(u, str)) if isinstance(listed, list) else ()


def folder(uri: str) -> str:
    """The path of a file:// address."""
    return unquote(urlparse(uri).path) if uri.startswith("file://") else uri


@contextmanager
def connect(file: Path):
    """Open a database to read it, leaving Antigravity's own files alone. While the app runs, the newest rows are in
    a write-ahead log (-wal): then read a copy of both, since opening the original would write beside it."""
    if not file.is_file():
        raise FileNotFoundError(file)
    wal = Path(f"{file}-wal")
    if not wal.is_file() or not wal.stat().st_size:
        with closing(sqlite3.connect(f"{file.absolute().as_uri()}?immutable=1", uri=True)) as db:
            yield db
        return
    with tempfile.TemporaryDirectory(prefix="harnesstax-") as folder_:
        copy = Path(folder_, file.name)
        shutil.copyfile(file, copy)
        shutil.copyfile(wal, f"{copy}-wal")
        with closing(sqlite3.connect(copy)) as db:
            yield db
