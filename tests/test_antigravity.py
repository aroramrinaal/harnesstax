"""Antigravity adapter: discovery, the database's protobuf, background tasks, compaction, subagents and prices."""

from __future__ import annotations

import json
import sqlite3
from contextlib import closing

import pytest
from make_logs import write

from harnesstax import cli, logs, overview, prices
from harnesstax.adapters import antigravity
from harnesstax.adapters.antigravity import pricing, protobuf, store
from harnesstax.analysis import analyze
from harnesstax.split import split

MAIN = "aaaaaaaa-0000-4000-8000-000000000001"
CHILD = "bbbbbbbb-0000-4000-8000-000000000002"
OTHER = "cccccccc-0000-4000-8000-000000000003"
TIMES = "Created At: 2026-12-20T10:00:00Z\nCompleted At: 2026-12-20T10:00:01Z\n"


def pb(*fields) -> bytes:
    """A protobuf message of (number, value) fields: an int, text, or an inner message's bytes."""
    def varint(n):
        out = bytearray()
        while n > 0x7F:
            out.append(n & 0x7F | 0x80)
            n >>= 7
        return bytes([*out, n])

    out = b""
    for number, value in fields:
        if isinstance(value, int):
            out += varint(number << 3) + varint(value)
        else:
            data = value.encode() if isinstance(value, str) else value
            out += varint(number << 3 | 2) + varint(len(data)) + data
    return out


def generation(fresh, cached, output, reasoning, prompt=()) -> bytes:
    """A row of gen_metadata: a call's tokens, and the prompt when it is the latest."""
    usage = pb((2, fresh), (3, output), (5, cached), (9, reasoning), (10, output - reasoning))
    return pb((1, pb(*prompt, (4, usage))))


def prompt(tools=("read_file", "run_command")):
    """The fields of a prompt: a system prompt in two sections, and tool definitions."""
    sections = {"identity": "You are Antigravity. " * 20, "user_rules": "Always write tests. " * 10}
    return [(1, "".join(sections.values())), *((8, pb((1, t), (2, f"{t} does it"), (3, "{}"))) for t in tools),
            *((16, pb((1, k), (2, v))) for k, v in sections.items())]


def respond(step, fresh, cached, output, text="", calls=(), model="gemini-4-neon-high", **extra):
    return {"step_index": step, "source": "MODEL", "type": "PLANNER_RESPONSE", "status": "DONE",
            "created_at": f"2026-12-20T10:00:{step:02d}Z", "model": model, "input_tokens": fresh,
            "cache_read_tokens": cached, "output_tokens": output, "content": text,
            "tool_calls": [{"name": n, "args": a} for n, a in calls], **extra}


def step(index, kind, content, **extra):
    source = {"USER_INPUT": "USER_EXPLICIT", "GENERIC": "MODEL"}.get(kind, "SYSTEM")
    return {"step_index": index, "source": source, "type": kind, "status": "DONE",
            "created_at": f"2026-12-20T10:00:{index:02d}Z", "content": content, **extra}


def asks(index, text):
    return step(index, "USER_INPUT", f"<USER_REQUEST>\n{text}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nnow\n</ADDITIONAL_METADATA>")


def says(index, sender, text):
    return step(index, "SYSTEM_MESSAGE", f"<SYSTEM_MESSAGE>\n[Message] sender={sender} content={text}\n</SYSTEM_MESSAGE>")


def conversation(root, cid, rows, generations=None, about=b""):
    """Write a conversation: its transcript with the copies kept beside it, and its database (None: no database)."""
    file = write(store.transcript(root, cid), rows)
    write(file.with_name("transcript.jsonl"), rows)
    write(file.parent / "chunks" / "transcript_full" / "00000000.jsonl", rows)
    if generations is not None:
        path = root / "conversations" / f"{cid}.db"
        path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("CREATE TABLE gen_metadata (idx integer, data blob)")
            db.execute("CREATE TABLE trajectory_metadata_blob (id text, data blob)")
            db.executemany("INSERT INTO gen_metadata VALUES (?, ?)", enumerate(generations))
            db.execute("INSERT INTO trajectory_metadata_blob VALUES ('main', ?)", (about,))
    return file


