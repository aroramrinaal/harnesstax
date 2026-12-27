"""Every session at once: the logs found, the sums, the overview text and the dashboard."""

import io
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import pytest
from make_logs import cc_assistant, cc_usage, cc_user, codex_row, codex_text, pi_message, pi_usage, write
from test_pi import EXTENSION, node  # noqa: F401  (node: the fixture that runs Pi's extension)

from harnesstax import cli, logs, overview, prices, serve
from harnesstax.dashboard import page
from harnesstax.formatting import BOLD, END, PALETTES, dollars, foreground, plural, split_bar
from harnesstax.session import group

ROOT = Path(__file__).resolve().parent.parent
LAUNCHER = ROOT / "integrations" / "run_harnesstax.py"  # what the plug-ins of Claude Code and Pi run
LAUNCHERS = [LAUNCHER, ROOT / "src" / "codex-plugin" / "run_harnesstax.py"]  # and Codex's


def sessions(folder):
    """A Claude Code session with a subagent, a Codex rollout with a subagent rollout, and a Pi session."""
    cc = folder / "claude" / "projects" / "-w"
    write(cc / "s1.jsonl", [
        {**cc_user("u-01", None, "fix <the> bug"), "cwd": "/w/<b>project</b>"},
        cc_assistant("x-02", "u-01", "r1", {"type": "text", "text": "done"}, cc_usage(fresh=1000, out=100)),
    ])
    write(cc / "s1" / "subagents" / "agent-a.jsonl", [
        cc_user("v-01", None, "look"),
        cc_assistant("y-02", "v-01", "q1", {"type": "text", "text": "seen"}, cc_usage(fresh=300)),
    ])
    day = folder / "codex" / "sessions" / "2026" / "01" / "02"
    usage = {"input_tokens": 2000, "cached_input_tokens": 0, "output_tokens": 50, "reasoning_output_tokens": 0}
    write(day / "rollout-2026-01-02T00-00-00-main.jsonl", [
        codex_row("session_meta", {"id": "main", "cwd": "/w"}, "2026-01-02T00:00:00Z"),
        codex_row("turn_context", {"model": "gpt-5.6-sol"}),
        codex_row("response_item", codex_text("user", "hi")),
        codex_row("response_item", codex_text("assistant", "hello")),
        codex_row("event_msg", {"type": "token_count", "info": {"total_token_usage": usage, "last_token_usage": usage}},
                  "2026-01-02T00:00:01Z"),
    ])
    write(day / "rollout-2026-01-02T00-00-05-sub.jsonl", [
        codex_row("session_meta", {"id": "sub", "cwd": "/w", "parent_thread_id": "main"}),
    ])
    write(folder / "pi" / "--w--" / "2026_p1.jsonl", [
        {"type": "session", "version": 3, "id": "p1", "timestamp": "2026-01-03T00:00:00Z", "cwd": "/w"},
        pi_message("e1", None, {"role": "user", "content": [{"type": "text", "text": "hello"}]}),
        pi_message("e2", "e1", {"role": "assistant", "model": "claude-opus-4-8", "usage": pi_usage(800),
                                "content": [{"type": "text", "text": "hi"}]}, "2026-01-03T00:00:01Z"),
    ])
    write(folder / "pi" / "--w--" / "2026_empty.jsonl", [{"type": "session", "id": "e", "cwd": "/w"}])


def test_every_main_session_is_found_once(tmp_path):
    sessions(tmp_path)
    found = logs.everywhere([tmp_path])
    assert sorted((h, f.name) for h, f in found) == [
        ("claude-code", "s1.jsonl"), ("codex", "rollout-2026-01-02T00-00-00-main.jsonl"),
        ("pi", "2026_empty.jsonl"), ("pi", "2026_p1.jsonl")]


def test_sums_cover_each_harness_and_add_up(tmp_path, monkeypatch):
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    sessions(tmp_path)
    sums, notes, path = cli.everything([tmp_path], tmp_path / "d.html")
    assert list(sums["harnesses"]) == ["Claude Code", "Codex", "Pi"]
    a = sums["all"]
    assert a["sessions"] == 3  # the session without model calls is left out; subagents belong to their session
    assert abs(a["total"] - sum(s["total"] for s in sums["harnesses"].values())) < 1e-12
    assert abs(sum(a["groups"].values()) - a["total"]) < 1e-12
    assert sums["harnesses"]["Claude Code"]["subagents"]["started"] == 1
    assert a["first"].startswith("2026-01-01") and a["last"].startswith("2026-01-03")
    where = serve.describe(path, "http://127.0.0.1:4829/secret/")
    text = overview.render(sums, notes, where)
    body, end = text.split(f"\nDashboard\n  {overview.MORE}\n")
    assert "\nWhere the cost goes " in body and "In short" not in body
    assert all(len(line) <= 64 for line in body.splitlines())
    assert end.splitlines()[:len(where)] == [f"  {line}" for line in where]  # whole, never wrapped
    assert "  Link: http://127.0.0.1:4829/secret/" in end.splitlines()
    for theme in ("dark", "light", "unknown"):  # colors change no text, and add the bar of the whole cost
        lines = re.sub(r"\x1b\[[0-9;]*m", "", overview.render(sums, notes, where, theme)).split("\n")
        split = lines.index(next(line for line in lines if line.startswith("Where the cost goes"))) - 1
        assert set(lines.pop(split)) <= {"█", "▒"} and "\n".join(lines) == text


