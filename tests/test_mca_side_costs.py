"""MCA's costs beside its agents' calls: session titles, and Auto mode's checks in every shape MCA has saved them."""

from __future__ import annotations

from pathlib import Path

import pytest

from make_logs import write

from harnesstax import overview, report
from harnesstax.adapters import mca
from harnesstax.analysis import analyze
from harnesstax.split import split

SID = "ses_fe5de1a2b3c4autoMode000001"
GEMINI, DEEPSEEK = "google/gemini-decision-2-20261215", "deepseek/deepseek-v4.1-flash-1214"


def _header(sid: str = SID, **extra) -> dict:
    return {"v": 1, "seq": 1, "t": "2026-12-20T10:00:00Z", "type": "session", "id": sid, "cwd": "/w/app",
            "provider": "openrouter", "model": {"id": "vendor/some-model"}, **extra}


def _task(seq: int, cost: float | None = 0.01, **extra) -> list[dict]:
    """One prompt and the reply to it."""
    return [
        {"seq": seq, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "go"},
        {"seq": seq + 1, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "go"}},
        {"seq": seq + 2, "t": "2026-12-20T10:00:02Z", "type": "request", "provider": "openrouter",
         "model": "vendor/some-model", "usage": {"promptTokens": 1000, "completionTokens": 10}, "joined": True,
         "message": {"role": "assistant", "content": "ok"}, **({} if cost is None else {"cost": cost}), **extra},
        {"seq": seq + 3, "t": "2026-12-20T10:00:03Z", "type": "task_end", "status": "done"},
    ]


def _check(seq: int, outcome: str, source: str, first: float | None = None, second: float | None = None, **extra) -> dict:
    """A `permission_judge` line; `first` and `second` are what each stage was billed."""
    row = {"seq": seq, "t": "2026-12-20T10:00:02Z", "type": "permission_judge", "tool": "bash", "resource": "curl x",
           "mode": "auto", "outcome": outcome, "source": source, **extra}
    if first is not None:
        row["stage1"] = {"pSafe": 0.5, "pExfil": 0.1, "pDestr": 0.1, "ms": 300, "model": GEMINI, "cost": first}
    if second is not None:
        row["stage2"] = {"decision": "allow", "ms": 900, "model": DEEPSEEK, "cost": second}
    return row


def _report(path: Path) -> dict:
    session = mca.load(path)
    return analyze(session, split(session))


def _part(r: dict, name: str) -> float:
    return next((p["cost"] for p in r["parts"] if p["part"] == name), 0.0)


def _adds_up(r: dict) -> None:
    """The parts, and the days, are the whole total; the calls are all of it but the side costs."""
    side = _part(r, "auto_mode") + _part(r, "titles")
    assert sum(p["cost"] for p in r["parts"]) == pytest.approx(r["total"], abs=1e-12)
    assert sum(sum(day.values()) for day in r["days"].values()) == pytest.approx(r["total"], abs=1e-12)
    assert sum(role["cost"] for role in r["roles"].values()) == pytest.approx(r["total"] - side, abs=1e-12)