def summarize(root, *rows):
    """Write conversation_summaries.db: (id, parent, agent name, folder) rows."""
    with closing(sqlite3.connect(root / "conversation_summaries.db")) as db, db:
        db.execute("CREATE TABLE conversation_summaries (conversation_id text, parent_conversation_id text, "
                   "agent_name text, workspace_uris text, last_modified_time text)")
        db.executemany("INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, '')",
                       [(i, up, kind, json.dumps([f"file://{where}"])) for i, up, kind, where in rows])


def family(root, listed=True):
    """A conversation that starts a browser subagent, which reports back."""
    started = f'{TIMES}{TIMES}Created the following subagent:\n{{\n  "conversationId":  "{CHILD}"\n}}'
    main = conversation(root, MAIN, [
        asks(0, "check the page"),
        respond(1, 2000, 0, 100, calls=[("invoke_subagent", {"TypeName": "browser", "Role": "Checker", "Prompt": "look"})]),
        step(2, "GENERIC", started),
        says(3, CHILD, "The page is fine. " * 20),
        respond(4, 400, 2000, 50, "All good."),
    ], [generation(2000, 0, 100, 40), generation(400, 2000, 50, 0, prompt())], pb((7, "file:///w/my%20app")))
    conversation(root, CHILD, [
        says(0, MAIN, "look at the page"),
        respond(1, 1000, 0, 30, "Done.", model="gemini-4-hydrogen-tiered-high"),
    ], [generation(1000, 0, 30, 10, prompt(["webview_browser"]))],
        pb((5, MAIN), (7, "file:///w/my%20app"), (8, pb((1, "browser"), (2, "Checker")))))
    if listed:
        summarize(root, (MAIN, "", "", "/w/my%20app"), (CHILD, MAIN, "browser", "/w/my%20app"))
    return main


def test_protobuf_reads_paths_and_rejects_what_is_no_message():
    message = pb((1, pb((2, 300), (3, "hi"), (3, "there"))), (4, 7))
    assert protobuf.number(message, 1, 2) == 300 and protobuf.number(message, 9) == 0
    assert protobuf.text(message, 1, 3) == "hi" and len(protobuf.every(message, 1, 3)) == 2
    assert protobuf.every(message, 4, 1) == []  # a number holds no fields
    assert list(protobuf.fields(b"\x09" + b"\0" * 8 + b"\x15" + b"\0" * 4)) == [(1, b"\0" * 8), (2, b"\0" * 4)]
    for broken in (b"\x0a\x05hi", b"\xff" * 12, b"\x0b"):  # cut short, no varint, an unknown wire type
        with pytest.raises(ValueError):
            list(protobuf.fields(broken))


def test_tokens_prompt_and_message_parts(tmp_path):
    image = {"mime_type": "image/png", "uri": "file:///x.png"}
    log = conversation(tmp_path, MAIN, [
        asks(0, "read it"),
        respond(1, 3000, 0, 200, thinking="hmm", calls=[("read_file", {"Path": "/w/a.py"}),
                                                       ("run_command", {"CommandLine": "ls -la"})]),
        step(2, "GENERIC", TIMES + TIMES + "x" * 500),
        step(3, "GENERIC", TIMES + TIMES + "ok", media=[image]),
        step(4, "ERROR_MESSAGE", "Error: try again"),
        respond(5, 1600, 3000, 40, "Read."),
    ], [generation(3000, 0, 200, 150), generation(0, 0, 0, 0), generation(1600, 3000, 40, 0, prompt())])

    s = antigravity.load(log)
    first, second = s.calls
    assert s.harness == "Antigravity" and s.id == MAIN and s.tool_defs_logged and not s.notes
    # input_tokens leaves out the cache reads; the output includes the reasoning, which the database counts.
    assert (first.usage.fresh, first.usage.cache_read, first.usage.input) == (3000, 0, 3000)
    assert (first.usage.output, first.usage.reasoning) == (200, 150)
    assert second.usage.input == 4600 and second.usage.reasoning == 0
    # The prompt, which only the latest call keeps, stands for every call's.
    assert [(it.part, it.name) for it in first.prefix] == [
        ("tool_defs", "read_file"), ("tool_defs", "run_command"), ("system", ""), ("instructions", "your rules")]
    assert first.prefix[0] is second.prefix[0]
    # What the user typed is told apart from what Antigravity adds to it.
    assert [it.part for it in first.new] == ["user", "instructions"]
    assert first.new[0].chars == len("<USER_REQUEST>\nread it\n</USER_REQUEST>")
    # Outputs go to their calls, without the times the model does not see, and with their images.
    read, run = s.tool_calls
    assert (read.label, run.label) == ("/w/a.py", "ls -la")
    assert read.output.chars == len(TIMES) + 500 and run.output.chars > 3000
    assert [it.part for it in second.new] == ["reasoning", "response", "response", "tool_output", "tool_output",
                                              "instructions"]
    report = analyze(s, split(s))
    assert report["total"] == pytest.approx((4600 * 3 + 3000 * 0.15 + 240 * 15) / 1e6)