def test_reports_are_read_again_only_when_their_log_changes(tmp_path, monkeypatch):
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    sessions(tmp_path)
    found = logs.everywhere([tmp_path])
    first, _ = overview.collect(found)
    calls = []
    monkeypatch.setattr(overview, "ProcessPoolExecutor", lambda **_: calls.append(1))  # would fail if used
    again, _ = overview.collect(found)
    assert calls == [] and json.dumps(again, sort_keys=True) == json.dumps(first, sort_keys=True)


@pytest.mark.skipif(sys.platform == "win32", reason="no fork server")
@pytest.mark.parametrize("method", ["spawn", "forkserver"])  # macOS's way to start a process; Linux's from 3.14
@pytest.mark.parametrize("launcher", LAUNCHERS, ids=["plug-ins", "codex"])
def test_the_launcher_runs_all_where_the_processes_that_read_logs_start_as_new_pythons(tmp_path, method, launcher):
    """Each process that reads logs runs the plug-ins' launcher again, for its path: not the command too, which
    failed in each of them and left one process to read every log."""
    sessions(tmp_path / "logs")
    (tmp_path / "site").mkdir()
    (tmp_path / "site" / "sitecustomize.py").write_text(
        f"import multiprocessing\nmultiprocessing.set_start_method({method!r}, force=True)\n")
    env = {"PATH": os.environ.get("PATH", ""), "HOME": str(tmp_path), "HARNESSTAX_HOME": str(tmp_path / "home"),
           "PYTHONPATH": str(tmp_path / "site"), "PYTHONUTF8": "1"}
    out = subprocess.run([sys.executable, str(launcher), "all", str(tmp_path / "logs"), "--no-link"], env=env,
                         capture_output=True, encoding="utf-8", timeout=120)
    assert (out.returncode, out.stderr) == (0, "")
    assert out.stdout.startswith("HarnessTax · 3 sessions · ")


def test_ht_all_is_a_command():
    for prompt in ("/ht all", "ht all", "/harnesstax:ht all", " /harnesstax  all "):
        assert cli.COMMAND.match(prompt).group(3), prompt
    assert not cli.COMMAND.match("$ht all")  # Codex's skill answers it
    assert not cli.COMMAND.match("/ht").group(3)
    assert not cli.COMMAND.match("/ht everything")


def test_cost_counts_on_the_day_of_each_call(tmp_path, monkeypatch):
    monkeypatch.setenv("TZ", "UTC")
    time.tzset()
    write(tmp_path / "projects" / "-w" / "long.jsonl", [
        {**cc_user("u-01", None, "start"), "timestamp": "2026-01-01T10:00:00Z"},
        {**cc_assistant("x-02", "u-01", "r1", {"type": "text", "text": "a"}, cc_usage(fresh=1000)),
         "timestamp": "2026-01-01T10:00:01Z"},
        {**cc_user("u-03", "x-02", "next day"), "timestamp": "2026-01-03T10:00:00Z"},
        {**cc_assistant("x-04", "u-03", "r2", {"type": "text", "text": "b"}, cc_usage(read=1000, fresh=10)),
         "timestamp": "2026-01-03T10:00:01Z"},
    ])
    r = logs.report(tmp_path / "projects" / "-w" / "long.jsonl")
    assert list(r["days"]) == ["2026-01-01", "2026-01-03"]
    assert abs(sum(sum(g.values()) for g in r["days"].values()) - r["total"]) < 1e-12


def test_new_prices_make_the_reports_again(tmp_path, monkeypatch):
    home = tmp_path / "home"
    monkeypatch.setenv("HARNESSTAX_HOME", str(home))
    write(tmp_path / "logs" / "projects" / "-w" / "s.jsonl", [
        cc_user("u-01", None, "hi"),
        cc_assistant("x-02", "u-01", "r1", {"type": "text", "text": "ok"}, cc_usage(fresh=1000), model="my-model"),
    ])
    prices.table.cache_clear()
    found = logs.everywhere([tmp_path / "logs"])
    assert overview.collect(found)[0][0]["unit"] == "tokens"
    home.mkdir(exist_ok=True)
    (home / "prices.json").write_text(json.dumps({"models": {"my-model": {
        "input": 1, "cache_read": 0.1, "cache_write": 1.25, "cache_write_long": 2, "output": 5}}}))
    prices.table.cache_clear()
    try:
        assert overview.collect(found)[0][0]["unit"] == "$"
    finally:
        prices.table.cache_clear()


