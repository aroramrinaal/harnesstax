"""Replay the real MCA recordings when the two repositories are checked out together."""

import json
import os
from decimal import Decimal
from pathlib import Path

import pytest

from harnesstax import overview
from harnesstax.adapters import mca
from harnesstax.analysis import analyze
from harnesstax.split import split


def _hand_count(paths: list[Path]) -> dict[str, Decimal]:
    """What the lines themselves say was spent, in exact decimals and by none of the adapter's code: a fork's own
    lines, and for a judged call the sum of its stages when it has no cost of its own."""
    spent = {"calls": Decimal(0), "titles": Decimal(0), "auto_mode": Decimal(0)}
    for path in paths:
        rows = [json.loads(line, parse_float=Decimal) for line in path.read_text(encoding="utf-8").splitlines()]
        copied = (rows[0].get("parent") or {}).get("seq", 0)
        for row in rows[1:]:
            if row["seq"] <= copied:
                continue
            if row["type"] == "request":
                spent["calls"] += row.get("cost") or 0
            elif row["type"] == "compaction":
                spent["calls"] += sum(request.get("cost") or 0 for request in row.get("requests") or [])
            elif row["type"] in ("title", "title_cost"):
                spent["titles"] += row.get("cost") or 0
            elif row["type"] == "permission_judge":
                stages = sum((row.get(stage) or {}).get("cost") or 0 for stage in ("stage1", "stage2"))
                spent["auto_mode"] += row.get("cost", stages)
    return spent


def _matches_mca(path: Path, report: dict) -> None:
    """Each subagent's calls and checks here add up to what MCA saved it cost, however often it was continued."""
    saved: dict[str, list[Decimal]] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        row = json.loads(line, parse_float=Decimal)
        if row["type"] == "subagent" and row["event"] == "end":
            costs = saved.setdefault(row["session"], [Decimal(0), Decimal(0)])
            costs[0] += row["cost"]
            costs[1] += (row.get("autoMode") or {}).get("cost", 0)
    by = report["mca"]["auto_mode"]["by_subagents"]
    checks = {one["id"]: one["cost"] for one in by["agents"]}
    assert sorted(saved) == sorted(run["id"] for run in report["subagents"]["runs"])
    for run in report["subagents"]["runs"]:
        cost, checked = saved[run["id"]]
        assert checks.get(run["id"], 0.0) == pytest.approx(float(checked), abs=1e-12)
        assert run["cost"] + checks.get(run["id"], 0.0) == pytest.approx(float(cost), abs=1e-12)
    assert (by["checks"], report["mca"]["auto_mode"]["checks"]) == (4, 5)
    assert report["total"] == pytest.approx(0.005718152093, abs=1e-12)  # what OpenRouter billed for the whole run