def test_background_task_results_are_the_output_of_their_call(tmp_path):
    log = conversation(tmp_path, MAIN, [
        asks(0, "test it"),
        respond(1, 1000, 0, 50, calls=[("run_command", {"CommandLine": "pytest"})]),
        step(2, "GENERIC", TIMES + f"Tool is running as a background task with task id: {MAIN}/task-2"),
        says(3, f"{MAIN}/task-2", "exit code 0 " * 50),
        says(4, f"{MAIN}/task-99", "from a call the log does not have"),
        says(5, "system", "[Notice] work efficiently"),
        respond(6, 900, 1000, 10, "Passed."),
    ], [])
    new = antigravity.load(log).calls[1].new
    assert [(it.part, it.name, it.label) for it in new[2:]] == [
        ("tool_output", "run_command", "pytest"), ("tool_output", "", "background task"),
        ("instructions", "notices", "")]


def test_compaction_is_a_call_and_replaces_the_context(tmp_path):
    log = conversation(tmp_path, MAIN, [
        asks(0, "go"),
        respond(1, 50_000, 0, 100, "Going."),
        step(2, "CHECKPOINT", "# Resuming from a compaction", input_tokens=2000, cache_read_tokens=50_000,
             output_tokens=700),
        respond(3, 3000, 0, 20, "Back."),
    ], [])
    s = antigravity.load(log)
    assert s.compactions == 1 and [c.role for c in s.calls] == ["main", "auxiliary", "main"]
    assert s.calls[1].model == "gemini-4-neon-high" and s.calls[1].usage.input == 52_000  # the model in use
    assert s.calls[2].keep == 0 and [it.part for it in s.calls[2].new] == ["summary"]


@pytest.mark.parametrize("listed", [True, False], ids=["summaries", "no summaries"])
def test_subagents_are_read_with_their_parent(tmp_path, listed):
    main = family(tmp_path, listed)
    assert logs.everywhere([tmp_path]) == [("antigravity", main)]  # no subagent, no copy, no chunk
    assert {f.name for f in logs.read_with("antigravity", main)} == {
        "transcript_full.jsonl", f"{MAIN}.db", f"{CHILD}.db"}

    s = antigravity.load(main)
    child = s.agents[CHILD]
    assert (child.type, child.description, child.parent) == ("browser", "Checker", "main")
    assert s.cwd == "/w/my app"
    assert [(c.agent, c.role) for c in s.calls] == [("main", "main"), ("main", "main"), (CHILD, "subagent")]
    assert "agent_message" in [it.part for it in s.calls[1].new]  # the subagent's report
    assert [it.part for it in s.calls[2].new] == ["agent_message"]  # its task
    report = analyze(s, split(s))
    assert report["subagents"]["by_type"]["browser"]["started"] == 1
    assert report["subagents"]["runs"][0]["cost"] == pytest.approx((1000 * 1.5 + 30 * 7.5) / 1e6)


def test_found_by_folder_and_by_id(tmp_path, monkeypatch):
    root = tmp_path / "antigravity"  # where conftest.py points ANTIGRAVITY_DATA_DIR
    main = family(root)
    (tmp_path / "my app").mkdir()
    (root / "conversation_summaries.db").unlink()
    summarize(root, (MAIN, "", "", f"{tmp_path}/my%20app"), (CHILD, MAIN, "browser", f"{tmp_path}/my%20app"))
    assert antigravity.sessions() == [main] and logs.find_id("aaaaaaaa") == [main]
    monkeypatch.chdir(tmp_path / "my app")
    assert logs.latest("antigravity") == main
    monkeypatch.chdir(tmp_path)
    assert logs.latest("antigravity") is None