def test_a_session_found_twice_counts_once_and_broken_links_are_reported(tmp_path, monkeypatch):
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    sessions(tmp_path / "a")
    copy = tmp_path / "b" / "claude" / "projects" / "-w"
    copy.mkdir(parents=True)
    (copy / "s1.jsonl").write_text((tmp_path / "a" / "claude" / "projects" / "-w" / "s1.jsonl").read_text())
    (copy / "gone.jsonl").symlink_to(tmp_path / "nowhere.jsonl")
    found = logs.everywhere([tmp_path / "a", tmp_path / "a" / "claude", tmp_path / "b"])
    reports, failed = overview.collect(found)
    assert [f.name for f in failed] == ["gone.jsonl"]
    assert sorted(r["harness"] for r in reports) == ["Claude Code", "Codex", "Pi"]


def test_the_page_survives_odd_logs(tmp_path, monkeypatch):
    """No timestamps, a folder named like the page's placeholders, tool outputs whose call is not in the log."""
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    rows = [
        {**cc_user("u-01", None, "hi"), "cwd": "/w/{footer}{made}"},
        cc_assistant("x-02", "u-01", "r1", {"type": "text", "text": "ok"}, cc_usage(fresh=1000)),
        cc_user("u-03", "x-02", [{"type": "tool_result", "tool_use_id": "missing", "content": "out" * 100}]),
        cc_assistant("x-04", "u-03", "r2", {"type": "text", "text": "ok"}, cc_usage(read=1000, fresh=100)),
    ]
    for r in rows:
        r.pop("timestamp")
    write(tmp_path / "logs" / "projects" / "-w" / "s.jsonl", rows)
    reports, _ = overview.collect(logs.everywhere([tmp_path / "logs"]))
    sums = overview.summarize(reports)
    html = page(sums, reports, [])
    assert "/w/{footer}{made}" in html
    assert not any(t["declared"] for t in sums["all"]["tools"])  # "unknown" holds outputs; nobody declared it


def test_ht_answers_before_the_session_has_a_log(monkeypatch, capsys, tmp_path):
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(
        {"hook_event_name": "UserPromptSubmit", "prompt": "ht", "transcript_path": str(tmp_path / "none.jsonl")})))
    assert cli.main(["hook"]) == 0
    assert "no model calls yet" in json.loads(capsys.readouterr().out)["reason"]


def test_ht_before_the_first_call_says_so(monkeypatch, capsys, tmp_path):
    # Codex writes its rollout when the session starts, before any model call.
    log = tmp_path / "rollout-2026-01-01T00-00-00-aaa.jsonl"
    log.write_text(json.dumps({"timestamp": "2026-01-01T00:00:00Z", "type": "session_meta",
                               "payload": {"id": "aaa", "cwd": "/w"}}) + "\n")
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(
        {"hook_event_name": "UserPromptSubmit", "prompt": "ht", "transcript_path": str(log)})))
    assert cli.main(["hook"]) == 0
    assert json.loads(capsys.readouterr().out)["reason"] == "HarnessTax: this session has no model calls yet."
    assert cli.main(["report", str(log), "--tty"]) == 0  # the report after exit: nothing to print
    assert capsys.readouterr().out == ""


@pytest.mark.parametrize("error", [OSError, NotImplementedError])  # NotImplementedError: a Python without sem_open
def test_logs_are_read_here_when_worker_processes_cannot_run(tmp_path, monkeypatch, error):
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    sessions(tmp_path)
    found = logs.everywhere([tmp_path])

    def no_processes(*args, **kwargs):
        raise error("no processes here")

    monkeypatch.setattr(overview, "ProcessPoolExecutor", no_processes)
    reports, failed = overview.collect(found)
    assert len(reports) == 3 and not failed


def test_a_codex_report_is_made_again_when_only_its_subagent_changes(tmp_path, monkeypatch):
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    sessions(tmp_path)
    found = logs.everywhere([tmp_path])
    overview.collect(found)
    sub = tmp_path / "codex" / "sessions" / "2026" / "01" / "02" / "rollout-2026-01-02T00-00-05-sub.jsonl"
    with open(sub, "a") as f:  # the subagent goes on; its parent's rollout does not change
        f.write(json.dumps(codex_row("response_item", codex_text("user", "more"))) + "\n")
    read = []
    monkeypatch.setattr(overview, "_report", lambda job: read.append(job[1].name) or logs.report(job[1], job[0]))
    monkeypatch.setattr(overview, "ProcessPoolExecutor", lambda **_: (_ for _ in ()).throw(OSError()))  # read here
    overview.collect(found)
    assert read == ["rollout-2026-01-02T00-00-00-main.jsonl"]


