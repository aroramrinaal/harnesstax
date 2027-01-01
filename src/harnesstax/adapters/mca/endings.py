"""How each task of an MCA transcript ended, and what the user's stops cut off. Never touches costs."""

from __future__ import annotations

from datetime import datetime

from .discovery import fork_boundary, own_rows, simulation_marker

LIMITS = ("max_turns", "max_tool_calls", "max_cost", "max_duration")


def endings(rows: list[dict], header: dict) -> dict:
    """The session's tasks: how many, how the last one ended (`ending`), its raw `status`, and every stop.

    A session goes on in the same file, so a stop counts even when a later prompt continued the work. A fork's
    copied tasks belong to its source."""
    tasks = _tasks(own_rows(rows, header), forked=bool(fork_boundary(header)))
    last = tasks[-1] if tasks else None
    end = (last or {}).get("end")
    asked = any(task["requests"] for task in tasks)
    return {
        "status": (end.get("reason") or end.get("status") or "unfinished") if end
        else "unfinished" if asked else "no requests",
        "ending": _ending(end) if last else None,
        "tasks": len(tasks),
        "stops": [_stop(tasks, i) for i, task in enumerate(tasks) if _ending(task["end"]) == "stopped"],
    }


def _tasks(rows, forked: bool) -> list[dict]:
    """The rows of each task: from its prompt to its `task_end`."""
    tasks: list[dict] = []
    is_open = False
    for row in rows:
        kind = row.get("type")
        if kind == "task_end" and not is_open:
            if tasks:
                tasks[-1]["end"] = row  # a second ending corrects the first
                continue
            if forked:  # it closes a task that the fork copied
                continue
        if kind == "prompt" or (kind in ("request", "task_end") and not is_open):
            tasks.append({"start": row.get("t"), "requests": [], "cut_tools": [], "end": None})
            is_open = True
        if not is_open:
            continue
        if kind == "request":
            tasks[-1]["requests"].append(row)
        elif kind == "tool" and row.get("interrupted"):
            tasks[-1]["cut_tools"].append(str(row.get("name") or "tool"))
        elif kind == "task_end":
            tasks[-1]["end"] = row
            is_open = False
    return tasks


def _ending(end: dict | None) -> str:
    """One word for an ending. MCA writes a stop as `canceled`, and since late December 2026 also says `interrupted`."""
    if end is None:
        return "unfinished"  # still running, or MCA was killed
    status, reason = end.get("status"), end.get("reason")
    if reason in LIMITS:  # `--max-duration` cancels the task too
        return "limit"
    if status == "canceled" or (status is None and reason == "interrupted"):
        return "stopped"
    return "done" if status == "done" else "failed"


def _stop(tasks: list[dict], index: int) -> dict:
    """One stopped task: when, what it cut off, and how long until the next prompt (None: never continued)."""
    task = tasks[index]
    requests, cut, at = task["requests"], task["cut_tools"], task["end"].get("t")
    following = tasks[index + 1]["start"] if index + 1 < len(tasks) else None
    if cut:
        during = "subagent" if "subagent" in cut else "tool"
    elif requests and requests[-1].get("partial"):
        during = "reply"
    else:
        during = "between steps" if requests else "start"
    return {
        "task": index + 1,
        "at": at or "",
        "during": during,
        "tools": sorted(set(cut)),
        "unmetered": sum(1 for r in requests if _unmetered(r)),
        "continued": index + 1 < len(tasks),
        "continued_after": _seconds(at, following),
    }


def _unmetered(request: dict) -> bool:
    """A reply cut off before the provider said what it used: its cost is unknown."""
    usage = request.get("usage") or {}
    return bool(request.get("partial")) and not simulation_marker(request) and not (
        usage.get("promptTokens") or usage.get("completionTokens"))


def _seconds(start, end) -> float | None:
    try:
        a, b = (datetime.fromisoformat(str(t).replace("Z", "+00:00")) for t in (start, end))
        return max(0.0, (b - a).total_seconds())
    except (TypeError, ValueError):  # no time, or one without its zone
        return None
