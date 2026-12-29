"""Replay the real MCA recordings when the two repositories are checked out together."""

import os
from pathlib import Path

import pytest

from harnesstax.adapters import mca
from harnesstax.analysis import analyze
from harnesstax.split import split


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
    }
    paths = mca.sessions()
    assert sorted(p.parent.name for p in paths) == sorted(expected)
    for path in paths:
        name = path.parent.name
        main, children, summaries, inputs, outputs, masks = expected[name]
        session = mca.load(path)
        report = analyze(session, split(session))
        calls = {role: row["calls"] for role, row in report["roles"].items()}
        assert (calls["main"], calls.get("subagent", 0), calls.get("auxiliary", 0)) == (main, children, summaries), name
        assert sum(c.usage.input for c in session.calls) == inputs, name
        assert sum(c.usage.output for c in session.calls) == outputs, name
        assert report["subagents"]["started"] == {"one-child": 1, "two-children": 2, "child-compaction": 1}.get(name, 0), name
        assert report["mask_compactions"] == len(masks), name
        assert report["compactions"] == summaries, name
        events = report["compaction_events"]
        sweeps = [e for e in session.compaction_events if e.stage == "mask"]
        assert [e.masked for e in sweeps] == masks, name
        if name == "child-compaction":
            run, = report["subagents"]["runs"]
            assert run["mask_compactions"] == 3 and run["compactions"] == 0
            assert [(e.agent, e.calls_before) for e in sweeps] == [(run["id"], n) for n in (10, 15, 19)]
            assert events == [] and report["growth"]["calls"] == 2
            assert run["growth"]["calls"] == 21
            assert report["total"] == pytest.approx(0.007812318195)
        else:
            assert [e["masked"] for e in events if e["stage"] == "mask"] == masks, name
        if name == "two-stage":
            assert events[-1]["stage"] == "summary" and events[-1]["after_call"] == 163
            assert report["roles"]["auxiliary"]["cost"] == pytest.approx(0.00170708076)