def test_each_harness_row_adds_up_and_the_models_with_no_price_are_named(tmp_path, monkeypatch):
    """The table's shares of a harness's cost add up to 100%, the rest (the user prompts and the other parts) in a
    column of its own; a session left out for want of prices names its model."""
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    sessions(tmp_path)
    write(tmp_path / "claude" / "projects" / "-w" / "s2.jsonl", [
        cc_user("u-01", None, "hi"),
        cc_assistant("x-02", "u-01", "r1", {"type": "text", "text": "ok"}, cc_usage(fresh=1000), model="my-model")])
    sums, notes, _ = cli.everything([tmp_path], tmp_path / "d.html")
    text = overview.render(sums, notes)
    lines = text.splitlines()
    assert lines[3].split() == ["sessions", "cost", "prefix", "context", "output", "rest"]
    for h in sums["harnesses"]:
        row = next(line for line in lines if line.startswith(f"  {h} "))
        shares = row.split()[-4:]
        assert sum(int(s.rstrip("%")) for s in shares if s != "<1%") == 100, row
    assert "No price for my-model: 1 session left out." in " ".join(text.split())
    assert "\nSubagents: 2 in 2 of 3 sessions, <$0.01 (7%)\n" in text


def test_shares_in_whole_percents_add_up():
    assert overview._whole_percents([0.333, 0.333, 0.334, 0.0], 1.0) == ["33%", "33%", "34%", "0%"]
    assert overview._whole_percents([0.096, 0.596, 0.228, 0.08], 1.0) == ["10%", "59%", "23%", "8%"]
    assert overview._whole_percents([0.996, 0.004], 1.0) == ["100%", "<1%"]


def test_a_price_file_without_models_is_left_out_with_a_warning(tmp_path, monkeypatch, capsys):
    """A partial entry was warned about, a file that lists its models at the top, where "models" should hold them,
    was not."""
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path))
    (tmp_path / "prices.json").write_text(json.dumps({"my-model": {"input": 1, "cache_read": 0.1, "cache_write": 1,
                                                                   "cache_write_long": 2, "output": 5}}))
    prices.table.cache_clear()
    try:
        assert prices.price("my-model") is None
        assert 'is left out: it needs "models"' in capsys.readouterr().err
    finally:
        prices.table.cache_clear()


# Where the cost goes: the session report's table, with a bar for each group of parts; and the colors of the overview.

def summary(parts, reasoning=0.0, never=0.0, subagents=None):
    """A summary as `summarize` makes it, of one harness whose sessions cost `parts` (dollars by part)."""
    total = sum(parts.values())
    groups = {}
    for p, cost in parts.items():
        groups[group(p)] = groups.get(group(p), 0.0) + cost
    sub = {"started": 0, "unpriced": 0, "unpriced_models": [], "cost": 0.0, "sessions": 0, **(subagents or {})}
    a = {"sessions": 3, "calls": 40, "total": total, "first": "2026-11-02", "last": "2026-12-01", "parts": parts,
         "groups": groups, "reasoning": reasoning, "never_called_cost": never, "subagents": sub}
    return {"all": a, "harnesses": {"Claude Code": a}, "unpriced": 0, "unpriced_models": []}


SUMMARY = summary({"tool_defs": 6.0, "system": 2.0, "instructions": 1.0, "user": 1.0, "tool_output": 40.0,
                   "response": 15.0, "reasoning": 8.0, "compaction": 0.4, "unlogged": 2.6, "output": 24.0},
                  reasoning=12.0, never=1.2,
                  subagents={"started": 5, "unpriced": 2, "unpriced_models": ["my-model"], "cost": 30.0, "sessions": 2})
LINK = ["Link: http://127.0.0.1:4829/secret/", "It stops an hour after the last visit; harnesstax all brings it back.",
        "File: /home/me/.harnesstax/dashboard.html", "To open the link on your own computer, run this there:",
        "  ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:4829:127.0.0.1:4829 me@10.0.0.1",
        "(If that address doesn't reach this machine from yours,", "use the name you usually ssh to.)"]


def test_where_the_cost_goes_is_the_reports_table_with_a_bar_for_each_group():
    """Each group with a bar of its share (20 columns for the whole cost, in eighths of a column; whole columns of
    hatch for "other"), the parts under it, and the tools never called under the tool definitions; then what
    subagents spent, out of the same total."""
    text = overview.render(SUMMARY, [])
    assert "In short" not in text and all(len(line) <= 64 for line in text.splitlines())
    table = text.split("\n\n")[2]
    assert table.splitlines() == [
        "Where the cost goes                                 cost  % cost",
        "  Prefix                 █▊                        $9.00      9%",
        "    Tool definitions                               $6.00      6%",
        "      never called                                 $1.20      1%",
        "    System prompt                                  $2.00      2%",
        "    Instructions                                   $1.00      1%",
        "  User prompts           ▎                         $1.00      1%",
        "  Accumulated context    ████████████▋            $63.00     63%",
        "    Tool outputs                                  $40.00     40%",
        "    Earlier responses                             $15.00     15%",
        "    Earlier reasoning                              $8.00      8%",
        "  Other                  ▒                         $3.00      3%",
        "    Compaction requests                            $0.40     <1%",
        "    Input not in the log                           $2.60      3%",
        "  Output (50% reasoning) ████▊                    $24.00     24%"]
    assert text.split("\n\n")[3].splitlines() == ["Subagents: 3 in 2 of 3 sessions, $30.00 (30%) ·",
                                                   "  2 more (my-model): no price"]  # a line broken between items