def test_detected_by_its_rows(tmp_path):
    log = conversation(tmp_path, MAIN, [asks(0, "hi"), respond(1, 100, 0, 5, "Hi.")], [])
    assert logs.detect(log) is antigravity and logs.written_by(log) == "antigravity"
    assert antigravity.load(log.with_name("transcript.jsonl")).path == str(log)  # the shortened copy: the full one
    alone = write(tmp_path / "elsewhere" / "copy.jsonl", [asks(0, "hi"), respond(1, 100, 0, 5, "Hi.")])
    assert antigravity.load(alone).id == "copy" and len(antigravity.load(alone).calls) == 1


def test_without_its_database_a_session_still_adds_up(tmp_path):
    rows = [asks(0, "hi"), respond(1, 5000, 0, 100, "Hi." * 20, thinking="hm" * 30)]
    s = antigravity.load(conversation(tmp_path, MAIN, rows))
    assert [it.part for it in s.calls[0].prefix] == ["harness_prompt"] and s.calls[0].usage.reasoning is None
    assert not s.tool_defs_logged and "could not be read" in s.notes[0]
    assert analyze(s, split(s))["total"] == pytest.approx((5000 * 3 + 100 * 15) / 1e6)

    broken = conversation(tmp_path, OTHER, rows)
    file = tmp_path / "conversations" / f"{OTHER}.db"
    file.parent.mkdir(exist_ok=True)
    file.write_bytes(b"not a database")
    assert "could not be read" in antigravity.load(broken).notes[0]


def test_reads_what_the_running_app_has_not_merged_yet(tmp_path):
    log = conversation(tmp_path, MAIN, [asks(0, "hi"), respond(1, 100, 0, 50, "Hi.")], [])
    file = store.database(log)
    with closing(sqlite3.connect(file)) as app:
        app.execute("PRAGMA journal_mode=WAL")
        app.execute("PRAGMA wal_autocheckpoint=0")
        app.execute("INSERT INTO gen_metadata VALUES (0, ?)", (generation(100, 0, 50, 20, prompt()),))
        app.commit()
        before = {f.name: f.read_bytes() for f in file.parent.iterdir()}
        assert antigravity.load(log).calls[0].usage.reasoning == 20
        assert {f.name: f.read_bytes() for f in file.parent.iterdir()} == before  # its files are left alone


def test_prices_follow_the_day_the_model_and_your_own(tmp_path):
    neon = pricing.price("gemini-4-neon-medium", 0, "2026-12-20T00:00:00Z")
    assert (neon.input, neon.cache_read, neon.cache_write, neon.output) == (3, 0.15, 3, 15)
    assert pricing.price("gemini-4-hydrogen-tiered-high", 0, "2026-12-20").input == 1.5
    assert pricing.price("gemini-3.8-flash-high", 0, "2026-12-31T23:59:59Z").output == 3.75
    assert pricing.price("gemini-3.8-flash-high", 0, "2027-01-01T00:00:00Z").output == 7.5
    assert pricing.price("claude-opus-5-5-high", 0, "2026-12-20") == prices.price("claude-opus-5-5")
    assert pricing.price("some-new-model", 0, "2026-12-20") is None

    late = {**respond(1, 100, 0, 5, "Hi."), "created_at": "2027-02-01T00:00:00Z"}
    s = antigravity.load(conversation(tmp_path, MAIN, [asks(0, "hi"), late], []))
    assert any("does not log cache writes" in n for n in s.notes)

    prices.private_home()
    (prices.home() / "prices.json").write_text(json.dumps({"models": {"gemini-4-neon": {
        "input": 1, "cache_read": 1, "cache_write": 1, "cache_write_long": 1, "output": 2}}}))
    assert pricing.price("gemini-4-neon-medium", 0, "2026-12-20").output == 2


def test_in_the_overview_and_the_dashboard(tmp_path):
    family(tmp_path / "logs")
    sums, notes, page = cli.everything([tmp_path / "logs"], tmp_path / "dashboard.html")
    assert list(sums["harnesses"]) == ["Antigravity"] and sums["all"]["sessions"] == 1
    assert "Antigravity" in overview.render(sums, notes) and "Antigravity" in page.read_text()
