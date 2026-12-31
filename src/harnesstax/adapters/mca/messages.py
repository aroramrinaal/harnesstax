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
    r"<(mca-(?:mode(?:-change)?|subagents|worker-paths|subagent-request)|skill_content)\b[^>]*>.*?</\1>",
    re.S,
)
_NOTICE_NAMES = {
    "mca-mode": "mode notice",
    "mca-mode-change": "mode notice",
    "mca-subagents": "subagent policy",
    "mca-worker-paths": "worker scope",
    "mca-subagent-request": "subagent mention",
    "skill_content": "skill",  # a skill started with `/skill`: its SKILL.md, not what the user typed
}
# How a user message that no user wrote begins (`TOOL_IMAGES_TEXT` in `src/agent.ts`, `NOTE_HEADER` in
# `src/cli/runtime/steering.ts`).
_TOOL_IMAGES = "Images opened by the tool calls above, "
_RELAYED_NOTE = "[Relayed note, possibly from another agent"

# What MCA appends to its own system prompt (`src/cli/runtime/task/shell.ts`), in this order.
_PROJECT = "\n\nWorkspace project instructions (scoped guidance):\n"
_SKILLS = "\n\nAvailable Agent Skills (Tier 1 catalog)"
_SKILLS_END = "</available_skills>"


class BlobNotes(Protocol):
    missing_blobs: int


@dataclass
class Slot:
    """One MCA conversation message slot in history, holding 1+ HarnessTax items."""

    items: list[Item]
    tool_call_id: str | None = None  # set on `role: "tool"` messages so Stage-1 mask can replace them in place
    call_ids: tuple[str, ...] | None = None  # the tool calls an assistant reply asked for; None on any other message


# What MCA puts in the history when a task stops early (`STOPPED_TOOL_RESULT` and `DECLINED_STEP_NOTICE` in its
# `src/agent.ts`). The next request sends these, but the transcript has no line for them.
_STOPPED_TOOL_RESULT = json.dumps({
    "ok": False,
    "error": "Stopped before it finished: the run ended while this call was running. Its effects, if any, are unknown; "
             "check before relying on them.",
}, separators=(",", ":"))
_DECLINED_STEP_NOTICE = (
    "MCA runtime notice. The step after this point was left out of the conversation, because the model's safety check "
    "declined it. Changes its tool calls made are still in place; check before relying on them."
)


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
            items.extend(prefixes.get(*piece) for piece in _system_pieces(sys_text))

    return items, tools_logged


def _system_pieces(text: str) -> list[tuple[str, str, str]]:
    """Split a system text into MCA's own prompt and the instructions after it: the project's files (AGENTS.md) and the
    skills list. Returns (part, name, text), in order; together the texts are the whole."""
    pieces: list[tuple[str, str, str]] = []
    start = text.find(_PROJECT)
    if start >= 0:
        try:
            # The files are one JSON array, so nothing written in them can end it early.
            _, end = json.JSONDecoder().raw_decode(text, start + len(_PROJECT))
        except ValueError:
            pass
        else:
            pieces += [("system", "", text[:start]), ("instructions", "project instructions", text[start:end])]
            text = text[end:]
    start = 0 if text.startswith(_SKILLS) else -1 if pieces else text.find(_SKILLS)
    end = text.find(_SKILLS_END, start)
    if start >= 0 and end >= 0:
        end += len(_SKILLS_END)
        pieces += [("system", "", text[:start]), ("instructions", "skills list", text[start:end])]
        text = text[end:]
    pieces.append(("system", "", text))
    return [piece for piece in pieces if piece[2]]


def message_slot(path: Path, msg: dict, open_tools: dict[str, ToolCall], notes: BlobNotes, *,
                 from_agent: bool = False, before: Slot | None = None) -> Slot | None:
    """Convert an MCA `message` line (`user` or `tool`) into a `Slot`. `from_agent`: the user messages are an agent's, as
    in a subagent. `before` is the message it follows."""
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
        content = msg.get("content")
        opening = content if isinstance(content, str) else next(
            (p["text"] for p in content or [] if isinstance(p, dict) and isinstance(p.get("text"), str)), "")
        items = _user_items(content)
        if opening.startswith(_TOOL_IMAGES):  # what the tool calls before it opened, so it is their output
            last = before.items[0] if before and before.tool_call_id is not None else None
            for item in items:
                item.part, item.name, item.label = "tool_output", last.name if last else "", last.label if last else ""
        elif from_agent or opening.startswith(_RELAYED_NOTE):
            for item in items:
                if item.part == "user":
                    item.part = "agent_message"
        return Slot(items) if items else None

    return None


def reply_slot(msg: dict, items: list[Item]) -> Slot:
    """An assistant reply that joined the history."""
    calls = [tc for tc in msg.get("tool_calls") or [] if isinstance(tc, dict)]
    return Slot(items, call_ids=tuple(str(tc.get("id") or "") for tc in calls))


def complete_history(path: Path, slots: list[Slot], open_tools: dict[str, ToolCall], notes: BlobNotes) -> list[Slot]:
    """The history a stopped task leaves: each call of its last reply without a result gets MCA's stand-in, after the
    results that did come (MCA's `completeHistory`)."""
    last = _last_reply(slots)
    if last is None:
        return slots
    end = last + 1
    while end < len(slots) and slots[end].tool_call_id is not None:
        end += 1
    answered = {slot.tool_call_id for slot in slots[last + 1 : end]}
    missing = [cid for cid in slots[last].call_ids or () if cid not in answered]
    stand_ins = [message_slot(path, {"role": "tool", "tool_call_id": cid, "content": _STOPPED_TOOL_RESULT},
                              open_tools, notes) for cid in missing]
    return slots[:end] + [slot for slot in stand_ins if slot] + slots[end:]


def accepted_history(slots: list[Slot]) -> list[Slot]:
    """The history without the step a safety check declined, and MCA's notice in its place (`acceptedHistory`)."""
    last = _last_reply(slots)
    if last is None:
        return slots
    end = last if slots[last].call_ids else last + 1
    return slots[:end] + [Slot([Item("instructions", len(_DECLINED_STEP_NOTICE), name="runtime notice")])]


def _last_reply(slots: list[Slot]) -> int | None:
    return next((i for i in range(len(slots) - 1, -1, -1) if slots[i].call_ids is not None), None)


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