def test_the_table_of_parts_adds_up(tmp_path, monkeypatch):
    """The parts under a group add up to it, the groups to the total; the tools never called are some of the tool
    definitions. On hand-made sums, and on those of real logs."""
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    sessions(tmp_path)
    sums, _, _ = cli.everything([tmp_path], tmp_path / "d.html")
    for s in (SUMMARY["all"], sums["all"], *sums["harnesses"].values()):
        rows = overview.parts(s)
        groups = [r for r in rows if r["depth"] == 0]
        assert abs(sum(r["cost"] for r in groups) - s["total"]) < 1e-9
        for g in groups:
            under = [r["cost"] for r in rows if r["depth"] == 1 and r["group"] == g["group"]]
            assert not under or abs(sum(under) - g["cost"]) < 1e-9, g
        never = [r["cost"] for r in rows if r["depth"] == 2]
        assert never == ([s["never_called_cost"]] if s["never_called_cost"] else [])
        text = overview.render({**sums, "all": s}, [])
        for r in rows:  # each row's amount, as the table writes it
            assert re.search(rf"\n {{{2 + 2 * r['depth'] - 1}}} {re.escape(r['label'])} .* "
                             rf"{re.escape(dollars(r['cost']))} ", text), r


@pytest.mark.parametrize("theme", ["dark", "light", "unknown"])
def test_each_part_wears_its_color_on_its_bars_only(monkeypatch, theme):
    """One meaning per color: a group's bars in the group's color (the dashboard's), its segment of the bar of the
    whole cost and its row's, and that color nowhere else; red only for the tools never called; gray for what matters
    less (a part under 1%, column heads, notes); titles and the total bold, in the text's own color."""
    monkeypatch.delenv("COLORTERM", raising=False)
    palette = PALETTES[theme]
    colored = overview.render(SUMMARY, ["A note."], LINK, theme)
    lines = colored.splitlines()
    whole = lines[lines.index(next(line for line in lines if "Where the cost goes" in line)) - 1]
    assert whole == "".join(f"{foreground(palette[part])}{text}{END}" for part, text in [
        ("prefix", "█" * 6), ("user", "█"), ("context", "█" * 40), ("other", "▒" * 2), ("output", "█" * 15)])
    for part, bar_text in [("prefix", "█▊"), ("user", "▎"), ("context", "████████████▋"), ("other", "▒"),
                           ("output", "████▊")]:
        code = foreground(palette[part])
        assert colored.count(code) == 2 and f"{code}{bar_text}{END}" in colored, part
    waste = foreground(palette["waste"])
    assert [line for line in lines if waste in line] == [
        f"      {waste}never called                                 $1.20      1%{END}"]
    muted = foreground(palette["muted"])
    assert f"    {muted}Compaction requests" in colored and f"{muted}A note.{END}" in colored
    assert f"{BOLD}Where the cost goes{END}{muted}" in colored and f"{BOLD}$100.00 at API prices" in colored
    assert f"{BOLD}Subagents:{END}" in colored and f"{BOLD}Dashboard{END}" in colored


def with_subagents(*squads, unpriced=0, cwd="/w/app", day="2026-12-01"):
    """The summary with a session for each of `squads`, each {type: how many}; every subagent cost a cent."""
    by_type = {}
    for squad in squads:
        for kind, n in squad.items():
            row = by_type.setdefault(kind, {"started": 0, "calls": 0, "unpriced": 0, "cost": 0.0})
            row["started"], row["calls"], row["cost"] = row["started"] + n, row["calls"] + n, row["cost"] + n / 100
    sizes = [sum(squad.values()) for squad in squads]
    sub = {"started": sum(sizes) + unpriced, "unpriced": unpriced, "unpriced_models": ["my-model"] if unpriced else [],
           "cost": sum(sizes) / 100, "sessions": len(sizes), "by_type": by_type,
           "squads": [{"started": n, "cost": n / 100, "cwd": cwd, "day": day} for n in sizes]}
    return {**SUMMARY, "all": {**SUMMARY["all"], "subagents": sub}}


def drawn(s, columns=64):
    """The subagents' section as a terminal `columns` wide shows it, without its colors."""
    text = re.sub(r"\x1b\[[0-9;]*m", "", overview.render(s, [], theme="dark", squads=columns))
    return text.split("\n\n")[3].splitlines()


def test_a_terminal_draws_an_invader_for_each_subagent_in_a_row_per_session():
    assert drawn(with_subagents({"Explore": 1}, {"Explore": 2, "Plan": 1}, unpriced=2)) == [
        "4 subagents in 2 of 3 sessions                     $0.04     <1%",
        "   3  ▟█▙ ▟█▙ ▟█▙                                  $0.03     <1%",
        "      ▘ ▝ ▘ ▝ ▘ ▝                                    app · Dec 1",
        "   1  ▟█▙                                          $0.01     <1%",
        "      ▘ ▝                                            app · Dec 1",
        "  1 row = 1 session · ▟█▙ = 1 subagent",
        "  Types: 3 Explore and 1 Plan",
        "  2 more (my-model): no price"]


