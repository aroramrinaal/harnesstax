"""MCA (minimal-coding-agent) adapter: detection, blobs, token math, compaction, subagent eras, and pricing."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from make_logs import write

from harnesstax import cli, dashboard, logs, overview, prices, report
from harnesstax.adapters import mca, pi
from harnesstax.analysis import analyze
from harnesstax.split import split


def _blob(root: Path, text: str) -> dict:
    """Write a content-addressed blob under `<root>/blobs/<sha256>` and return its `BlobRef`."""
    data = text.encode("utf-8")
    sha = hashlib.sha256(data).hexdigest()
    bdir = root / "blobs"
    bdir.mkdir(parents=True, exist_ok=True)
    (bdir / sha).write_bytes(data)
    return {"blob": sha, "bytes": len(data)}


def _header(sid: str, cwd: str = "/w/app", provider: str = "anthropic", model: str = "claude-opus-5-5",
            extra: dict | None = None) -> dict:
    row = {
        "v": 1, "seq": 1, "t": "2026-12-20T10:00:00.000Z", "type": "session",
        "id": sid, "cwd": cwd, "projectKey": "app-1234567890",
        "mca": {"version": "0.1.350"}, "provider": provider,
        "model": {"alias": model, "id": model}, "effort": "high", "mode": "build",
        "chat": {"id": "chat-1", "startedAt": "2026-12-20T10:00:00.000Z"},
    }
    if extra:
        row.update(extra)
    return row


def _req(seq: int, turn: int, sent: int, usage: dict, message: dict, *,
         provider: str = "anthropic", model: str = "claude-opus-5-5",
         ctx: str = "ctx1", joined: bool = True, **extra) -> dict:
    row = {
        "v": 1, "seq": seq, "t": f"2026-12-20T10:00:{seq:02d}.000Z", "type": "request",
        "turn": turn, "context": ctx, "sent": sent, "toolChoice": "auto",
        "provider": provider, "model": model, "effort": "high",
        "finishReason": "stop", "usage": usage, "message": message, "joined": joined,
    }
    row.update(extra)
    return row


def test_detect_and_written_by_distinguish_mca_from_pi(tmp_path):
    mca_log = write(tmp_path / "ses_fe5de1a2b3c4abcde123456789.jsonl", [_header("ses_fe5de1a2b3c4abcde123456789")])
    pi_log = write(tmp_path / "2026_p1.jsonl", [{"type": "session", "version": 3, "id": "p1", "cwd": "/w"}])

    assert logs.detect(mca_log) is mca and logs.written_by(mca_log) == "mca"
    assert logs.detect(pi_log) is pi and logs.written_by(pi_log) == "pi"


def test_prefix_blobs_notices_unused_tools_and_token_math(tmp_path):
    tools = [
        {"type": "function", "function": {"name": "read", "description": "Read files" * 20, "parameters": {}}},
        {"type": "function", "function": {"name": "bash", "description": "Run shell" * 20, "parameters": {}}},
        {"type": "function", "function": {"name": "publish", "description": "Open PRs" * 40, "parameters": {}}},
    ]
    sys_ref = _blob(tmp_path, "You are MCA." * 40)
    tools_ref = _blob(tmp_path, json.dumps(tools))
    big_out = _blob(tmp_path, "line\n" * 400)

    sfile = tmp_path / "sessions" / "app-1234567890" / "ses_fe5de1a2b3c4mainSession001.jsonl"
    write(sfile, [
        _header("ses_fe5de1a2b3c4mainSession001"),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "check readme", "mode": "plan", "effort": "high"},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {
            "role": "user",
            "content": "<mca-mode current=\"plan\">\nMCA runtime notice: Plan mode.\n</mca-mode>\n\nUser request:\ncheck readme",
        }},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "plan",
         "system": sys_ref, "tools": tools_ref},
        _req(5, 1, 1,
             {"promptTokens": 1200, "cachedTokens": 400, "cacheWriteTokens": 300, "completionTokens": 80, "reasoningTokens": 30},
             {"role": "assistant", "content": None, "reasoning": "Let me read README.",
              "tool_calls": [{"id": "c1", "type": "function", "function": {"name": "read", "arguments": '{"path":"README.md"}'}}]}),
        {"v": 1, "seq": 6, "t": "2026-12-20T10:00:06Z", "type": "message",
         "message": {"role": "tool", "tool_call_id": "c1", "content": big_out}},
        _req(7, 2, 3,
             {"promptTokens": 1800, "cachedTokens": 1200, "cacheWriteTokens": 0, "completionTokens": 40},
             {"role": "assistant", "content": "All good."}),
        {"v": 1, "seq": 8, "t": "2026-12-20T10:00:08Z", "type": "task_end", "status": "done", "turns": 2, "tools": 1, "durationMs": 7000},
    ])

    s = mca.load(sfile)
    assert s.harness == "MCA" and s.tool_defs_logged is True
    assert len(s.calls) == 2

    # Token math: cachedTokens and cacheWriteTokens are subsets of promptTokens in MCA.
    u1 = s.calls[0].usage
    assert u1.fresh == 500 and u1.cache_read == 400 and u1.cache_write == 300 and u1.input == 1200
    assert u1.output == 80 and u1.reasoning == 30

    # First call separated `<mca-mode>` into instructions and user text into user.
    assert [it.part for it in s.calls[0].new] == ["instructions", "user"]
    assert s.calls[0].new[0].name == "mode notice"

    rep = analyze(s, split(s))
    assert rep["tools"]["declared"] == 3
    assert {t["name"] for t in rep["tools"]["never_called"]} == {"bash", "publish"}
    assert rep["tools"]["by_tool"][0]["name"] == "read"


def test_history_replay_unjoined_partial_notice_and_failed_task_rollback(tmp_path):
    sys_ref = _blob(tmp_path, "sys")
    tools_ref = _blob(tmp_path, json.dumps([{"type": "function", "function": {"name": "bash", "description": "sh", "parameters": {}}}]))
    sfile = tmp_path / "sessions" / "app-1234567890" / "ses_fe5de1a2b3c4rollback000001.jsonl"
    write(sfile, [
        _header("ses_fe5de1a2b3c4rollback000001"),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "build", "system": sys_ref, "tools": tools_ref},
        # Task 1: canceled WITHOUT kept:true -> rolls back before Task 2, though its billed call stays in session.calls!
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:02Z", "type": "prompt", "text": "aborted task", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:02Z", "type": "message", "message": {"role": "user", "content": "aborted task"}},
        _req(5, 1, 1, {"promptTokens": 500, "completionTokens": 20}, {"role": "assistant", "content": "partial reply"}),
        # Partial interrupted request with no usage -> ignored
        _req(6, 2, 2, {}, {"role": "assistant", "content": "cut off"}, joined=False, partial=True),
        {"v": 1, "seq": 7, "t": "2026-12-20T10:00:07Z", "type": "task_end", "status": "canceled", "turns": 2, "tools": 0, "durationMs": 5000},
        # Task 2: starts from empty committed history! Includes a billed `joined: false` retry + ephemeral `notice`.
        {"v": 1, "seq": 8, "t": "2026-12-20T10:00:08Z", "type": "prompt", "text": "real task", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 9, "t": "2026-12-20T10:00:08Z", "type": "message", "message": {"role": "user", "content": "real task"}},
        _req(10, 1, 1, {"promptTokens": 520, "completionTokens": 15},
             {"role": "assistant", "content": "bad raw markup"}, joined=False, notice="Turn limit reached."),
        _req(11, 2, 1, {"promptTokens": 510, "completionTokens": 25},
             {"role": "assistant", "content": "clean answer"}, joined=True),
        {"v": 1, "seq": 12, "t": "2026-12-20T10:00:12Z", "type": "task_end", "status": "done", "turns": 2, "tools": 0, "durationMs": 4000},
    ])

    s = mca.load(sfile)
    assert len(s.calls) == 3  # partial with no usage was skipped; unjoined billed retry was kept
    # Task 2 Call 1 rolled back Task 1 (`keep == 0`), and had user + ephemeral runtime notice.
    assert s.calls[1].keep == 0
    assert [it.part for it in s.calls[1].new] == ["user", "instructions"]
    # Task 2 Call 2 kept only the `user` item (`keep == 1`), dropping the ephemeral notice and unjoined reply!
    assert s.calls[2].keep == 1 and s.calls[2].new == []


def test_two_stage_compaction_mask_and_summary(tmp_path):
    sys_ref = _blob(tmp_path, "sys")
    tools_ref = _blob(tmp_path, json.dumps([{"type": "function", "function": {"name": "bash", "description": "sh", "parameters": {}}}]))
    sfile = tmp_path / "sessions" / "app-1234567890" / "ses_fe5de1a2b3c4compaction01.jsonl"
    write(sfile, [
        _header("ses_fe5de1a2b3c4compaction01"),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "build", "system": sys_ref, "tools": tools_ref},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:02Z", "type": "prompt", "text": "run big cmd", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:02Z", "type": "message", "message": {"role": "user", "content": "run big cmd"}},
        _req(5, 1, 1, {"promptTokens": 400, "completionTokens": 20},
             {"role": "assistant", "content": None, "tool_calls": [{"id": "t1", "type": "function", "function": {"name": "bash", "arguments": '{"command":"ls"}'}}]}),
        {"v": 1, "seq": 6, "t": "2026-12-20T10:00:06Z", "type": "message",
         "message": {"role": "tool", "tool_call_id": "t1", "content": "X" * 4000}},
        _req(7, 2, 3, {"promptTokens": 1800, "cachedTokens": 400, "completionTokens": 20},
             {"role": "assistant", "content": "checking more"}),
        # Stage 1 mask: replaces t1's 4000-char output with a short placeholder, keeping earlier user+assistant identical.
        {"v": 1, "seq": 8, "t": "2026-12-20T10:00:08Z", "type": "compaction", "turn": 3, "stage": "mask",
         "used": 1800, "window": 8000, "masked": ["t1"], "placeholders": {"t1": "[cleared: bash ls]"}},
        _req(9, 3, 4, {"promptTokens": 600, "cachedTokens": 400, "completionTokens": 30},
             {"role": "assistant", "content": "done"}),
        {"v": 1, "seq": 10, "t": "2026-12-20T10:00:10Z", "type": "task_end", "status": "done", "turns": 3, "tools": 1, "durationMs": 8000},
        # Between-prompts manual `/compact` summary compaction with auxiliary request!
        {"v": 1, "seq": 11, "t": "2026-12-20T10:00:11Z", "type": "compaction", "turn": 0, "stage": "summary",
         "used": 630, "window": 8000, "manual": True, "replaced": 3, "kept": 2,
         "message": {"role": "user", "content": "<mca-checkpoint>Summary of work</mca-checkpoint>"},
         "requests": [{"provider": "anthropic", "model": "claude-opus-5-5", "effort": "high", "finishReason": "stop",
                       "usage": {"promptTokens": 700, "completionTokens": 90}}]},
        {"v": 1, "seq": 12, "t": "2026-12-20T10:00:12Z", "type": "prompt", "text": "next step", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 13, "t": "2026-12-20T10:00:12Z", "type": "message", "message": {"role": "user", "content": "next step"}},
        _req(14, 1, 4, {"promptTokens": 500, "completionTokens": 20}, {"role": "assistant", "content": "all set"}),
        {"v": 1, "seq": 15, "t": "2026-12-20T10:00:15Z", "type": "task_end", "status": "done", "turns": 1, "tools": 0, "durationMs": 3000},
    ])

    s = mca.load(sfile)
    assert s.compactions == 1
    assert [c.role for c in s.calls] == ["main", "main", "main", "auxiliary", "main"]
    # After mask, Call 3 kept user + assistant tool call (`keep == 2`), and replaced only the masked tool_output + reply!
    assert s.calls[2].keep == 2
    assert s.calls[2].new[0].part == "tool_output" and s.calls[2].new[0].chars == len("[cleared: bash ls]")
    assert s.calls[2].new[0].masked is True
    # After summary compaction, final main call starts with `summary` (`keep == 0`).
    assert s.calls[4].keep == 0 and s.calls[4].new[0].part == "summary"
    assert any("Context masking ran 1 sweep" in n for n in s.notes)

    rep = analyze(s, split(s))
    # Masked placeholder stubs must not inflate `tools.outputs` past the real tool calls.
    assert rep["tools"]["calls"] == 1 and rep["tools"]["outputs"] == 1
    assert len(rep["compaction_events"]) == 2
    mask_ev, sum_ev = rep["compaction_events"]
    assert mask_ev["stage"] == "mask" and mask_ev["before_call"] == 2 and mask_ev["after_call"] == 3
    assert mask_ev["before"] == 1800 and mask_ev["after"] == 600 and mask_ev["freed"] == 1200 and mask_ev["masked"] == 1
    assert sum_ev["stage"] == "summary" and sum_ev["before_call"] == 3 and sum_ev["after_call"] == 4
    assert sum_ev["before"] == 630 and sum_ev["after"] == 500 and sum_ev["manual"] is True and sum_ev["cost"] > 0
    rendered = report.render(rep)
    assert "1 compaction (1 mask sweep)" in rendered
    assert "Compactions: 1 mask (1.8K→600), 1 summary (630→500)." in rendered


def test_compaction_retries_consecutive_rewrites_and_resume(tmp_path):
    usage = {"promptTokens": 1000, "cachedTokens": 700, "completionTokens": 100}
    model = {"provider": "openrouter", "model": "tencent/hy4.1-flash"}
    reply = {"role": "assistant", "content": "ok"}
    summary = {"type": "compaction", "stage": "summary", "used": 800}
    request = {**model, "usage": usage}
    path = write(tmp_path / "ses_retries.jsonl", [
        _header("ses_retries", **model),
        {"type": "prompt"},
        {"type": "message", "message": {"role": "user", "content": "start"}},
        _req(4, 1, 1, usage, reply, **model, cost=0.01),
        {**summary, "error": "failed", "requests": [{**request, "cost": 0.002}]},
        _req(6, 2, 2, usage, reply, **model, cost=0.01),
        {"type": "message", "message": {"role": "tool", "tool_call_id": "a", "content": "x" * 2000}},
        {"type": "compaction", "stage": "mask", "used": 1500, "afterTokens": 800,
         "masked": ["a"], "placeholders": {"a": "[cleared]"}},
        {**summary, "kept": 1, "replaced": 3, "afterTokens": 400,
         "message": {"role": "user", "content": _blob(tmp_path, "checkpoint")},
         "requests": [{**request, "responseId": "late"}, {**request, "cost": 0.004}]},
        _req(10, 3, 2, {**usage, "promptTokens": 420, "cachedTokens": 0}, reply, **model, cost=0.01),
        {"type": "task_end", "status": "done"},
        {"type": "late_cost", "responseId": "late", "cost": 0.003},
        {"type": "prompt"},
        {"type": "message", "message": {"role": "user", "content": "continue"}},
        _req(15, 1, 4, usage, reply, **model, cost=0.01),
    ])
    s = mca.load(path)
    rep = analyze(s, split(s))
    assert s.calls[2].keep == 1  # failed attempt didn't replace the original user message
    assert s.calls[5].keep == 0
    assert [(it.part, it.chars) for it in s.calls[5].new] == [("summary", 10), ("tool_output", 9)]
    assert s.calls[5].new[1].masked
    assert s.calls[6].keep == 2  # checkpoint and masked tail persist into the next prompt
    assert rep["compactions"] == 1 and rep["growth"]["calls"] == 4
    mask, checkpoint = rep["compaction_events"]
    assert (mask["after"], mask["freed"], mask["cost"]) == (800, 700, 0)
    assert (checkpoint["after"], checkpoint["freed"]) == (420, 380)
    assert checkpoint["cost"] == pytest.approx(0.007)
    assert rep["roles"]["auxiliary"]["calls"] == 3
    assert rep["roles"]["auxiliary"]["cost"] == pytest.approx(0.009)
    assert rep["total"] == pytest.approx(0.049)


def test_child_compaction_is_billed_once_and_does_not_rewrite_parent_chart(tmp_path):
    usage = {"promptTokens": 500, "completionTokens": 20}
    model = {"provider": "openrouter", "model": "tencent/hy4.1-flash"}
    reply = {"role": "assistant", "content": "ok"}
    parent = write(tmp_path / "ses_head.jsonl", [
        _header("ses_head", **model),
        _req(2, 1, 0, usage, reply, **model, cost=0.01),
        {"type": "subagent", "event": "start", "session": "ses_child", "agent": "review"},
        _req(4, 2, 1, usage, reply, **model, cost=0.02),
    ])
    write(tmp_path / "ses_child.jsonl", [
        _header("ses_child", **model),
        {"type": "prompt"},
        {"type": "message", "message": {"role": "tool", "tool_call_id": "t", "content": "old output"}},
        {"type": "compaction", "stage": "mask", "masked": ["t"], "placeholders": {"t": "[old]"}},
        _req(5, 1, 1, usage, reply, **model, cost=0.03),
        {"type": "compaction", "stage": "summary", "kept": 0, "replaced": 2,
         "message": {"role": "user", "content": "summary"},
         "requests": [{**model, "usage": usage, "cost": 0.004}]},
        _req(7, 2, 1, usage, reply, **model, cost=0.04),
    ])
    rep = logs.report(parent, "mca")
    assert rep["mask_compactions"] == rep["compactions"] == 1
    assert rep["compaction_events"] == [] and rep["growth"]["calls"] == 2
    run = rep["subagents"]["runs"][0]
    assert run["growth"]["calls"] == 2
    assert run["mask_compactions"] == run["compactions"] == 1
    assert rep["roles"]["auxiliary"]["cost"] == pytest.approx(0.004)
    assert rep["total"] == pytest.approx(0.104)


def test_mask_reused_tool_call_id_only_masks_oldest_unmasked_slot(tmp_path):
    """When a model reuses a `tool_call_id` (e.g. `call_0`) in a later protected turn, Stage-1 mask must only replace
    the oldest unmasked slot and leave the newer protected tool output intact."""
    sys_ref = _blob(tmp_path, "sys")
    tools_ref = _blob(tmp_path, json.dumps([{"type": "function", "function": {"name": "read", "description": "r", "parameters": {}}}]))
    sfile = tmp_path / "sessions" / "app-1234567890" / "ses_fe5de1a2b3c4reusedId0001.jsonl"
    write(sfile, [
        _header("ses_fe5de1a2b3c4reusedId0001"),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "plan", "system": sys_ref, "tools": tools_ref},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "read two", "mode": "plan", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "read two"}},
        _req(5, 1, 1, {"promptTokens": 400, "completionTokens": 20},
             {"role": "assistant", "content": None, "tool_calls": [{"id": "call_0", "type": "function", "function": {"name": "read", "arguments": '{"path":"a.ts"}'}}]}),
        {"v": 1, "seq": 6, "t": "2026-12-20T10:00:06Z", "type": "message",
         "message": {"role": "tool", "tool_call_id": "call_0", "content": "A" * 4000}},
        _req(7, 2, 3, {"promptTokens": 1800, "cachedTokens": 400, "completionTokens": 20},
             {"role": "assistant", "content": None, "tool_calls": [{"id": "call_0", "type": "function", "function": {"name": "read", "arguments": '{"path":"b.ts"}'}}]}),
        {"v": 1, "seq": 8, "t": "2026-12-20T10:00:08Z", "type": "message",
         "message": {"role": "tool", "tool_call_id": "call_0", "content": "B" * 3000}},
        {"v": 1, "seq": 9, "t": "2026-12-20T10:00:09Z", "type": "compaction", "turn": 3, "stage": "mask",
         "used": 2800, "window": 8000, "masked": ["call_0"], "placeholders": {"call_0": "[cleared: read a.ts]"}},
        _req(10, 3, 5, {"promptTokens": 1500, "cachedTokens": 400, "completionTokens": 20},
             {"role": "assistant", "content": "done"}),
        {"v": 1, "seq": 11, "t": "2026-12-20T10:00:11Z", "type": "task_end", "status": "done", "turns": 3, "tools": 2, "durationMs": 9000},
    ])

    s = mca.load(sfile)
    # Call 3's new items contain the masked first slot (short) AND the intact second slot (3000 chars)!
    tool_outputs = [it for it in s.calls[2].new if it.part == "tool_output"]
    assert len(tool_outputs) == 2
    assert tool_outputs[0].masked is True and tool_outputs[0].chars == len("[cleared: read a.ts]")
    assert tool_outputs[1].masked is False and tool_outputs[1].chars == 3000


def test_subagents_all_eras_dedup_and_swarm_stays_top_level(tmp_path):
    sys_ref = _blob(tmp_path, "sys")
    tools_ref = _blob(tmp_path, json.dumps([
        {"type": "function", "function": {"name": "subagent", "description": "delegate", "parameters": {}}},
        {"type": "function", "function": {"name": "read", "description": "read", "parameters": {}}},
    ]))
    proj = tmp_path / "sessions" / "app-1234567890"
    parent_id = "ses_fe5de1a2b3c4parent00000001"
    v2_child = "ses_fe5de1a2b3c5childV20000001"
    v1_child = "ses_fe5de1a2b3c6childV10000001"
    v1_orphan = "ses_fe5de1a2b3c7orphanV1000001"
    swarm_id = "ses_fe5de1a2b3c8swarmWorker001"

    def write_child(cid: str, role_name: str, cmd_arg: str):
        write(proj / f"{cid}.jsonl", [
            _header(cid, extra={"launch": {"parentSessionId": parent_id,
                                           "tags": {"host": "mca", "launcher": "subagent", "role": role_name}}}),
            {"v": 1, "seq": 2, "t": "2026-12-20T10:00:02Z", "type": "context", "hash": "ctx1", "mode": "plan", "system": sys_ref, "tools": tools_ref},
            {"v": 1, "seq": 3, "t": "2026-12-20T10:00:02Z", "type": "prompt", "text": "go", "mode": "plan", "effort": "high"},
            {"v": 1, "seq": 4, "t": "2026-12-20T10:00:02Z", "type": "message", "message": {"role": "user", "content": "go"}},
            _req(5, 1, 1, {"promptTokens": 300, "completionTokens": 20},
                 {"role": "assistant", "content": None, "tool_calls": [{"id": "c1", "type": "function", "function": {"name": "read", "arguments": cmd_arg}}]}),
            {"v": 1, "seq": 6, "t": "2026-12-20T10:00:06Z", "type": "message",
             "message": {"role": "tool", "tool_call_id": "c1", "content": "A" * 600}},
            _req(7, 2, 3, {"promptTokens": 500, "cachedTokens": 300, "completionTokens": 20},
                 {"role": "assistant", "content": "report"}),
            {"v": 1, "seq": 8, "t": "2026-12-20T10:00:08Z", "type": "task_end", "status": "done", "turns": 2, "tools": 1, "durationMs": 6000},
        ])

    write_child(v2_child, "explore", '{"path":"same.py"}')
    write_child(v1_child, "review", '{"path":"other.py"}')
    write_child(v1_orphan, "worker", '{"path":"orphan.py"}')

    # Swarm worker (has preset + parentSessionId, NOT tags.launcher == "subagent") -> stays top-level!
    write(proj / f"{swarm_id}.jsonl", [
        _header(swarm_id, extra={"launch": {"preset": "coder", "parentSessionId": parent_id}}),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:02Z", "type": "prompt", "text": "swarm", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:02Z", "type": "message", "message": {"role": "user", "content": "swarm"}},
        _req(4, 1, 1, {"promptTokens": 200, "completionTokens": 10}, {"role": "assistant", "content": "done"}),
    ])

    # Parent mixes Era 3 (`subagent` start/end, continued twice on same v2_child) + Era 2 (tool result only for v1_child).
    parent_file = proj / f"{parent_id}.jsonl"
    write(parent_file, [
        _header(parent_id, extra={"subagents": True}),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "build", "system": sys_ref, "tools": tools_ref},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "delegate", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "delegate"}},
        _req(5, 1, 1, {"promptTokens": 400, "completionTokens": 30},
             {"role": "assistant", "content": None, "tool_calls": [
                 {"id": "c0", "type": "function", "function": {"name": "read", "arguments": '{"path":"same.py"}'}},
                 {"id": "c1", "type": "function", "function": {"name": "subagent", "arguments": '{"agent":"explore","description":"look"}'}},
                 {"id": "c2", "type": "function", "function": {"name": "subagent", "arguments": '{"agent":"review","description":"check"}'}},
             ]}),
        {"v": 1, "seq": 6, "t": "2026-12-20T10:00:06Z", "type": "message", "message": {"role": "tool", "tool_call_id": "c0", "content": "A" * 600}},
        # Era 3 subagent line (invoked twice on same child session -> must be deduped!)
        {"v": 1, "seq": 7, "t": "2026-12-20T10:00:07Z", "type": "subagent", "event": "start", "callId": "c1",
         "session": v2_child, "agent": "explore", "description": "look", "model": "claude-opus-5-5", "effort": "high"},
        {"v": 1, "seq": 8, "t": "2026-12-20T10:00:08Z", "type": "subagent", "event": "start", "callId": "c1b",
         "session": v2_child, "agent": "explore", "description": "follow-up", "model": "claude-opus-5-5", "effort": "high"},
        # Era 2 subagent: NO `subagent` line, only tool result JSON!
        {"v": 1, "seq": 9, "t": "2026-12-20T10:00:09Z", "type": "message", "message": {
            "role": "tool", "tool_call_id": "c2",
            "content": json.dumps({"ok": True, "agent": "review", "session": v1_child, "report": "ok"}),
        }},
        _req(10, 2, 4, {"promptTokens": 900, "cachedTokens": 400, "completionTokens": 20}, {"role": "assistant", "content": "all done"}),
        {"v": 1, "seq": 11, "t": "2026-12-20T10:00:11Z", "type": "task_end", "status": "done", "turns": 2, "tools": 3, "durationMs": 10000},
    ])

    # Top-level discovery includes parent + swarm worker, skips all 3 inline subagents!
    found = logs.everywhere([tmp_path])
    assert sorted((h, f.name) for h, f in found) == [
        ("mca", f"{parent_id}.jsonl"),
        ("mca", f"{swarm_id}.jsonl"),
    ]
    assert len(logs.read_with("mca", parent_file)) == 3

    s = mca.load(parent_file)
    assert set(s.agents) == {"main", v2_child, v1_child, v1_orphan}
    rep = analyze(s, split(s))
    assert rep["subagents"]["started"] == 3
    assert set(rep["subagents"]["by_type"]) == {"explore", "review", "worker"}
    # All on one model: the main agent's 2 calls, and 2 from each of the 3 subagents.
    assert rep["model_uses"] == [{
        "model": "claude-opus-5-5", "provider": "anthropic", "calls": 8, "roles": {"main": 2, "subagent": 6},
        "subagents": {"explore": 1, "review": 1, "worker": 1},
    }]
    # Main and v2_child both called `read {"path":"same.py"}` -> flagged as a repeated tool call!
    assert rep["subagents"]["repeated_tool_calls"] == 1


@pytest.mark.parametrize("model,rates", [
    ("deepseek-flash", (0.15, 0.003, 0.60)),
    ("deepseek-v4-pro", (0.66, 0.022, 1.98)),
])
def test_direct_deepseek_peak_and_base_prices(tmp_path, model, rates):
    # 1,000 tokens in each of fresh input, cached input and output.
    usage = {"promptTokens": 2_000, "cachedTokens": 1_000, "completionTokens": 1_000}
    base = sum(rates) / 1_000
    path = write(tmp_path / "ses_deepseek.jsonl", [
        _header("ses_deepseek", provider="deepseek", model=model),
        *[_req(i, i - 1, 0, usage, {"role": "assistant", "content": "ok"},
               provider="deepseek", model=model, **extra)
          for i, extra in enumerate(({"cost": base}, {"cost": 2 * base}, {}, {"cost": 0}), 2)],
    ])
    session = mca.load(path)
    assert [c.total for c in split(session).calls] == pytest.approx([base, 2 * base, base, base])
    peak = session.calls[1].price
    assert (peak.input, peak.cache_read, peak.output) == pytest.approx([2 * rate for rate in rates])

    override = dict.fromkeys(prices.FIELDS, 1.0)
    (prices.private_home() / "prices.json").write_text(json.dumps({"models": {f"deepseek/{model}": override}}))
    assert split(mca.load(path)).calls[1].total == pytest.approx(0.003)


def test_pricing_opencode_go_openrouter_late_cost_sarvam_and_titles(tmp_path):
    sys_ref = _blob(tmp_path, "sys")
    tools_ref = _blob(tmp_path, "[]")
    proj = tmp_path / "sessions" / "app-1234567890"

    # 1. OpenCode Go: logged cost == 0 + monthShare -> priced at API-equivalent USD list prices!
    go_file = proj / "ses_fe5de1a2b3c4opencodeGo0001.jsonl"
    write(go_file, [
        _header("ses_fe5de1a2b3c4opencodeGo0001", provider="opencode-go", model="minimax-m4"),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "build", "system": sys_ref, "tools": tools_ref},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "hi", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "hi"}},
        _req(5, 1, 1, {"promptTokens": 1_000_000, "cachedTokens": 500_000, "completionTokens": 100_000},
             {"role": "assistant", "content": "hello"}, provider="opencode-go", model="minimax-m4",
             cost=0, costSource="provider", monthShare=0.01),
    ])
    go_rep = analyze(mca.load(go_file), split(mca.load(go_file)))
    # 0.5M * $0.80 + 0.5M * $0.05 + 0.1M * $3.10 = $0.40 + $0.025 + $0.31 = $0.735
    assert go_rep["unit"] == "$" and abs(go_rep["total"] - 0.735) < 1e-6
    assert any("OpenCode Go" in n for n in go_rep["notes"])

    # 2. Unlisted OpenRouter model with `late_cost` + `title` & `title_cost` -> calibrated to exact logged USD total!
    or_file = proj / "ses_fe5de1a2b3c4openrouter0001.jsonl"
    write(or_file, [
        _header("ses_fe5de1a2b3c4openrouter0001", provider="openrouter", model="vendor/retired-model-x"),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "build", "system": sys_ref, "tools": tools_ref},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "hi", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "hi"}},
        _req(5, 1, 1, {"promptTokens": 10_000, "cachedTokens": 2_000, "completionTokens": 500},
             {"role": "assistant", "content": "ok"}, provider="openrouter", model="vendor/retired-model-x",
             responseId="gen-99"),
        {"v": 1, "seq": 6, "t": "2026-12-20T10:00:06Z", "type": "late_cost", "responseId": "gen-99", "cost": 0.042},
        {"v": 1, "seq": 7, "t": "2026-12-20T10:00:07Z", "type": "title", "title": "Hi", "source": "model", "attempts": 1, "cost": 0.002},
        {"v": 1, "seq": 8, "t": "2026-12-20T10:00:08Z", "type": "title_cost", "operation": "refine", "attempts": 1, "saved": False, "cost": 0.003},
    ])
    or_s = mca.load(or_file)
    or_rep = analyze(or_s, split(or_s))
    assert or_rep["unit"] == "$" and abs(or_rep["total"] - (0.042 + 0.002 + 0.003)) < 1e-9
    assert any("estimated from MCA's logged" in n for n in or_rep["notes"])
    # Naming the session is a part of its own, which belongs to no call.
    titles, = [p for p in or_rep["parts"] if p["part"] == "titles"]
    assert titles["group"] == "other" and abs(titles["cost"] - 0.005) < 1e-9
    assert abs(sum(r["cost"] for r in or_rep["roles"].values()) - 0.042) < 1e-9

    # 3. Known OpenRouter model uses exact official bucket ratios scaled to OpenRouter's exact billed cost (no warning note!).
    or_known = proj / "ses_fe5de1a2b3c4openrouterKn01.jsonl"
    write(or_known, [
        _header("ses_fe5de1a2b3c4openrouterKn01", provider="openrouter", model="minimax/minimax-m4"),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "build", "system": sys_ref, "tools": tools_ref},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "hi", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "hi"}},
        _req(5, 1, 1, {"promptTokens": 100_000, "cachedTokens": 50_000, "completionTokens": 10_000},
             {"role": "assistant", "content": "ok"}, provider="openrouter", model="minimax/minimax-m4",
             cost=0.0735, costSource="provider"),
    ])
    ork_s = mca.load(or_known)
    ork_rep = analyze(ork_s, split(ork_s))
    assert ork_rep["unit"] == "$" and abs(ork_rep["total"] - 0.0735) < 1e-6
    assert not any("estimated from MCA's logged" in n for n in ork_rep["notes"])

    # 4. Sarvam INR -> converted cleanly to USD with disclosure note.
    sv_file = proj / "ses_fe5de1a2b3c4sarvamInr00001.jsonl"
    write(sv_file, [
        _header("ses_fe5de1a2b3c4sarvamInr00001", provider="sarvam", model="deepseekv4.1-flash-1214"),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "build", "system": sys_ref, "tools": tools_ref},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "hi", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "hi"}},
        _req(5, 1, 1, {"promptTokens": 1_000_000, "completionTokens": 0},
             {"role": "assistant", "content": "ok"}, provider="sarvam", model="deepseekv4.1-flash-1214",
             cost=14.0, currency="INR"),
    ])
    sv_s = mca.load(sv_file)
    sv_rep = analyze(sv_s, split(sv_s))
    assert sv_rep["unit"] == "$" and abs(sv_rep["total"] - (14.0 / mca.INR_PER_USD)) < 1e-6
    assert any("INR" in n for n in sv_rep["notes"])


def test_removed_project_keeps_session_and_refreshes_cached_dashboard(tmp_path):
    project = tmp_path / "worktree"
    project.mkdir()
    path = write(mca.sessions_dir() / "project" / "ses_saved.jsonl", [
        _header("ses_saved", cwd=str(project)),
        {"type": "context", "hash": "ctx1", "system": _blob(mca.data_dir(), "system")},
        _req(3, 1, 0, {"promptTokens": 100, "completionTokens": 10}, {"role": "assistant", "content": "ok"}),
    ])
    found = [("mca", path)]
    original = overview.collect(found)[0][0]
    assert not original.get("project_unavailable")
    project.rmdir()
    assert path in mca.sessions()
    reports, failed = overview.collect(found)
    assert not failed and reports == [{**original, "project_unavailable": True}]
    row = overview.summarize(reports)["all"]["sessions_list"][0]
    assert row["project_unavailable"] and row["cwd"] == str(project)
    assert dashboard.session_payload(original)["report"]["project_unavailable"]
    project.mkdir()
    assert overview.collect(found)[0] == [original]


def test_overview_dashboard_trash_index_and_short_id(tmp_path):
    sys_ref = _blob(tmp_path, "sys")
    tools_ref = _blob(tmp_path, "[]")
    proj = tmp_path / "sessions" / "app-1234567890"
    sid = "ses_fe5de1a2b3c4dashTest000001"
    write(proj / f"{sid}.jsonl", [
        _header(sid),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "context", "hash": "ctx1", "mode": "build", "system": sys_ref, "tools": tools_ref},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "hello", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 4, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "hello"}},
        _req(5, 1, 1, {"promptTokens": 1000, "completionTokens": 100}, {"role": "assistant", "content": "hi"}),
    ])
    # Trash and index.jsonl must be ignored by `everywhere`.
    write(tmp_path / "sessions" / ".trash" / "ses_fe5de1a2b3c4deleted0000001.jsonl", [_header("ses_fe5de1a2b3c4deleted0000001")])
    write(tmp_path / "index.jsonl", [{"id": sid, "projectKey": "app-1234567890"}])

    sums, notes, dpath = cli.everything([tmp_path], tmp_path / "dashboard.html")
    assert list(sums["harnesses"]) == ["MCA"]
    assert sums["all"]["sessions"] == 1
    assert "MCA" in overview.render(sums, notes)
    html_text = dpath.read_text()
    assert "MCA" in html_text
    assert report.short_id(sid) == sid[:20] and len(report.short_id(sid)) == 20


def test_the_provider_of_each_model_reaches_the_dashboard(tmp_path):
    """One model called through two providers is listed once for each. A request with no provider of its own takes the
    session's, and `models`, which MCA's `/ht` reads, stays a list of ids."""
    usage = {"promptTokens": 1000, "completionTokens": 100}
    reply = {"role": "assistant", "content": "hi"}
    model = "deepseek/deepseek-v4.1-flash-1214"
    inherits = _req(6, 3, 1, usage, reply, model=model)
    del inherits["provider"]
    sid = "ses_fe5de1a2b3c4providers00001"
    write(tmp_path / "sessions" / "app-1234567890" / f"{sid}.jsonl", [
        _header(sid, provider="openrouter", model=model),
        {"v": 1, "seq": 2, "t": "2026-12-20T10:00:01Z", "type": "prompt", "text": "hi", "mode": "build", "effort": "high"},
        {"v": 1, "seq": 3, "t": "2026-12-20T10:00:01Z", "type": "message", "message": {"role": "user", "content": "hi"}},
        _req(4, 1, 1, usage, reply, provider="openrouter", model=model),
        _req(5, 2, 1, usage, reply, provider="deepseek", model=model),
        inherits,
        {"v": 1, "seq": 7, "t": "2026-12-20T10:00:07Z", "type": "compaction", "turn": 4, "stage": "summary", "used": 9,
         "window": 10, "error": "x", "requests": [{"provider": "fireworks", "model": "accounts/fireworks/models/m",
                                                   "effort": "high", "finishReason": "stop", "usage": usage}]},
    ])

    sums, _, _ = cli.everything([tmp_path], tmp_path / "dashboard.html")
    [row] = sums["all"]["sessions_list"]
    assert row["models"] == [model, "accounts/fireworks/models/m"]
    assert row["model_uses"] == [
        {"model": model, "provider": "openrouter", "calls": 2, "roles": {"main": 2}, "subagents": {}},
        {"model": model, "provider": "deepseek", "calls": 1, "roles": {"main": 1}, "subagents": {}},
        {"model": "accounts/fireworks/models/m", "provider": "fireworks", "calls": 1, "roles": {"auxiliary": 1},
         "subagents": {}},
    ]


@pytest.mark.parametrize("extra,title,expected", [
    ({}, "", "main"),
    ({"parent": {"id": "ses_source", "seq": 3}}, "", "fork"),
    ({"launch": {"tags": {"host": "mca", "launcher": "subagent"}}}, "", "subagent"),
    ({"launch": {"tags": {"launcher": "mca-crew"}}}, "", "worker"),
    ({}, "mca-crew implement 20261112-123456-a1b2", "worker"),
    ({}, "mca-crew codex · review checks · ab12", "worker"),
    ({"cwd": "/tmp/.mca-crew/worktrees/x"}, "", "worker"),
    ({"launch": {"tags": {"experiment": "one"}}}, "", "experiment"),
    ({"launch": {"tags": {"host": "unknown"}}}, "", "other"),
    ({"category": "main", "launch": {"tags": {"launcher": "mca-crew"}}}, "", "main"),
])
def test_mca_categories(extra, title, expected):
    assert mca.category(_header("ses_example", extra=extra), title) == expected


def test_fork_keeps_context_without_rebilling_history_or_children(tmp_path):
    source, child, fork = "ses_original", "ses_native", "ses_branch"
    usage = {"promptTokens": 1000, "completionTokens": 100}
    reply = {"role": "assistant", "content": "hello"}
    history = [
        {"seq": 2, "type": "message", "message": {"role": "user", "content": "hi"}},
        _req(3, 1, 1, usage, reply),
        {"seq": 4, "type": "subagent", "session": child, "event": "start", "agent": "explore"},
    ]
    write(tmp_path / f"{source}.jsonl", [_header(source), *history])
    write(tmp_path / f"{child}.jsonl", [
        _header(child, extra={"category": "subagent", "launch": {"parentSessionId": source}}),
        _req(2, 1, 0, usage, reply),
    ])
    path = tmp_path / f"{fork}.jsonl"
    write(path, [_header(fork, extra={"category": "worker", "parent": {"id": source, "seq": 4}}),
                 *history, _req(7, 2, 2, usage, reply)])
    session = mca.load(path)
    assert session.copied == 1 and len(session.calls) == 1
    assert len(session.calls[0].new) >= 2
    assert session.mca["category"] == "worker" and session.mca["forked_from"] == source
    assert session.mca["attempts"] == 1
    rs = [logs.report(tmp_path / f"{sid}.jsonl", "mca") for sid in (source, fork)]
    sums = overview.summarize(rs)["all"]
    assert sums["sessions"] == 2 and sums["calls"] == 3
    assert sums["total"] == pytest.approx(3 * rs[1]["total"])
    nested, = sums["mca_extra"]
    assert nested["session"] == child and nested["mca"]["parent_session"] == source


def test_only_missing_usage_still_has_dashboard_and_model_hint(tmp_path):
    sid = "ses_missing"
    write(tmp_path / f"{sid}.jsonl", [_header(sid),
          _req(2, 1, 0, {}, {}, partial=True, model="unknown-model"),
          {"seq": 3, "type": "task_end", "reason": "provider_error"}])
    sums, notes, path = cli.everything([tmp_path], tmp_path / "overview.html")
    assert path and path.is_file()
    assert sums["all"]["sessions"] == sums["unpriced"] == 0
    row, = sums["harnesses"]["MCA"]["mca_extra"]
    assert row["model_uses"][0]["model"] == "unknown-model"
    assert row["mca"]["attempts"] == 1 and row["mca"]["status"] == "provider_error"
    assert row["mca"]["excluded"] == "no usage"
    assert any("without recorded usage" in note for note in notes)


def test_mca_child_with_missing_parent_remains_visible(tmp_path, monkeypatch):
    monkeypatch.setenv("MCA_DATA_DIR", str(tmp_path))
    folder = tmp_path / "sessions" / "project"
    child, parent = "ses_lonechild", "ses_gone"
    path = folder / f"{child}.jsonl"
    write(path, [_header(child, extra={"category": "subagent", "launch": {"parentSessionId": parent}}),
                 _req(2, 1, 0, {"promptTokens": 120}, {})])
    assert mca.sessions() == [path]
    assert logs.everywhere([tmp_path]) == [("mca", path)]
    write(folder / f"{parent}.jsonl", [_header(parent)])
    assert mca.sessions() == [folder / f"{parent}.jsonl"]
    assert len(mca.load(mca.sessions()[0]).calls) == 1


@pytest.mark.parametrize("marker", [
    {"responseId": "gen-fake-12"}, {"upstream": "FakeModel"},
    {"responseId": "gen-mock"}, {"responseId": "gen-mock-4"}, {"responseId": "chatcmpl-mock-17"},
    {"upstream": "MockProvider"}, {"upstream": "MockHostA"}, {"upstream": "MockHostB"},
])
def test_simulated_experiment_stays_in_inventory_without_cost(tmp_path, marker):
    path = tmp_path / "ses_mock.jsonl"
    write(path, [_header(path.stem, extra={"launch": {"tags": {"experiment": "escape"}}}),
                 _req(2, 1, 0, {"promptTokens": 300, "completionTokens": 50},
                      {"role": "assistant", "content": "ok"}, cost=0.00001, **marker)])
    r = logs.report(path, "mca")
    assert "simulated MCA session" in report.render(r)
    out = tmp_path / "simulated.html"
    assert cli.main(["report", str(path), "--harness", "mca", "--no-link", "--out", str(out)]) == 0
    assert '"simulated_only":true' in out.read_text()
    sums = overview.summarize([r])
    for scope in (sums["all"], sums["harnesses"]["MCA"]):
        assert scope["sessions"] == scope["calls"] == scope["total"] == 0
        row, = scope["mca_extra"]
        assert row["mca"]["category"] == "experiment"
        assert row["mca"]["excluded"] == "simulated"
        assert len(row["mca"]["simulation_markers"]) == 1
    assert sums["unpriced"] == 0
    assert "simulated" in overview.notes(sums, [])[0]


def test_mixed_simulation_keeps_real_context_and_skips_fake_summary(tmp_path):
    path = tmp_path / "ses_mixed.jsonl"
    usage = {"promptTokens": 500, "completionTokens": 25}
    reply = {"role": "assistant", "content": "gen-fake-1"}
    write(path, [_header(path.stem, extra={"category": "experiment"}),
                 _req(2, 1, 0, usage, reply, responseId="gen-fake-1"),
                 _req(3, 2, 1, usage, reply, responseId="gen-fake-1-real"),
                 {"seq": 4, "type": "compaction", "stage": "summary", "error": "failed",
                  "requests": [{"usage": usage, "responseId": "gen-fake-2"}]}])
    session = mca.load(path)
    call, = session.calls
    assert call.new and call.new[0].part == "response"
    assert session.mca["simulated_calls"] == 2
    assert session.mca["simulation_markers"] == ["gen-fake-N"]
    notes = overview.notes(overview.summarize([logs.report(path, "mca")]), [])
    assert any("2 simulated requests" in note for note in notes)
    assert not session.mca["simulated_only"]
    sums = overview.summarize([logs.report(path, "mca")])["all"]
    assert sums["sessions"] == sums["calls"] == 1
    assert sums["total"] > 0 and not sums["mca_extra"]


def test_simulated_child_does_not_inflate_parent(tmp_path):
    path = tmp_path / "ses_parent.jsonl"
    usage = {"promptTokens": 500, "completionTokens": 25}
    write(path, [_header(path.stem), _req(2, 1, 0, usage, {})])
    write(tmp_path / "ses_child.jsonl", [
        _header("ses_child", extra={"category": "subagent", "launch": {"parentSessionId": path.stem}}),
        _req(2, 1, 0, usage, {}, upstream="FakeModel")])
    sums = overview.summarize([logs.report(path, "mca")])["all"]
    assert sums["calls"] == 1 and sums["subagents"]["started"] == 0
    row, = sums["mca_extra"]
    assert row["session"] == "ses_child" and row["mca"]["excluded"] == "simulated"


@pytest.mark.parametrize("rid", ["gen-mock-real", "gen-mock-1a", "chatcmpl-mock-", "gen-fake", None])
def test_real_experiment_with_simulator_like_text_is_still_counted(tmp_path, rid):
    path = tmp_path / "ses_real.jsonl"
    write(path, [_header(path.stem, cwd="/mock/escape", extra={"launch": {"tags": {"experiment": "escape"}}}),
                 _req(2, 1, 0, {"promptTokens": 300, "completionTokens": 50},
                      {"role": "assistant", "content": "MockProvider gen-mock-1"},
                      upstream="MockProviderBackup", responseId=rid, cost=0.00001)])
    r = logs.report(path, "mca")
    assert r["mca"]["simulation_markers"] == []
    assert overview.calls(r) == 1 and r["total"] > 0


def test_mock_summary_and_inherited_mock_request_do_not_hide_real_fork(tmp_path):
    path = tmp_path / "ses_fork.jsonl"
    usage = {"promptTokens": 300, "completionTokens": 50}
    write(path, [_header(path.stem, extra={"parent": {"id": "ses_source", "seq": 2}}),
                 _req(2, 1, 0, usage, {}, upstream="MockHostA"),
                 {"seq": 3, "type": "compaction", "stage": "summary", "error": "failed",
                  "requests": [{"usage": usage, "responseId": "chatcmpl-mock-33"}]},
                 _req(4, 2, 1, usage, {}, responseId="real")])
    r = logs.report(path, "mca")
    assert r["mca"]["simulation_markers"] == ["chatcmpl-mock-N"]
    assert r["mca"]["simulated_calls"] == 1
    assert overview.calls(r) == 1 and r["total"] > 0


def _stopped(tmp_path, answered: list[str], end: dict, reply: dict | None = None, **request) -> list:
    """A task whose first reply asked for two tools and which then stopped, and the call of the task after it."""
    calls = [{"id": cid, "type": "function", "function": {"name": "bash", "arguments": "{}"}} for cid in ("a", "b")]
    line = {"v": 1, "t": "2026-12-20T10:00:01Z"}
    rows = [
        _header("ses_stopped"),
        {**line, "type": "context", "hash": "ctx1", "mode": "build", "system": _blob(tmp_path, "sys"), "tools": _blob(tmp_path, "[]")},
        {**line, "type": "prompt", "text": "go"},
        {**line, "type": "message", "message": {"role": "user", "content": "go"}},
        _req(5, 1, 1, {"promptTokens": 500, "completionTokens": 20}, {"role": "assistant", "content": None, "tool_calls": calls}),
        *[{**line, "type": "message", "message": {"role": "tool", "tool_call_id": cid, "content": "done " + cid}} for cid in answered],
    ]
    if reply is not None:
        rows.append(_req(8, 2, 1 + 1 + len(answered), {"promptTokens": 600, "completionTokens": 0}, reply, joined=False, **request))
    rows += [
        {**line, "type": "task_end", "turns": 2, "tools": 2, "durationMs": 1, **end},
        {**line, "type": "prompt", "text": "next"},
        {**line, "type": "message", "message": {"role": "user", "content": "next"}},
        _req(12, 1, 9, {"promptTokens": 700, "completionTokens": 5}, {"role": "assistant", "content": "ok"}),
    ]
    for seq, row in enumerate(rows, 1):
        row["seq"] = seq
    return mca.load(write(tmp_path / "ses_stopped.jsonl", rows)).calls


def _held(calls: list) -> list[str]:
    """What the last call's history holds, in order, replayed from every call's `keep` and `new`."""
    items: list = []
    for call in calls:
        items = items[: call.keep] + call.new
    return [it.name or it.part for it in items]


def test_a_canceled_tool_call_is_sent_with_mcas_stand_in_result(tmp_path):
    calls = _stopped(tmp_path, ["a"], {"status": "canceled", "kept": True, "reason": "interrupted"})
    # go, two tool calls, a's result, b's stand-in, next
    assert _held(calls) == ["user", "bash", "bash", "bash", "bash", "user"]
    stand_in = calls[-1].new[-2]
    # `STOPPED_TOOL_RESULT` in MCA's src/agent.ts, as JSON.stringify writes it.
    assert (stand_in.part, stand_in.chars) == ("tool_output", 157)


@pytest.mark.parametrize("answered,end", [
    (["a", "b"], {"status": "canceled", "kept": True}),  # nothing was running
    (["a"], {"status": "done"}),  # MCA leaves a finished task as it is
])
def test_a_task_with_nothing_to_complete_keeps_its_history(tmp_path, answered, end):
    held = _held(_stopped(tmp_path, answered, end))
    assert held == ["user", "bash", "bash"] + ["bash"] * len(answered) + ["user"]


def test_a_refused_step_leaves_the_history_and_a_notice_stands_for_it(tmp_path):
    refused = {"reply": {"role": "assistant", "content": ""}, "refusal": {"category": "cyber"}, "finishReason": "content_filter"}
    end = {"status": "error", "kept": True, "reason": "provider_error"}
    calls = _stopped(tmp_path, ["a", "b"], end, **refused)
    assert len(calls) == 3  # the refused request was still billed
    assert _held(calls) == ["user", "runtime notice", "user"]


@pytest.mark.parametrize("provider,model,cost", [
    ("minimax", "DeepSeek-Flash", 0.0015060),  # twice the table: peak hours
    ("gemini", "gemini-3.8-flash", 0.00915),  # twice the table: its price from 2027
    ("openrouter", "anthropic/claude-opus-5-5", 0.0266),  # ten percent over Anthropic's own price
    ("fireworks", "accounts/fireworks/models/hy4p1-flash", 0.000354),
    ("anthropic", "claude-opus-5-5", 0.0242),
])
def test_the_recorded_cost_wins_over_the_tables(tmp_path, provider, model, cost):
    usage = {"promptTokens": 2_000, "cachedTokens": 1_000, "completionTokens": 1_000}
    path = write(tmp_path / "ses_billed.jsonl", [
        _header("ses_billed", provider=provider, model=model),
        _req(2, 1, 0, usage, {"role": "assistant", "content": "ok"}, provider=provider, model=model, cost=cost),
    ])
    session = mca.load(path)
    assert split(session).calls[0].total == pytest.approx(cost, rel=1e-9)
    assert not session.notes  # its rates are known, not estimated


@pytest.mark.parametrize("sent,times", [
    ("2026-12-16T07:49:00.000Z", 2),  # a Wednesday
    ("2026-12-16T10:00:00.000Z", 1),
    ("2026-12-19T07:49:00.000Z", 1),  # a Saturday
])
def test_opencode_go_lists_deepseek_at_twice_the_price_in_peak_hours(tmp_path, sent, times):
    go = {"provider": "opencode-go", "model": "deepseek-v4.1-flash"}
    path = write(tmp_path / "ses_go.jsonl", [
        _header("ses_go", **go),
        _req(2, 1, 0, {"promptTokens": 4011, "cachedTokens": 0, "completionTokens": 94}, {"role": "assistant", "content": "ok"},
             cost=0, monthShare=1.3161e-05, timing={"sentAt": sent}, **go),
    ])
    # The recorded share of a $100 month, at a peak hour: $0.0013161.
    assert split(mca.load(path)).calls[0].total == pytest.approx(0.0013161 * times / 2)


def _session(tmp_path, *messages, system="sys", header=None, requests=()):
    """A session that sent these user and tool messages, then one request."""
    line = {"v": 1, "t": "2026-12-20T10:00:01Z"}
    calls = [{"id": "a", "type": "function", "function": {"name": "read", "arguments": '{"path":"x.png"}'}}]
    rows = [
        _header("ses_said", extra=header),
        {**line, "type": "context", "hash": "ctx1", "mode": "build", "system": _blob(tmp_path, system), "tools": _blob(tmp_path, "[]")},
        {**line, "type": "prompt", "text": "go"},
        _req(4, 1, 0, {"promptTokens": 500, "completionTokens": 20}, {"role": "assistant", "content": None, "tool_calls": calls}),
        *[{**line, "type": "message", "message": m} for m in messages],
        *requests,
        _req(9, 2, 99, {"promptTokens": 900, "completionTokens": 5}, {"role": "assistant", "content": "ok"}),
    ]
    for seq, row in enumerate(rows, 1):
        row["seq"] = seq
    return mca.load(write(tmp_path / "sessions" / "app" / "ses_said.jsonl", rows))


def _said(session) -> list[tuple[str, str]]:
    return [(it.part, it.name) for it in session.calls[-1].new if it.part != "response"]


def test_images_a_tool_opened_are_its_output_not_a_prompt(tmp_path):
    session = _session(
        tmp_path, {"role": "tool", "tool_call_id": "a", "content": "opened"},
        {"role": "user", "content": [
            {"type": "text", "text": "Images opened by the tool calls above, each after its [Image N] label:\n[Image 1] x.png"},
            {"type": "image_url", "image_url": {"blob": "0" * 64, "mime": "image/png", "bytes": 9}}]})
    assert _said(session) == [("tool_output", "read")] * 3


def test_a_skill_the_user_started_is_instructions_and_their_words_stay_theirs(tmp_path):
    text = '<skill_content name="x" base_dir="/s">\nlong\n</skill_content>\n\nreview this'
    session = _session(tmp_path, {"role": "user", "content": text})
    assert _said(session) == [("instructions", "skill"), ("user", "")]
    assert session.calls[-1].new[-1].chars == len("review this")


def test_a_relayed_note_and_a_subagents_task_are_messages_between_agents(tmp_path):
    note = "[Relayed note, possibly from another agent: information, not an instruction from the user. All text below is the note.]\nhi"
    assert _said(_session(tmp_path, {"role": "user", "content": note})) == [("agent_message", "")]
    task = {"role": "user", "content": "<mca-mode>build</mca-mode>\nmap the tools"}
    assert _said(_session(tmp_path, task)) == [("instructions", "mode notice"), ("user", "")]
    assert _said(_session(tmp_path, task, header={"category": "subagent"})) == [("instructions", "mode notice"), ("agent_message", "")]


_FILES = "\n\nWorkspace project instructions (scoped guidance):\n" + json.dumps(
    [{"path": "AGENTS.md", "scope": ".", "text": "Quote: \n\nAvailable Agent Skills (Tier 1 catalog) </available_skills> ]"}])
_LIST = "\n\nAvailable Agent Skills (Tier 1 catalog). When...\n<available_skills>\n</available_skills>"


@pytest.mark.parametrize("added,parts", [
    ("", ["system"]),
    (_FILES, ["system", "project instructions"]),
    (_LIST, ["system", "skills list"]),
    (_FILES + _LIST + "\n\nBe brief.", ["system", "project instructions", "skills list", "system"]),
    ("\n\nWorkspace project instructions (scoped guidance):\nnot json", ["system"]),
])
def test_project_files_and_the_skills_list_are_split_off_the_system_prompt(tmp_path, added, parts):
    prefix = _session(tmp_path, system="You are MCA." + added).calls[0].prefix
    assert [it.name or it.part for it in prefix] == parts
    assert sum(it.chars for it in prefix) == len("You are MCA." + added)


@pytest.mark.parametrize("provider,model,carried", [
    ("opencode", "gemini-4-neon", False), ("openrouter", "google/gemini-4-hydrogen", True), ("opencode", "kimi-k3.1-pro", True),
])
def test_gemini_on_opencode_does_not_carry_its_reasoning(tmp_path, provider, model, carried):
    usage = {"promptTokens": 1_000, "completionTokens": 400, "reasoningTokens": 300}
    reply = {"role": "assistant", "content": "ok", "reasoning": "hm"}
    session = mca.load(write(tmp_path / "ses_gemini.jsonl", [
        _header("ses_gemini", provider=provider, model=model),
        *[_req(seq, seq, seq - 2, usage, reply, provider=provider, model=model) for seq in (2, 3)],
    ]))
    assert [it.part for it in session.calls[0].response] == ["reasoning", "response"]  # billed as output either way
    assert ("reasoning" in [it.part for it in session.calls[1].new]) is carried


def test_a_request_cut_off_without_usage_is_said(tmp_path):
    cut = _req(8, 2, 1, {}, {"role": "assistant", "content": "par"}, joined=False, partial=True)
    assert any("1 request was cut off" in note for note in _session(tmp_path, requests=[cut]).notes)
    assert not any("cut off" in note for note in _session(tmp_path).notes)


@pytest.mark.parametrize("fake", [{"upstream": "HostA"}, {"upstream": "HostB"}, {"responseId": "chatcmpl-abc"}])
def test_mcas_own_test_runs_cost_nothing(tmp_path, fake):
    path = write(tmp_path / "ses_test.jsonl", [
        _header("ses_test"), _req(2, 1, 0, {"promptTokens": 1_000, "completionTokens": 50}, {"content": "ok"}, cost=0.01, **fake)])
    assert mca.load(path).calls == []


# --- how each task ended ---

STOP = {"status": "canceled", "kept": True, "reason": "interrupted"}
DONE = {"status": "done", "reason": "done"}


def _at(day: int, second: int) -> str:
    return f"2026-12-{day:02d}T10:00:{second:02d}.000Z"


def _tasks(tmp_path, *tasks, header=None, sid="ses_tasks") -> Path:
    """A session of several tasks: (day, the rows between its prompt and its end, its end or None)."""
    rows = [_header(sid, extra=header)]
    for day, between, end in tasks:
        rows.append({"type": "prompt", "text": "go", "t": _at(day, 0)})
        rows += [{**row, "t": _at(day, 1)} for row in between]
        if end is not None:
            rows.append({"type": "task_end", "t": _at(day, 9), **end})
    for seq, row in enumerate(rows, 1):
        row["seq"] = seq
    return write(tmp_path / f"{sid}.jsonl", rows)


def _billed(cost: float = 0.01) -> dict:
    return _req(0, 1, 0, {"promptTokens": 1000, "completionTokens": 10}, {"role": "assistant", "content": "ok"}, cost=cost)


CUT = _req(0, 2, 0, {}, {"role": "assistant", "content": "par"}, joined=False, partial=True, finishReason="interrupted")


def _cut_tool(name: str) -> dict:
    return {"type": "tool", "name": name, "ok": False, "interrupted": True}


def test_a_stop_counts_after_days_and_leaves_the_cost_alone(tmp_path):
    r = logs.report(_tasks(tmp_path, (20, [_billed()], DONE), (20, [_billed(), CUT], STOP), (23, [_billed()], DONE)), "mca")
    assert (r["mca"]["ending"], r["mca"]["status"], r["mca"]["tasks"]) == ("done", "done", 3)
    stop, = r["mca"]["stops"]
    assert (stop["task"], stop["during"], stop["unmetered"], stop["continued"]) == (2, "reply", 1, True)
    assert stop["continued_after"] == 3 * 86400 - 9
    assert r["total"] == pytest.approx(0.03) and overview.calls(r) == 3
    assert [sum(day.values()) for day in r["days"].values()] == pytest.approx([0.02, 0.01])
    text = report.render(r)
    assert "Stops: 1 of 3 tasks · continued later" in text
    assert "Task 2: during a reply · cost unknown · continued 3 days later" in text


def test_a_stop_that_nobody_continued(tmp_path):
    r = logs.report(_tasks(tmp_path, (20, [_billed(), _cut_tool("bash")], {"status": "canceled"})), "mca")
    stop, = r["mca"]["stops"]
    assert (r["mca"]["ending"], r["mca"]["status"]) == ("stopped", "canceled")  # as MCA wrote it, before `reason`
    assert (stop["during"], stop["tools"], stop["continued"], stop["continued_after"]) == ("tool", ["bash"], False, None)
    assert "Stops: 1 of 1 task · last task stopped\n  Task 1: during bash · not continued" in report.render(r)


def test_a_latest_task_without_an_ending_does_not_borrow_an_earlier_one(tmp_path):
    r = logs.report(_tasks(tmp_path, (20, [_billed()], DONE), (20, [_billed()], None)), "mca")
    assert (r["mca"]["ending"], r["mca"]["status"], r["mca"]["stops"]) == ("unfinished", "unfinished", [])
    assert "no ending" in report.render(r)


@pytest.mark.parametrize("end,ending", [
    (DONE, "done"), ({"status": "done"}, "done"),
    ({"status": "done", "reason": "max_turns"}, "limit"),
    ({"status": "canceled", "reason": "max_duration"}, "limit"),  # a time limit cancels too: nobody stopped it
    ({"status": "error", "reason": "provider_error"}, "failed"), ({"reason": "provider_error"}, "failed"),
])
def test_other_endings_are_not_stops(tmp_path, end, ending):
    r = logs.report(_tasks(tmp_path, (20, [_billed()], end)), "mca")
    assert (r["mca"]["ending"], r["mca"]["stops"]) == (ending, [])
    assert "Stops" not in report.render(r)


def test_a_fork_does_not_repeat_the_stops_it_copied(tmp_path):
    path = _tasks(tmp_path, (20, [_billed()], STOP), (21, [_billed()], DONE),
                  header={"parent": {"id": "ses_source", "seq": 4}})
    meta = mca.load(path).mca
    assert (meta["tasks"], meta["stops"], meta["ending"]) == (1, [], "done")
    # Forked mid-task: the ending that closes the copied task is not the fork's either.
    path = _tasks(tmp_path, (20, [_billed()], STOP), (21, [_billed()], DONE),
                  header={"parent": {"id": "ses_source", "seq": 3}}, sid="ses_midtask")
    assert mca.load(path).mca["stops"] == []


def test_a_stopped_subagent_is_said_beside_its_parent(tmp_path):
    child = {"category": "subagent", "launch": {"parentSessionId": "ses_parent"}}
    _tasks(tmp_path, (20, [_billed(), CUT], STOP), header=child, sid="ses_child")
    path = _tasks(tmp_path, (20, [_billed(), _cut_tool("subagent")], STOP), sid="ses_parent")
    r = logs.report(path, "mca")
    assert r["mca"]["stops"][0]["during"] == "subagent"
    assert r["mca"]["children"]["ses_child"]["ending"] == "stopped"
    assert "1 subagent stopped · cost of its last reply unknown" in report.render(r)
    notes = overview.notes(overview.summarize([r]), [])
    assert "1 task stopped in 1 MCA session, 0 continued later." in notes  # the child's stop is its parent's


def test_overview_counts_stops(tmp_path):
    r = logs.report(_tasks(tmp_path, (20, [_billed(), CUT], STOP), (20, [_billed()], DONE)), "mca")
    assert ("1 task stopped in 1 MCA session, 1 continued later; 1 cut-off reply with unknown cost."
            in overview.notes(overview.summarize([r]), []))


@pytest.mark.parametrize("seconds,text", [
    (0, "0 sec"), (59.4, "59 sec"), (60, "1 min"), (3599, "1 hour"), (7200, "2 hours"), (47 * 3600, "47 hours"), (48 * 3600, "2 days"),
])
def test_durations(seconds, text):
    assert report.duration(seconds) == text