def test_checks_are_a_part_of_the_cost_and_say_who_settled_each_call(tmp_path):
    path = write(tmp_path / f"{SID}.jsonl", [
        _header(permissionMode="auto"), *_task(2),
        {"seq": 10, "type": "tool", "name": "bash", "callId": "c0", "ok": True, "sandbox": "inside"},
        _check(11, "allowed", "stage1", 0.0001, cost=0.0001, callId="c1"),
        _check(12, "allowed", "stage2", 0.0001, 0.0005, cost=0.0006, callId="c2"),
        _check(13, "hard_blocked", "stage1", 0.0001, cost=0.0001, callId="c3", reason="Sends a key away."),
        # A stage 2 answer that couldn't be used was billed all the same: only `cost` has it.
        _check(14, "escalated", "stage2", 0.0001, cost=0.0004, callId="c4", human="deny", errors=["no JSON"]),
        {"seq": 15, "t": "2026-12-20T10:00:02Z", "type": "permission", "tool": "publish", "resource": "Push: origin main",
         "decision": "once", "mode": "auto", "callId": "c5"},
        _check(16, "escalated", "always", callId="c5", human="once", tool="publish", resource="Publish"),
        {"seq": 17, "t": "2026-12-20T10:00:03Z", "type": "permission_mode", "mode": "safe"},
        {"seq": 18, "t": "2026-12-20T10:00:04Z", "type": "permission", "tool": "bash", "resource": "curl y",
         "decision": "session", "mode": "safe", "callId": "c6"},
        {"seq": 19, "t": "2026-12-20T10:00:05Z", "type": "title", "title": "Go", "cost": 0.002, "currency": "USD"},
    ])
    r = _report(path)
    assert r["total"] == pytest.approx(0.01 + 0.0012 + 0.002, abs=1e-12)
    assert (_part(r, "auto_mode"), _part(r, "titles")) == (pytest.approx(0.0012), pytest.approx(0.002))
    assert {p["group"] for p in r["parts"] if p["part"] in ("auto_mode", "titles")} == {"other"}
    _adds_up(r)

    auto = r["mca"]["auto_mode"]
    assert (auto["mode"], auto["checks"], auto["sandboxed"], auto["allowed"], auto["blocked"]) == ("safe", 4, 1, 2, 1)
    assert auto["asked"] == {"questions": 3, "allowed": 2, "declined": 1, "unanswered": 0}
    first, second = auto["stages"]
    assert (first["model"], first["checks"], first["allowed"], first["blocked"], first["passed_on"]) == (GEMINI, 4, 1, 1, 2)
    assert (second["model"], second["checks"], second["allowed"], second["ms"]) == (DEEPSEEK, 1, 1, 900)
    assert [(d["outcome"], d["what"], d["answer"]) for d in auto["decisions"]] == [
        ("blocked", "curl x", None), ("asked", "curl x", "deny"), ("asked", "Push: origin main", "once"),
        ("asked", "curl y", "session")]

    text = report.render(r)
    assert "Auto mode checks" in text and "Session titles" in text
    assert "Auto mode: 4 calls checked for $0.0012" in text
    assert "gemini-decision-2     4 checks  $0.0004  1 allowed, 1 blocked" in text
    assert "Asked, you declined: curl x" in text

    # The overview adds them up too, and its rows carry the counts without the calls.
    everything = overview.summarize([r])["all"]
    assert everything["total"] == pytest.approx(r["total"], abs=1e-12)
    assert everything["parts"]["auto_mode"] == pytest.approx(0.0012)
    row, = everything["sessions_list"]
    assert row["mca"]["auto_mode"]["checks"] == 4 and "decisions" not in row["mca"]["auto_mode"]
    assert sum(row["groups"].values()) == pytest.approx(row["total"], abs=1e-12)


def test_checks_saved_before_they_had_a_cost_or_a_call_of_their_own(tmp_path):
    """The first shape of the line: each stage has its cost, and the line says neither the sum nor the call."""
    r = _report(write(tmp_path / f"{SID}.jsonl", [
        _header(), *_task(2), _check(10, "allowed", "stage2", 0.0001, 0.0005), _check(11, "blocked", "stage1", 0.0001)]))
    assert _part(r, "auto_mode") == pytest.approx(0.0007)
    auto = r["mca"]["auto_mode"]
    assert (auto["mode"], auto["checks"], auto["sandboxed"]) == ("auto", 2, 0)
    _adds_up(r)


def test_a_session_from_before_auto_mode_reads_as_it_did(tmp_path):
    r = _report(write(tmp_path / f"{SID}.jsonl", [
        _header(), *_task(2), {"seq": 10, "type": "permission", "tool": "bash", "resource": "ls", "decision": "once"}]))
    assert r["total"] == pytest.approx(0.01, abs=1e-12)
    assert "auto_mode" not in r["mca"] and not {"auto_mode", "titles"} & {p["part"] for p in r["parts"]}
    assert "Auto mode" not in report.render(r)


def test_a_fork_counts_only_its_own_checks_and_titles(tmp_path):
    r = _report(write(tmp_path / f"{SID}.jsonl", [
        _header(parent={"id": "ses_source", "seq": 12}, permissionMode="auto"), *_task(2),
        _check(10, "allowed", "stage1", 0.0001, cost=0.0001), {"seq": 11, "type": "title", "title": "Go", "cost": 0.002},
        {"seq": 12, "type": "tool", "name": "bash", "ok": True, "sandbox": "inside"},
        *_task(13, 0.03), _check(20, "allowed", "stage1", 0.0003, cost=0.0003)]))
    assert r["total"] == pytest.approx(0.0303, abs=1e-12) and _part(r, "titles") == 0
    assert (r["mca"]["auto_mode"]["checks"], r["mca"]["auto_mode"]["sandboxed"]) == (1, 0)
    _adds_up(r)