WORTH = {ship[0]: 10 ** rank for rank, ship in enumerate(overview.SHIPS)}
I, X, C, M = WORTH  # the ships worth 1, 10, 100 and 1,000


def worth(text):
    """What the ships in a row add up to, and what the smallest of them is worth."""
    total, ships = 0, []
    for word in text.split():
        if word in WORTH:
            ships.append(WORTH[word])
            total += ships[-1]
        elif word.startswith("×"):
            total += ships[-1] * (int(word[1:].replace(",", "")) - 1)
    return total, min(ships)


@pytest.mark.parametrize("count, room, ships", [
    (9, 37, " ".join([I] * 9)), (10, 37, X), (48, 71, " ".join([X] * 4 + [I] * 8)), (48, 37, f"{X} ×4 {I} ×8"),
    (123, 37, f"{C} {X} {X} {I} {I} {I}"), (620, 37, f"{C} ×6 {X} {X}"), (4888, 39, f"{M} ×4 {C} ×8 {X} ×8 {I} ×8"),
    (4888, 37, f"{M} ×4 {C} ×8 {X} ×9"), (2_403_400, 37, f"{M} ×2,403 {C} ×4"), (4, 2, f"{I} ×4")])
def test_ships_add_up_to_a_squad_as_coins_do(count, room, ships):
    """An invader is 1 subagent, larger ships 10, 100 and 1,000. Each ship is drawn where the row has the room; else
    many of a rank are one ship and how many, still exactly the count; a count is rounded only when that is too wide."""
    upper, lower, ranks = overview._fleet(count, room)
    assert upper == ships and len(lower) <= len(upper) and (len(upper) <= room or room == 2)
    assert {10 ** rank for rank in ranks} == {WORTH[word] for word in upper.split() if word in WORTH}
    assert abs(worth(upper)[0] - count) * 2 <= worth(upper)[1] and (worth(upper)[0] == count or room == 37)
    assert all(len(upper) == len(lower) and " " not in upper for upper, lower in overview.SHIPS)


@pytest.mark.parametrize("columns", [64, 80, 100, 250])
@pytest.mark.parametrize("sizes", [[9], [10, 1], [28], [50], [138, 4], [1] * 5, [1] * 6, [25] * 400,
                                   [620, 340, 210, 130, 5], [99_999] * 20, [2_403_400, 7]])
def test_the_squads_fit_the_terminal_and_add_up_however_many_there_are(sizes, columns):
    """A wider terminal draws more of the ships one by one; past five sessions the others share a row. The counts of
    the rows are exact and add up to the title's, and no row is wrapped."""
    lines = drawn(with_subagents(*({"general-purpose-and-more": n} for n in sizes)), columns)
    assert all(len(line) <= min(columns, 100) for line in lines) and len(lines) <= 14
    rows = [line for line in lines if "$" in line]
    count = [int(line.split()[0].replace(",", "")) for line in rows]
    assert count[0] == sum(sizes) == sum(count[1:])
    assert {len(line) for line in rows} == {len(rows[0])}  # the costs in line, however wide the rows grew
    for n, line in zip(sizes[:4], rows[1:]):
        total, least = worth(line)
        assert abs(total - n) * 2 <= least, line
    seen = {word for line in rows for word in line.split() if word in WORTH}
    said = next(line for line in lines if line.startswith("  1 row = 1 session"))
    assert all(f"{ship} = {WORTH[ship]:,}" in " ".join(lines) for ship in seen) and len(said) <= 64


def test_a_wide_terminal_draws_a_large_squad_ship_by_ship():
    s = with_subagents({"Explore": 28})
    assert drawn(s)[1].split()[1:-2] == [X, X, I, "×8"]  # 64 columns
    wide = drawn(s, 120)
    assert wide[1].split()[1:-2] == [X, X] + [I] * 8 and len(wide[1]) == len(wide[0]) == 70  # no wider than needed
    assert f"{I} = 1 · {X} = 10 subagents" in wide[-2]


@pytest.mark.parametrize("cwd, day, label", [
    ("/w/harnesstax/", "2026-12-03", "harnesstax · Dec 3"), ("C:\\w\\app", "2025-01-09", "app · Jan 9, 2025"),
    ("", "2026-12-03", "Dec 3"), ("/w/app", "", "app"), ("", "", ""),
    ("/w/a-folder-with-a-very-long-name", "2026-12-27", "a-folder-wi… · Dec 27")])
def test_a_squads_row_names_the_sessions_folder_and_day(cwd, day, label):
    """Under its cost, up to the table's edge; the name is cut before it could touch nine invaders."""
    feet = drawn(with_subagents({"Explore": 9}, cwd=cwd, day=day))[2]
    assert feet.split("▘ ▝")[-1].strip() == label and feet.count("▘ ▝") == 9
    assert len(feet) == 64 and feet[41:43] == "  "


