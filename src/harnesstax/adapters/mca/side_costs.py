"""What an MCA session spent beside its agents' calls: naming the session, and Auto mode's checks.

In Auto mode MCA keeps commands in a sandbox, and asks a judge about each call that has to leave it: first a small
decision model (stage 1), then, when that one isn't sure, a larger model (stage 2). What neither settles goes to the
person. Every check is one `permission_judge` line, and its cost is no part of any model call. Files from before those
lines (and from before `cost` on them) read the same way: they just have less to add up.
"""

from __future__ import annotations

import statistics

from ...session import Agent, SideCost
from .discovery import own_rows
from .pricing import INR_PER_USD

STAGES = ("stage1", "stage2")
ALLOWED = ("once", "session", "merge", "squash", "rebase")  # the answers that let a call run
DECISIONS = 50  # at most this many blocked calls and questions are listed: the latest


def side_costs(rows: list[dict], header: dict, agent: str) -> list[SideCost]:
    """The session's own title requests and checks, in dollars. A fork leaves out what it copied."""
    costs = []
    for r in own_rows(rows, header):
        kind, time = r.get("type"), str(r.get("t") or "")
        if kind in ("title", "title_cost"):
            part, cost = "titles", _number(r.get("cost"))
            if str(r.get("currency") or "USD").upper() == "INR":
                cost /= INR_PER_USD
        elif kind == "permission_judge":
            part, cost = "auto_mode", _judge_cost(r)
        else:
            continue
        if cost > 0:
            costs.append(SideCost(part, cost, agent, time))
    return costs


def auto_mode(rows: list[dict], header: dict) -> dict | None:
    """What the session's permission modes decided, or None for one that never had Auto mode."""
    own = list(own_rows(rows, header))
    checks = [r for r in own if r.get("type") == "permission_judge"]
    # A fork keeps the mode it was made in, which its copied lines say.
    modes = [m for r in rows if (m := _mode(r))]
    if not checks and "auto" not in modes:
        return None
    settled = [r for r in checks if not r.get("shadow")]  # a shadow check only watched: the person decided
    asked = [(r, r.get("human")) for r in settled if r.get("outcome") == "escalated"]
    # In the other modes, and beside a shadow check, the question's own line says what was asked and answered.
    asked += [(r, r.get("decision")) for r in own if r.get("type") == "permission" and r.get("mode") not in (None, "auto")]
    answers = [answer for _, answer in asked]
    allowed = sum(a in ALLOWED for a in answers)
    declined = answers.count("deny")
    return {
        "mode": modes[-1] if modes else "auto",
        "checks": sum(any(isinstance(r.get(s), dict) for s in STAGES) or bool(r.get("errors")) for r in checks),
        "sandboxed": sum(r.get("type") == "tool" and r.get("sandbox") == "inside" for r in own),
        "allowed": sum(r.get("outcome") == "allowed" for r in settled),
        "blocked": sum(_blocked(r) for r in settled),
        "stages": [stage for s in STAGES if (stage := _stage(s, checks))],
        "asked": {"questions": len(asked), "allowed": allowed, "declined": declined,
                  "unanswered": len(asked) - allowed - declined},
        "cost": sum(_judge_cost(r) for r in checks),
        "unpriced": sum(any(isinstance(r.get(s), dict) and r[s].get("cost") is None for s in STAGES) for r in checks),
        "decisions": _decisions([r for r in settled if _blocked(r)], asked,
                                {r["callId"]: r for r in own if r.get("type") == "permission" and r.get("callId")}),
    }