def test_mca_reference_sessions(monkeypatch):
    root = Path(__file__).resolve().parents[2] / "minimal-coding-agent/test/fixtures/reference"
    if "MCA_REFERENCE_DIR" in os.environ:
        root = Path(os.environ["MCA_REFERENCE_DIR"])
    elif not root.is_dir():
        pytest.skip("Check out minimal-coding-agent alongside harnesstax or set MCA_REFERENCE_DIR")
    monkeypatch.setenv("MCA_DATA_DIR", str(root))

    # Main, child and summary calls, input and output tokens, and outputs cleared by each sweep.
    expected = {
        "mask-only":    (124, 0, 0, 10_330_289, 46_571, [33]),
        "two-stage":    (229, 0, 1, 20_368_007, 93_146, [17, 26, 49]),
        "one-child":    (2, 12, 0, 335_576, 6_576, []),
        "two-children": (9, 49, 0, 2_474_224, 24_560, []),
        "child-compaction": (2, 21, 0, 290_477, 3_760, [5, 5, 5]),
        "child-two-stage": (2, 15, 1, 246_776, 3_060, [3, 4]),
        "auto-mode": (57, 4, 0, 3_276_808, 8_540, []),
        "auto-worker": (2, 2, 0, 18_995, 396, []),
        "auto-crew": (18, 29, 0, 338_581, 9_133, []),
    }
    # Category, local requests, last outcome and inherited calls.
    cases = {
        "partial-reply": ("main", 1, "canceled", 0),
        "partial-token": ("main", 1, "canceled", 0),
        "interrupted-empty": ("main", 1, "canceled", 0),
        "canceled-read": ("main", 1, "canceled", 0),
        "canceled-read-again": ("main", 1, "canceled", 0),
        "rejected-worker": ("worker", 1, "provider_error", 0),
        "rejected-retries": ("main", 8, "provider_error", 0),
        "fork-source": ("main", 1, "done", 0),
        "fork-model": ("fork", 1, "done", 1),
        "fork-again": ("fork", 1, "done", 2),
        "auto-fork": ("fork", 4, "done", 57),
        "experiment": ("experiment", 2, "done", 0),
        "unknown-launch": ("other", 1, "done", 0),
    }
    paths = mca.sessions()
    assert sorted(p.parent.name for p in paths) == sorted(expected.keys() | cases.keys())
    reports = []
    for path in paths:
        name = path.parent.name
        session = mca.load(path)
        report = analyze(session, split(session))
        reports.append(report)
        counted = _hand_count([path, *(path.with_name(f"{child}.jsonl") for child in report["mca"].get("children", {}))])
        parts = {p["part"]: p["cost"] for p in report["parts"]}
        for part in ("auto_mode", "titles"):
            assert parts.get(part, 0.0) == pytest.approx(float(counted[part]), abs=1e-12), (name, part)
        if name != "mask-only":  # OpenCode Go logs no cost: its calls are shown at list prices
            assert report["total"] == pytest.approx(float(sum(counted.values())), abs=1e-12), name
        assert sum(parts.values()) == pytest.approx(report["total"], abs=1e-12), name
        if name in cases:
            meta = report["mca"]
            assert (meta["category"], meta["attempts"], meta["status"], report["copied"]) == cases[name]
            assert overview.calls(report) == (meta["attempts"] if meta["status"] == "done" else 0)
            if name.startswith("canceled-read"):
                assert meta["finish"] == "tool_calls"
            continue
        main, children, summaries, inputs, outputs, masks = expected[name]
        calls = {role: row["calls"] for role, row in report["roles"].items()}
        assert (calls["main"], calls.get("subagent", 0), calls.get("auxiliary", 0)) == (main, children, summaries), name
        assert sum(c.usage.input for c in session.calls) == inputs, name
        assert sum(c.usage.output for c in session.calls) == outputs, name
        assert report["subagents"]["started"] == {"two-children": 2, "auto-crew": 5}.get(name, int(children > 0)), name
        assert report["mask_compactions"] == len(masks), name
        assert report["compactions"] == summaries, name
        events = report["compaction_events"]
        sweeps = [e for e in session.compaction_events if e.stage == "mask"]
        assert [e.masked for e in sweeps] == masks, name
        if name in ("child-compaction", "child-two-stage"):
            run, = report["subagents"]["runs"]
            assert run["mask_compactions"] == len(masks) and run["compactions"] == summaries
            positions = (10, 15, 19) if name == "child-compaction" else (6, 9)
            assert [(e.agent, e.calls_before) for e in sweeps] == [(run["id"], n) for n in positions]
            assert events == [] and report["growth"]["calls"] == main
            assert run["growth"]["calls"] == children
            if name == "child-compaction":
                assert report["total"] == pytest.approx(0.007812318195)
            else:
                # MCA's parent records the inclusive child cost. HarnessTax splits off the checkpoint.
                child = path.with_name(run["id"] + ".jsonl")
                rows = [json.loads(line) for line in child.read_text(encoding="utf-8").splitlines()]
                summary, = [r for r in rows if r.get("stage") == "summary"]
                request, = summary["requests"]
                assert request["cost"] == pytest.approx(0.000796496976)
                aux, = [c for c in session.calls if c.role == "auxiliary"]
                assert aux.agent == run["id"]
                assert aux.usage.input == request["usage"]["promptTokens"]
                assert aux.usage.output == request["usage"]["completionTokens"]
                assert report["roles"]["auxiliary"]["cost"] == pytest.approx(request["cost"])
                parent = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
                end, = [r for r in parent if r.get("event") == "end"]
                assert run["cost"] + request["cost"] == pytest.approx(end["cost"])
                head_cost = sum(r["cost"] for r in parent if r["type"] == "request")
                assert report["total"] == pytest.approx(head_cost + end["cost"])
        else:
            assert [e["masked"] for e in events if e["stage"] == "mask"] == masks, name
        if name == "auto-crew":
            _matches_mca(path, report)
        if name == "two-stage":
            assert events[-1]["stage"] == "summary" and events[-1]["after_call"] == 163
            assert report["roles"]["auxiliary"]["cost"] == pytest.approx(0.00170708076)

    # The long session ran in Auto mode, was resumed, then forked: each says its own checks.
    autos = {r["cwd"]: r["mca"]["auto_mode"] for r in reports if r["mca"].get("auto_mode") and r["mca"]["category"] == "main"}
    long, (fork,) = autos["/workspace/parcel-desk"], [r["mca"]["auto_mode"] for r in reports
                                        if r["mca"].get("auto_mode") and r["mca"]["category"] == "fork"]
    assert (long["checks"], long["allowed"], long["blocked"], long["sandboxed"]) == (8, 7, 1, 21)
    assert long["asked"] == {"questions": 2, "allowed": 2, "declined": 0, "unanswered": 0}
    assert [(stage["checks"], stage["allowed"], stage["blocked"]) for stage in long["stages"]] == [(8, 5, 0), (3, 2, 1)]
    assert (fork["mode"], fork["checks"], fork["allowed"]) == ("auto", 2, 2)
    growth, = [r["growth"] for r in reports if r["mca"].get("auto_mode") is long]
    assert growth["last_input"] > 120_000

    summary = overview.summarize(reports)["all"]
    assert (summary["sessions"], summary["calls"]) == (15, 589)
    excluded = [row for row in summary["mca_extra"] if row["mca"].get("excluded")]
    assert len(excluded) == 7 and sum(row["mca"]["attempts"] for row in excluded) == 14
    assert all(row["model_uses"] and row["mca"]["excluded"] == "no usage" for row in excluded)
    rows = summary["sessions_list"] + summary["mca_extra"]
    assert len({row["session"] for row in rows}) == len(rows) == 34
    assert {row["mca"]["category"] for row in rows} == {"main", "subagent", "fork", "worker", "experiment", "other"}
