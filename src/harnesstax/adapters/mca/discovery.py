"""Storage paths, session/subagent discovery across all 3 MCA eras, and portable blob loading."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

from .. import read_jsonl


def data_dir() -> Path:
    """Where MCA keeps its sessions and blobs: $MCA_DATA_DIR, else $XDG_DATA_HOME/mca, else ~/.local/share/mca."""
    own = (os.environ.get("MCA_DATA_DIR") or "").strip()
    if own:
        return Path(own).expanduser()
    base = (os.environ.get("XDG_DATA_HOME") or "").strip()
    root = Path(base).expanduser() if base else Path.home() / ".local" / "share"
    return root / "mca"


def sessions_dir() -> Path:
    """Folder holding `<projectKey>/<sessionId>.jsonl` transcripts."""
    return data_dir() / "sessions"


def project_unavailable(report: dict) -> bool:
    """Check local MCA projects at display time. Imported transcripts may refer to another host."""
    if report.get("harness") != "MCA" or not isinstance(report.get("cwd"), str):
        return False
    cwd = Path(report["cwd"])
    if not cwd.is_absolute() or not Path(report["path"]).is_relative_to(sessions_dir()):
        return False
    try:
        return not cwd.is_dir()
    except (OSError, ValueError):
        return True


def read_header(path: Path) -> dict:
    """First line of an MCA transcript (its `session` header), or {} if unreadable."""
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            row = json.loads(f.readline())
    except (OSError, ValueError):
        return {}
    return row if isinstance(row, dict) and row.get("type") == "session" else {}


def is_mca_header(row: dict) -> bool:
    """Whether a line-1 JSON dict is an MCA session header (distinct from Pi's `type: "session"`)."""
    if row.get("type") != "session":
        return False
    return "mca" in row or (isinstance(row.get("id"), str) and row["id"].startswith("ses_"))


CATEGORIES = ("main", "fork", "subagent", "worker", "experiment", "other")
CREW_TITLE = re.compile(
    r"mca-crew(?: (?:scout|review|implement) [0-9]{8}-[0-9]{6}-[0-9a-f]{4}"
    r"|(?: [^ ]+)? · (?:scout|review|implement)(?: .+)? · [0-9a-f]{4})"
)


# Exact wire signatures from Escape's fake_model.py and MCA's tui-preview/mock-llm.mjs.
# Real and simulated runs can share model IDs, experiment tags, folders and prices.
_SIMULATOR_IDS = re.compile(r"(gen-fake|gen-mock|chatcmpl-mock)-[0-9]+")


def simulation_marker(request: dict) -> str | None:
    """Report bounded evidence without storing arbitrary upstream names or response IDs."""
    upstream = request.get("upstream")
    if upstream in ("FakeModel", "MockProvider", "MockHostA", "MockHostB", "HostA", "HostB"):
        return upstream
    rid = request.get("responseId")
    if rid in ("gen-mock", "chatcmpl-abc"):
        return rid
    if isinstance(rid, str) and (match := _SIMULATOR_IDS.fullmatch(rid)):
        return match[1] + "-N"
    return None


def fork_boundary(header: dict) -> int:
    parent = header.get("parent")
    if isinstance(parent, dict) and parent.get("id") and type(parent.get("seq")) is int:
        return max(0, parent["seq"])
    return 0


def category(header: dict, title: str = "") -> str:
    """Honor MCA's stored category, then apply its pre-category launch rules."""
    if header.get("category") in CATEGORIES:
        return header["category"]
    launch = header.get("launch")
    launch = launch if isinstance(launch, dict) else {}
    tags = launch.get("tags")
    tags = tags if isinstance(tags, dict) else {}

    def label(key):
        value = tags.get(key)
        return value.strip() if isinstance(value, str) else ""

    if label("host") == "mca" and label("launcher") == "subagent":
        return "subagent"
    if label("launcher") == "mca-crew":
        return "worker"
    if label("experiment"):
        return "experiment"
    if CREW_TITLE.fullmatch(title) or "/.mca-crew/worktrees/" in (header.get("cwd") or ""):
        return "worker"
    if (header.get("parent") or {}).get("id"):
        return "fork"
    if launch.get("preset") or launch.get("parentSessionId") or any(label(k) for k in ("host", "launcher", "host_session")):
        return "other"
    return "main"


def is_subagent_header(header: dict) -> bool:
    return category(header) == "subagent"


def own_rows(rows: list[dict], header: dict):
    """A fork copies the source's line numbers, even when a partial fork leaves gaps."""
    boundary = fork_boundary(header)
    for row in rows:
        if not boundary or row.get("seq", boundary + 1) > boundary:
            yield row


def is_subagent(path: Path) -> bool:
    """Whether `path` is an inline MCA subagent transcript (rolled up into its parent, never top-level)."""
    return is_subagent_header(read_header(path))


def rolled_up(path: Path, header: dict | None = None) -> bool:
    """A child with a missing declared parent must remain discoverable on its own."""
    header = header or read_header(path)
    if not is_subagent_header(header):
        return False
    launch = header.get("launch") or {}
    parent = launch.get("parentSessionId") or (launch.get("tags") or {}).get("host_session")
    return not parent or (path.parent / f"{parent}.jsonl").is_file()


def sessions() -> list[Path]:
    """Every top-level MCA session transcript (excluding `.trash/`, `index.jsonl`, and inline subagents)."""
    root = sessions_dir()
    if not root.is_dir():
        return []
    found = []
    for f in sorted(root.glob("*/*.jsonl")):
        if ".trash" in f.parts or f.name == "index.jsonl":
            continue
        header = read_header(f)
        if not is_mca_header(header) or rolled_up(f, header):
            continue
        found.append(f)
    return found


def find(cwd: str) -> Path | None:
    """Most recently modified top-level MCA session whose recorded `cwd` matches `cwd`."""
    abs_cwd = os.path.abspath(cwd)
    real_cwd = os.path.realpath(cwd)
    matches = []
    for f in sessions():
        hcwd = read_header(f).get("cwd")
        if not isinstance(hcwd, str) or not hcwd:
            continue
        if os.path.abspath(hcwd) == abs_cwd or os.path.realpath(hcwd) == real_cwd:
            matches.append(f)
    return max(matches, key=lambda p: p.stat().st_mtime, default=None)


def read_blob(session_path: Path, ref: dict) -> str | None:
    """Resolve a `BlobRef` from the archive's own `blobs/` folder first, else `$MCA_DATA_DIR/blobs/`."""
    sha = ref.get("blob")
    if not isinstance(sha, str) or not sha:
        return None
    # <root>/sessions/<projectKey>/<id>.jsonl -> <root>/blobs/<sha>
    candidates = [session_path.parent.parent.parent / "blobs" / sha, data_dir() / "blobs" / sha]
    for cand in candidates:
        if cand.is_file():
            try:
                return cand.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
    return None


def discover_subagents(path: Path, rows: list[dict], header: dict) -> list[tuple[str, str, str, Path]]:
    """Find inline subagent child sessions for `path` across all 3 eras, deduped by child session ID:
      - Era 3: `subagent` start/end lifecycle lines
      - Era 2: `subagent` tool result JSON (`ok: true`, `session: "ses_..."`)
      - Era 2 orphan fallback: sibling `ses_*.jsonl` headers pointing back via `parentSessionId` / `host_session`
    """
    found: dict[str, tuple[str, str, Path]] = {}  # child_id -> (role, description, child_path)
    parent_id = header.get("id") or path.stem
    call_descs: dict[str, str] = {}

    def record(child_id: str, role: str, desc: str) -> None:
        if not child_id or child_id == parent_id:
            return
        if child_id in found:
            old_role, old_desc, cpath = found[child_id]
            found[child_id] = (old_role or role, old_desc or desc, cpath)
        else:
            found[child_id] = (role, desc, path.parent / f"{child_id}.jsonl")

    for r in own_rows(rows, header):
        kind = r.get("type")
        if kind == "request":
            msg = r.get("message") or {}
            for tc in msg.get("tool_calls") or []:
                fn = tc.get("function") or {}
                if fn.get("name") == "subagent":
                    call_descs[tc.get("id") or ""] = _extract_subagent_desc(fn.get("arguments"))
        elif kind == "subagent" and r.get("event") == "start":
            sid = r.get("session")
            if isinstance(sid, str):
                record(sid, str(r.get("agent") or ""), str(r.get("description") or ""))
        elif kind == "message":
            msg = r.get("message") or {}
            if msg.get("role") != "tool":
                continue
            raw_content = msg.get("content")
            if isinstance(raw_content, dict) and "blob" in raw_content:
                raw_content = read_blob(path, raw_content)
            if not isinstance(raw_content, str) or '"session"' not in raw_content:
                continue
            try:
                parsed = json.loads(raw_content)
            except ValueError:
                continue
            if (isinstance(parsed, dict) and parsed.get("ok") is True
                    and isinstance(parsed.get("session"), str) and parsed["session"].startswith("ses_")
                    and isinstance(parsed.get("agent"), str)):
                desc = call_descs.get(msg.get("tool_call_id") or "", "")
                record(parsed["session"], parsed["agent"], desc)

    if path.parent.is_dir():
        for sibling in sorted(path.parent.glob("ses_*.jsonl")):
            if sibling == path:
                continue
            sh = read_header(sibling)
            if not is_subagent_header(sh):
                continue
            launch = sh.get("launch") or {}
            tags = launch.get("tags") or {}
            if launch.get("parentSessionId") == parent_id or tags.get("host_session") == parent_id:
                sid = sh.get("id") or sibling.stem
                record(str(sid), str(tags.get("role") or "subagent"), "")

    return [(cid, role, desc, cpath) for cid, (role, desc, cpath) in found.items()]


def subagent_logs(path: Path) -> list[Path]:
    """Child subagent transcript files belonging to `path` (for cache invalidation in `logs.read_with`)."""
    rows = read_jsonl(path)
    header = next((r for r in rows if r.get("type") == "session"), {})
    return [child_path for _, _, _, child_path in discover_subagents(path, rows, header) if child_path.is_file()]


def _extract_subagent_desc(arguments) -> str:
    if isinstance(arguments, str):
        try:
            arguments = json.loads(arguments)
        except ValueError:
            return ""
    return str(arguments.get("description") or "") if isinstance(arguments, dict) else ""
