"""Replaying one agent's transcript: each response is a model call, and every other step adds to the context that the
next call sends."""

from __future__ import annotations

from pathlib import Path

from ...session import Call, CompactionEvent, Context, Item, Session, ToolCall, Usage
from .. import read_jsonl
from .messages import content, size, system_items, tool_call, user_items
from .pricing import price
from .snapshot import Snapshot


def replay(path: Path, agent: str, own: str, snapshot: Snapshot, agents: set[str], session: Session) -> None:
    """Add the calls of a transcript to the session, as those of `agent`. `own` is the conversation's id, and `agents`
    the ids of every conversation in the session, which may send it messages."""
    context = Context()
    prefix = snapshot.prefix or [Item("harness_prompt", None)]
    role = "main" if agent == "main" else "subagent"
    waiting: list[ToolCall] = []  # the last response's tool calls with no output yet
    started_at: dict[int, ToolCall] = {}  # tool calls by the step of their output, which names a background task
    model = ""
    sent = 0  # the agent's own calls so far

    for row in read_jsonl(path):
        kind = row.get("type")
        if kind == "PLANNER_RESPONSE":
            model = row.get("model") or model
            usage = _usage(row, snapshot)
            waiting = [tool_call(agent, c) for c in row.get("tool_calls") or []]
            session.tool_calls += waiting
            response = _said(row, usage) + [c.request for c in waiting]
            keep, new = context.take()
            session.calls.append(_call(row, agent, model, usage, role, prefix, keep, new, response))
            sent += bool(usage.input)
            items = response
        elif kind == "CHECKPOINT":  # a compaction: the request that wrote the summary, then the summary
            usage = _usage(row, snapshot)
            session.calls.append(_call(row, agent, model, usage, "auxiliary", [], len(context.items), [], []))
            session.compactions += 1
            session.compaction_events.append(CompactionEvent(agent, "summary", sent, used=usage.input,
                                                             aux_calls=[len(session.calls) - 1]))
            context.cut(0)
            items = [Item("summary", size(row))]
        elif kind == "GENERIC":
            call = _answered(waiting, snapshot.answers.get(row.get("step_index")))
            items = [Item("tool_output", size(row), call.name if call else "", call.label if call else "")]
            if call:
                call.output = items[0]
                started_at[row.get("step_index")] = call
        elif kind == "USER_INPUT":
            items = user_items(row)
        elif kind == "SYSTEM_MESSAGE":
            items = system_items(row, agents, own, started_at)
        else:  # an error, which the model is told of
            items = [Item("instructions", size(row), "errors")] if content(row) else []
        for item in items:
            context.append(item)


def _answered(waiting: list[ToolCall], known: tuple[str, str] | None) -> ToolCall | None:
    """Take the call that an output answers from those waiting: the one the database names, since calls made together
    can finish in another order; else the first."""
    at = next((i for i, c in enumerate(waiting) if (c.name, c.args) == known), 0)
    return waiting.pop(at) if waiting else None


def _call(row: dict, agent: str, model: str, usage: Usage, role: str, prefix: list[Item], keep: int,
          new: list[Item], response: list[Item]) -> Call:
    """The model call of a step, with its price on that day."""
    time = row.get("created_at") or ""
    return Call(agent, model, usage, prefix, keep, new, response, role, time, price(model, usage.input, time))


def _usage(row: dict, snapshot: Snapshot) -> Usage:
    """A step's tokens: `input_tokens` leaves out what was read from the cache, `output_tokens` includes the reasoning,
    and the database says how much that was. Neither tells cache writes apart from fresh input."""
    fresh, cached, output = (row.get(k) or 0 for k in ("input_tokens", "cache_read_tokens", "output_tokens"))
    return Usage(fresh=fresh, cache_read=cached, output=output, reasoning=snapshot.reasoning_of((fresh, cached, output)))


def _said(row: dict, usage: Usage) -> list[Item]:
    """The reasoning and the text of a response. (The transcript shows a summary of the reasoning.)"""
    thought, answer = row.get("thinking") or "", content(row)
    items = [Item("reasoning", len(thought))] if usage.reasoning or thought else []
    return items + ([Item("response", len(answer))] if answer else [])