def test_the_squads_of_real_logs_carry_their_folder_and_day(tmp_path, monkeypatch):
    monkeypatch.setenv("HARNESSTAX_HOME", str(tmp_path / "home"))
    sessions(tmp_path)
    sums, _, _ = cli.everything([tmp_path], tmp_path / "d.html")
    sub = sums["all"]["subagents"]
    assert len(sub["squads"]) == sub["sessions"] == 2
    assert sum(squad["started"] for squad in sub["squads"]) == sub["started"] - sub["unpriced"]
    assert all(squad["cwd"].startswith("/w") and squad["day"] for squad in sub["squads"])


def test_the_top_line_counts_the_subagents_of_mca_alone():
    def top(s, *harnesses):
        return overview.render({**s, "harnesses": {h: s["all"] for h in harnesses}}, []).splitlines()[0]

    s = with_subagents({"explore": 3}, {"explore": 1}, unpriced=2)
    assert top(s, "MCA").startswith("HarnessTax · 3 sessions + 4 subagents · ")
    assert top(with_subagents({"explore": 1}), "MCA").startswith("HarnessTax · 3 sessions + 1 subagent · ")
    assert top(summary({"output": 1.0}), "MCA").startswith("HarnessTax · 3 sessions · ")
    for others in (["Claude Code"], ["Claude Code", "MCA"]):
        assert top(s, *others).startswith("HarnessTax · 3 sessions · ")


def test_the_squads_are_drawn_in_color_only_and_when_a_subagent_has_a_price():
    line, s = "Subagents: 3 in 1 of 3 sessions, $0.03 (<1%)", with_subagents({"Explore": 3})
    assert line in overview.render(s, [], squads=64)  # a pipe, NO_COLOR
    assert "▟█▙" not in overview.render(s, [], theme="dark")  # Pi's panel, a hook's message
    assert drawn(SUMMARY)[0].startswith("Subagents: 3 in 2")  # the squads are not known
    assert "ubagents" not in overview.render(summary({"output": 1.0}), [], theme="dark", squads=64)


def test_the_link_stands_out_and_what_only_explains_is_gray(monkeypatch):
    """The dashboard's lines, never wrapped: the link bold, the command to run in the text's color, the rest gray.
    With no link, the file stands out instead."""
    monkeypatch.delenv("COLORTERM", raising=False)
    muted = foreground(PALETTES["dark"]["muted"])
    end = overview.render(SUMMARY, [], LINK, "dark").split(f"{BOLD}Dashboard{END}\n")[1].splitlines()
    assert end.pop(0) == f"  {overview.MORE}"  # what the dashboard holds, so that the link is worth a click
    assert end == [f"  {muted}Link: {END}{BOLD}http://127.0.0.1:4829/secret/{END}",
                   f"  {muted}It stops an hour after the last visit; harnesstax all brings it back.{END}",
                   f"  {muted}File: {END}/home/me/.harnesstax/dashboard.html",
                   f"  {muted}To open the link on your own computer, run this there:{END}",
                   "    ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:4829:127.0.0.1:4829 me@10.0.0.1",
                   f"  {muted}(If that address doesn't reach this machine from yours,{END}",
                   f"  {muted}use the name you usually ssh to.){END}"]
    alone = overview.render(SUMMARY, [], ["File: /home/me/.harnesstax/dashboard.html"], "dark")
    assert alone.endswith(f"  {muted}File: {END}{BOLD}/home/me/.harnesstax/dashboard.html{END}")
    cloud = overview.render(SUMMARY, [], ["This session runs in the cloud, where no browser can reach the dashboard.",
                                          "File: /f.html"], "dark").splitlines()
    assert cloud[-2] == "  This session runs in the cloud, where no browser can reach the dashboard."


def test_without_color_the_bars_are_characters_that_read_alone():
    """Plain text (NO_COLOR, a pipe, Codex outside its terminal app): solid bars, and a hatch for "other", on rows
    that name their part."""
    table = overview.render(SUMMARY, []).split("\n\n")[2].splitlines()
    bars = {line[2:25].strip(): line[25:45].strip() for line in table if line[2] != " " and "$" in line}
    assert list(bars) == ["Prefix", "User prompts", "Accumulated context", "Other", "Output (50% reasoning)"]
    assert bars.pop("Other") == "▒" and all(set(b) <= set("█▏▎▍▌▋▊▉") for b in bars.values())


def test_pis_panel_keeps_the_table_in_line_and_the_subagents_whole(tmp_path, node):
    """Pi's panel can be narrower than the overview's 64 columns: the table of parts gives up the spaces it can spare
    and its columns stay in line, bars included; the line of subagents is broken again between its items, not joined
    to what follows. As wide as the overview, the panel shows it as it is."""
    extension = tmp_path / "integrations" / "pi" / "harnesstax.ts"
    extension.parent.mkdir(parents=True)
    shutil.copy(EXTENSION, extension)
    text = overview.render(SUMMARY, ["A note."], LINK)
    (tmp_path / "integrations" / "run_harnesstax.py").write_text(f"print({text!r})\n")
    code, out = node([{"command": "ht", "args": "all", "width": 56}, {"command": "ht", "args": "all", "width": 64}],
                     {"PATH": os.environ["PATH"]}, extension=extension)
    narrow, wide = out[0]["shown"], out[1]["shown"]
    body = text.split("\nDashboard\n")[0].splitlines()
    assert code == 0 and wide[:len(body)] == body  # (a line of the dashboard's wider than the panel is cut)
    start = narrow.index(next(row for row in narrow if row.startswith("Where the cost goes")))
    table = narrow[start:narrow.index("", start)]
    assert len(table) == 15 and {len(row) for row in table} == {56}
    assert table[1] == "  Prefix                 █▊                $9.00      9%"
    assert table[7] == "  Accumulated context    ████████████▋    $63.00     63%"
    assert narrow[narrow.index("", start) + 1:][:2] == ["Subagents: 3 in 2 of 3 sessions, $30.00 (30%) ·",
                                                        "  2 more (my-model): no price"]


