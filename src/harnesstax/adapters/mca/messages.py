"""Parsing MCA `context`, `message`, assistant reply, and `usage` entries into HarnessTax `Item`s."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from ...session import CHARS_PER_TOKEN, Item, Session, ToolCall, Usage
from .. import IMAGE_TOKENS, Interned, canonical, chars, label
from .discovery import read_blob

# MCA runtime notices injected into user messages (`src/mode.ts`, `src/subagents/prompt.ts`).
_NOTICE_RE = re.compile(
    r"<(mca-(?:mode(?:-change)?|subagents|worker-paths|subagent-request))\b[^>]*>.*?</\1>",
    re.S,
)
_NOTICE_NAMES = {
    "mca-mode": "mode notice",
    "mca-mode-change": "mode notice",
    "mca-subagents": "subagent policy",
    "mca-worker-paths": "worker scope",
    "mca-subagent-request": "subagent mention",
}


class BlobNotes(Protocol):
    missing_blobs: int


@dataclass
class Slot:
    """One MCA conversation message slot in history, holding 1+ HarnessTax items."""

    items: list[Item]
    tool_call_id: str | None = None  # set on `role: "tool"` messages so Stage-1 mask can replace them in place


def context_items(path: Path, row: dict, prefixes: Interned, notes: BlobNotes) -> tuple[list[Item], bool]:
    """Turn a `context` line's system & tools blobs into interned prefix `Item`s."""
    items: list[Item] = []
    tools_logged = False

    tools_ref = row.get("tools")
    if isinstance(tools_ref, dict) and "blob" in tools_ref:
        raw_tools = read_blob(path, tools_ref)
        if raw_tools is None:
            notes.missing_blobs += 1
            items.append(Item("tool_defs", None))
        else:
            try:
                parsed = json.loads(raw_tools)
            except ValueError:
                parsed = None
            if isinstance(parsed, list):
                tools_logged = True
                for tool in parsed:
                    if not isinstance(tool, dict):
                        continue
                    fn = tool.get("function") if isinstance(tool.get("function"), dict) else tool
                    tname = str(fn.get("name") or "")
                    items.append(prefixes.get("tool_defs", tname, json.dumps(tool, ensure_ascii=False)))
            else:
                items.append(prefixes.get("tool_defs", "", raw_tools))

    sys_ref = row.get("system")
    if isinstance(sys_ref, dict) and "blob" in sys_ref:
        sys_text = read_blob(path, sys_ref)
        if sys_text is None:
            notes.missing_blobs += 1
            items.append(Item("system", None))
        else:
            items.append(prefixes.get("system", "", sys_text))

    return items, tools_logged


def message_slot(path: Path, msg: dict, open_tools: dict[str, ToolCall], notes: BlobNotes) -> Slot | None:
    """Convert an MCA `message` line (`user` or `tool`) into a `Slot`."""
    role = msg.get("role")
    if role == "tool":
        tid = str(msg.get("tool_call_id") or "")
        content = msg.get("content")
        if isinstance(content, dict) and "blob" in content:
            text = read_blob(path, content)
            if text is None:
                notes.missing_blobs += 1
            length = len(text) if text is not None else content.get("bytes")
        elif isinstance(content, str):
            length = len(content)
        else:
            length = chars(content)
        tc = open_tools.get(tid)
        item = Item("tool_output", length if isinstance(length, int) else None,
                    name=tc.name if tc else "", label=tc.label if tc else "")
        if tc is not None and tc.output is None:
            tc.output = item
        return Slot([item], tool_call_id=tid or None)

    if role == "user":
        items = _user_items(msg.get("content"))
        return Slot(items) if items else None

    return None