def test_a_subagents_checks_count_in_its_parents_session(tmp_path):
    child = "ses_fe5de1a2b3c5autoChild00001"
    write(tmp_path / f"{child}.jsonl", [
        _header(child, permissionMode="auto", launch={"parentSessionId": SID, "tags": {"launcher": "subagent", "host": "mca",
                                                                                      "host_session": SID, "role": "worker"}}),
        *_task(2, 0.02), _check(10, "allowed", "stage2", 0.0001, 0.0005, cost=0.0006)])
    r = _report(write(tmp_path / f"{SID}.jsonl", [
        _header(permissionMode="auto"), *_task(2), _check(10, "allowed", "stage1", 0.0001, cost=0.0001),
        {"seq": 11, "type": "subagent", "event": "start", "callId": "s1", "session": child, "agent": "worker"},
        {"seq": 12, "type": "subagent", "event": "end", "callId": "s1", "session": child, "status": "done", "cost": 0.0206}]))
    assert r["subagents"]["started"] == 1
    assert r["total"] == pytest.approx(0.01 + 0.0001 + 0.0206, abs=1e-12)
    auto = r["mca"]["auto_mode"]
    assert (auto["checks"], auto["by_subagents"]["checks"]) == (2, 1)
    assert auto["by_subagents"]["cost"] == pytest.approx(0.0006)
    assert [stage["checks"] for stage in auto["stages"]] == [2, 1]
    assert r["mca"]["children"][child]["auto_mode"]["checks"] == 1
    one, = auto["by_subagents"]["agents"]
    assert (one["id"], one["type"], one["checks"], one["allowed"], one["blocked"]) == (child, "worker", 1, 1, 0)
    # MCA's figure for the subagent has its checks in it; here they stand beside it.
    run, = r["subagents"]["runs"]
    assert run["cost"] + one["cost"] == pytest.approx(0.0206, abs=1e-12)
    text = report.render(r)
    assert "2 calls checked for $0.0007" in text and "  1 check for subagents, $0.0006" in text and "    worker " in text
    _adds_up(r)


def test_odd_lines_count_as_little_as_they_say(tmp_path):
    """A stage without a price, a check that only watched, and rows whose fields are missing."""
    r = _report(write(tmp_path / f"{SID}.jsonl", [
        _header(permissionMode="auto"), *_task(2),
        {"seq": 10, "type": "permission_judge", "outcome": "allowed", "source": "stage1", "stage1": {"ms": 5}},
        _check(11, "blocked", "stage1", 0.0001, cost=0.0001, shadow=True), {"seq": 12, "type": "permission_judge"},
        {"seq": 13, "type": "title", "cost": None}, {"seq": 14, "type": "title_cost", "cost": "a lot"}]))
    auto = r["mca"]["auto_mode"]
    assert (auto["checks"], auto["unpriced"], auto["allowed"], auto["blocked"]) == (2, 1, 1, 0)
    assert any("came back without a price" in note for note in r["notes"])
    assert r["total"] == pytest.approx(0.0101, abs=1e-12)
    report.render(r)


def test_rupees_for_titles_and_dollars_beside_a_session_counted_in_tokens(tmp_path):
    rupees = _report(write(tmp_path / f"{SID}.jsonl", [
        _header(), *_task(2), {"seq": 10, "type": "title", "cost": mca.INR_PER_USD / 100, "currency": "INR"}]))
    assert _part(rupees, "titles") == pytest.approx(0.01)
    # Dollars and tokens don't add up: the checks are said in a note.
    tokens = _report(write(tmp_path / f"{SID}.jsonl", [
        _header(permissionMode="auto"), *_task(2, None), _check(10, "allowed", "stage1", 0.02, cost=0.02)]))
    assert tokens["unit"] == "tokens" and tokens["total"] == 1010
    assert any(note.startswith("Auto mode checks cost $0.02") for note in tokens["notes"])


def test_a_simulated_session_has_no_side_costs(tmp_path):
    r = _report(write(tmp_path / f"{SID}.jsonl", [
        _header(permissionMode="auto"), *_task(2, upstream="MockProvider"), _check(10, "allowed", "stage1", 0.1, cost=0.1),
        {"seq": 11, "type": "title", "cost": 0.1}]))
    assert r["mca"]["simulated_only"] and r["total"] == 0