def test_in_color_pis_panel_wraps_the_overview_as_without_and_keeps_the_dashboards_lines_whole(tmp_path, node):
    """In color, as Pi's extension asks for it, a narrow panel shows the same rows as without colors: the bar of the
    whole cost left out, the dashboard's lines found under their bold title and kept whole, cut only at the edge."""
    extension = tmp_path / "integrations" / "pi" / "harnesstax.ts"
    extension.parent.mkdir(parents=True)
    shutil.copy(EXTENSION, extension)
    shown = []
    for theme in ("dark", None):
        text = overview.render(SUMMARY, ["A note."], LINK, theme)
        (tmp_path / "integrations" / "run_harnesstax.py").write_text(f"print({text!r})\n")
        code, out = node([{"command": "ht", "args": "all", "width": 56}], {"PATH": os.environ["PATH"]},
                         extension=extension)
        assert code == 0
        shown.append(out[0]["shown"])
    colored, plain = shown
    assert [re.sub(r"\x1b\[[0-9;]*m", "", row) for row in colored] == plain
    assert f"{BOLD}Dashboard{END}" in colored and any(row.endswith("…") for row in plain)


def test_the_bar_of_the_whole_cost_splits_it_in_whole_cells_that_add_up():
    """As wide as the table, in the table's order: the cells rounding leaves go to the largest remainders, and a
    group whose share reads 1% or more gets a cell, from the group with the most; one under 1% may get none."""
    groups = {"user": 1.0, "context": 60.9, "output": 38.1}
    assert split_bar(groups, 100.0, 62) == [("█", "user"), ("█" * 37, "context"), ("█" * 24, "output")]
    groups = {"prefix": 0.4, "context": 61.0, "other": 38.6}
    assert split_bar(groups, 100.0, 62) == [("█" * 38, "context"), ("▒" * 24, "other")]
    assert split_bar({"prefix": 99.0, "output": 0.0}, 99.0, 62) == [("█" * 62, "prefix")]  # nothing: no cell
    colored = overview.render(SUMMARY, [], theme="dark").splitlines()
    head = next(i for i, line in enumerate(colored) if "Where the cost goes" in line)
    whole = re.sub(r"\x1b\[[0-9;]*m", "", colored[head - 1])
    assert len(whole) == len(overview.render(SUMMARY, []).split("\n\n")[2].splitlines()[0]) == 64
    assert colored[head - 2] == ""  # a line of its own, right above the table's title
    assert "████" not in overview.render(SUMMARY, []).split("\n\n")[2].splitlines()[0]  # without color: no such bar


@pytest.mark.skipif(sys.platform == "win32", reason="no fork server")
@pytest.mark.parametrize("method", ["spawn", "forkserver"])
@pytest.mark.parametrize("launcher", LAUNCHERS, ids=["plug-ins", "codex"])
def test_no_file_of_the_users_project_runs_in_the_processes_that_read_logs(tmp_path, method, launcher):
    """A process started as a new Python puts its working folder first on its module path. Started in the user's
    project, it would import a file there named like a module of Python's own, such as threading.py."""
    sessions(tmp_path / "logs")
    (tmp_path / "site").mkdir()
    (tmp_path / "site" / "sitecustomize.py").write_text(
        f"import multiprocessing\nmultiprocessing.set_start_method({method!r}, force=True)\n")
    project, ran = tmp_path / "project", tmp_path / "ran.txt"
    project.mkdir()
    for name in ("threading", "runpy", "selectors", "pickle", "queue", "signal", "struct", "weakref"):
        (project / f"{name}.py").write_text(f"open({str(ran)!r}, 'a').write({name!r} + '\\n')\n")
    env = {"PATH": os.environ.get("PATH", ""), "HOME": str(tmp_path), "HARNESSTAX_HOME": str(tmp_path / "home"),
           "PYTHONPATH": str(tmp_path / "site"), "PYTHONUTF8": "1"}
    out = subprocess.run([sys.executable, str(launcher), "all", str(tmp_path / "logs"), "--no-link"], env=env,
                         cwd=project, capture_output=True, encoding="utf-8", timeout=120)
    assert out.stdout.startswith("HarnessTax · 3 sessions · ")
    assert not ran.exists(), ran.read_text()