def _user_items(content) -> list[Item]:
    """Split a user message into `user` items and MCA runtime `<mca-*>` `instructions` items."""
    if isinstance(content, str):
        return _split_user_text(content)
    if isinstance(content, list):
        items: list[Item] = []
        for part in content:
            if not isinstance(part, dict):
                continue
            ptype = part.get("type")
            if ptype == "text" and isinstance(part.get("text"), str):
                items.extend(_split_user_text(part["text"]))
            elif ptype in ("image_url", "image", "input_image"):
                items.append(Item("user", int(IMAGE_TOKENS * CHARS_PER_TOKEN)))
        return items
    return [Item("user", chars(content))] if content else []


def _split_user_text(text: str) -> list[Item]:
    """Separate MCA runtime notice tags (`<mca-mode>`, `<mca-subagents>`, ...) from user text."""
    items: list[Item] = []
    pos = 0
    for m in _NOTICE_RE.finditer(text):
        before = text[pos : m.start()].strip()
        if before:
            items.append(Item("user", len(before)))
        tag = m.group(1)
        items.append(Item("instructions", len(m.group(0)), name=_NOTICE_NAMES.get(tag, "runtime notice")))
        pos = m.end()
    after = text[pos:].strip()
    if after:
        items.append(Item("user", len(after)))
    if not items and text:
        items.append(Item("user", len(text)))
    return items


def response_items(msg: dict, usage: Usage, agent_id: str,
                   open_tools: dict[str, ToolCall], session: Session | None) -> list[Item]:
    """Turn an assistant reply into HarnessTax `Item`s and register its `ToolCall`s."""
    items: list[Item] = []
    reasoning = msg.get("reasoning")
    details = msg.get("reasoning_details")
    if isinstance(reasoning, str) and reasoning:
        items.append(Item("reasoning", len(reasoning)))
    elif details:
        items.append(Item("reasoning", chars(details)))
    elif usage.reasoning:
        items.append(Item("reasoning", 0))

    content = msg.get("content")
    if isinstance(content, str) and content:
        items.append(Item("response", len(content)))

    for tc_raw in msg.get("tool_calls") or []:
        if not isinstance(tc_raw, dict):
            continue
        fn = tc_raw.get("function") if isinstance(tc_raw.get("function"), dict) else {}
        tname = str(fn.get("name") or "")
        targs = fn.get("arguments")
        args_str = targs if isinstance(targs, str) else json.dumps(targs or {}, ensure_ascii=False)
        it = Item("response", len(tname) + len(args_str), name=tname)
        items.append(it)
        if session is not None:
            tc = ToolCall(agent_id, tname, canonical(args_str), label(args_str), request=it)
            session.tool_calls.append(tc)
            cid = str(tc_raw.get("id") or "")
            if cid:
                open_tools[cid] = tc  # overwrite on reused call IDs (e.g. `call_0` in a later turn)
    return items


def stored_message_len(path: Path, msg, notes: BlobNotes) -> int | None:
    if not isinstance(msg, dict):
        return 0
    content = msg.get("content")
    if isinstance(content, str):
        return len(content)
    if isinstance(content, dict) and "blob" in content:
        text = read_blob(path, content)
        if text is None:
            notes.missing_blobs += 1
            return content.get("bytes")
        return len(text)
    return chars(content)


def parse_usage(u: dict | None) -> Usage:
    """Convert MCA `Usage` (where cachedTokens & cacheWriteTokens are subsets of promptTokens) to HarnessTax `Usage`."""
    if not isinstance(u, dict):
        return Usage()
    prompt = int(u.get("promptTokens") or 0)
    cached = min(int(u.get("cachedTokens") or 0), prompt)
    write = min(int(u.get("cacheWriteTokens") or 0), max(0, prompt - cached))
    fresh = max(0, prompt - cached - write)
    output = int(u.get("completionTokens") or 0)
    raw_reasoning = u.get("reasoningTokens")
    reasoning = int(raw_reasoning) if isinstance(raw_reasoning, (int, float)) else None
    return Usage(fresh=fresh, cache_read=cached, cache_write=write, cache_write_long=0,
                 output=output, reasoning=reasoning)