def add_up(head: dict | None, subagents: list[tuple[Agent, dict]]) -> dict | None:
    """The head's Auto mode with its subagents' checks added in, which `by_subagents` counts apart, each one's too."""
    if not subagents:
        return head
    children = [auto for _, auto in subagents]
    both = [head, *children] if head else children
    stages = {}
    for stage in (stage for one in both for stage in one["stages"]):
        row = stages.setdefault((stage["stage"], stage["model"]), {**stage, "checks": 0, "allowed": 0, "blocked": 0,
                                                                  "passed_on": 0, "cost": 0.0, "ms": None})
        for k in ("checks", "allowed", "blocked", "passed_on", "cost"):
            row[k] += stage[k]
        row["ms"] = stage["ms"] if row["ms"] is None or (stage["ms"] or 0) > row["ms"] else row["ms"]
    decisions = sorted((d for one in both for d in one["decisions"]), key=lambda d: d["time"])
    return {
        "mode": both[0]["mode"],
        **{k: sum(one[k] for one in both) for k in ("checks", "sandboxed", "allowed", "blocked")},
        "stages": [stages[k] for k in sorted(stages)],
        "asked": {k: sum(one["asked"][k] for one in both) for k in both[0]["asked"]},
        **{k: sum(one[k] for one in both) for k in ("cost", "unpriced")},
        "decisions": decisions[-DECISIONS:],
        "by_subagents": {
            **{k: sum(one[k] for one in children) for k in ("checks", "cost")},
            "agents": [{"id": agent.id, "type": agent.type, "description": agent.description,
                        **{k: auto[k] for k in ("checks", "allowed", "blocked", "cost")}}
                       for agent, auto in subagents if auto["checks"]],
        },
    }


def _mode(row: dict) -> str:
    kind = row.get("type")
    mode = row.get("permissionMode") if kind == "session" else row.get("mode") if kind == "permission_mode" else None
    return mode if isinstance(mode, str) else ""


def _stage(name: str, checks: list[dict]) -> dict | None:
    """One of the judge's models: what it was asked, how it answered, and what that cost."""
    asked = [(r, r[name]) for r in checks if isinstance(r.get(name), dict)]
    if not asked:
        return None
    settled = [r for r, _ in asked if r.get("source") == name]
    allowed = sum(r.get("outcome") == "allowed" for r in settled)
    blocked = sum(_blocked(r) for r in settled)
    times = [s["ms"] for _, s in asked if _number(s.get("ms"))]
    return {"stage": STAGES.index(name) + 1, "model": str(asked[-1][1].get("model") or ""), "checks": len(asked),
            "allowed": allowed, "blocked": blocked, "passed_on": len(asked) - allowed - blocked,
            "cost": sum(_number(s.get("cost")) for _, s in asked), "ms": statistics.median(times) if times else None}


def _decisions(blocked: list[dict], asked: list[tuple[dict, str | None]], questions: dict[str, dict]) -> list[dict]:
    """The calls that were stopped or put to the person, in order: what, by whom, why, and the answer. The question
    itself (`questions`, by call) says more of what was asked than the check's line does."""
    rows = [(r, None) for r in blocked] + asked
    listed = [{"time": str(r.get("t") or ""), "tool": str(r.get("tool") or ""),
               "what": " ".join(str(questions.get(r.get("callId"), r).get("resource") or "").split())[:200],
               "outcome": "asked" if answer is not None or r.get("outcome") == "escalated" or r["type"] == "permission"
               else "blocked",
               "by": str(r.get("source") or "mode"), "reason": str(r.get("reason") or "")[:300], "answer": answer}
              for r, answer in rows]
    return sorted(listed, key=lambda d: d["time"])[-DECISIONS:]


def _blocked(row: dict) -> bool:
    return row.get("outcome") in ("blocked", "hard_blocked")


def _judge_cost(row: dict) -> float:
    """What one check was billed. `cost` is the whole bill, answers that couldn't be used included; older lines only
    have each stage's."""
    if isinstance(row.get("cost"), (int, float)):
        return _number(row["cost"])
    return sum(_number(row[s].get("cost")) for s in STAGES if isinstance(row.get(s), dict))


def _number(value) -> float:
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 else 0.0
