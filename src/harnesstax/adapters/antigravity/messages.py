"""Turning a transcript's steps into items: what the user, the tools and Antigravity put in the context."""

from __future__ import annotations

import re

from ...session import CHARS_PER_TOKEN, Item, ToolCall
from .. import canonical, label
from .store import SENDER

IMAGE_TOKENS = 1100  # about what an image adds to a Gemini call's input
# The transcript writes a tool output's times twice; the model sees them once.
TIMES_TWICE = re.compile(r"\ACreated At: [^\n]*\nCompleted At: [^\n]*\n(?=Created At: )")
REQUEST = re.compile(r"<USER_REQUEST>.*?</USER_REQUEST>", re.S)  # what the user typed; the rest Antigravity adds
# Argument names of Antigravity's tools, as `label` knows them
ARGUMENTS = {"commandline": "command", "intention": "description", "role": "description"}


def content(row: dict) -> str:
    """The text of a step, as the model sees it."""
    return TIMES_TWICE.sub("", row.get("content") or "")


def size(row: dict) -> int:
    """The length of a step, with its images, in characters."""
    images = [m for m in row.get("media") or [] if str(m.get("mime_type")).startswith("image/")]
    return len(content(row)) + int(len(images) * IMAGE_TOKENS * CHARS_PER_TOKEN)


def user_items(row: dict) -> list[Item]:
    """A user's message: what they typed, with their images, and what Antigravity adds to it (the time, open files)."""
    text = content(row)
    typed = sum(len(m) for m in REQUEST.findall(text))
    added = len(text) - typed if typed else 0
    items = [Item("user", size(row) - added)]
    return items + [Item("instructions", added, "added to your messages")] if added else items


def system_items(row: dict, agents: set[str], own: str, started_at: dict[int, ToolCall]) -> list[Item]:
    """A system message: the result of a command left running in the background, which is the output of the call that
    started it; a message from another agent; or a notice of Antigravity's."""
    text = content(row)
    sender = SENDER.search(text)
    if sender and sender.group(2):  # a task is named after the step of the call that started it
        call = started_at.get(int(sender.group(2)))
        return [Item("tool_output", len(text), call.name if call else "", call.label if call else "background task")]
    if sender and sender.group(1) != own and sender.group(1) in agents:
        return [Item("agent_message", len(text))]
    return [Item("instructions", len(text), "notices")]


def tool_call(agent: str, call: dict) -> ToolCall:
    """A tool call of a response, with the item that holds it."""
    name, args = str(call.get("name") or "tool"), call.get("args") or {}
    known = {ARGUMENTS.get(k.lower(), k.lower()): v for k, v in args.items()} if isinstance(args, dict) else args
    text, about = canonical(args), label(known)
    return ToolCall(agent, name, text, about, request=Item("response", len(name) + len(text), name, about))
