# Google Antigravity

How HarnessTax reads sessions of the Antigravity desktop app. The code is in
[`src/harnesstax/adapters/antigravity/`](../../src/harnesstax/adapters/antigravity/).

## Where sessions live

Under `~/.gemini/antigravity/` (set `ANTIGRAVITY_DATA_DIR` to read another folder):

| File | Format | What we take from it |
|---|---|---|
| `brain/<id>/.system_generated/logs/transcript_full.jsonl` | JSON lines | model calls, tokens, tool calls and outputs |
| `conversations/<id>.db` | SQLite, protobuf blobs | system prompt, tool definitions, reasoning tokens, which call each tool output answers |
| `conversation_summaries.db` | SQLite | workspace folder, and which session started a subagent |

The transcript is the main source. Without the databases, the cost is still right, with less detail.

## How it was made

The protobuf has no public schema, so the field numbers were worked out by comparing the database with the transcript.
They are listed at the top of `snapshot.py`. If an app update moves them, start there.

## Gotchas

- Every transcript has the same file name: the session's id is its folder. Skip `transcript.jsonl` and `chunks/`, which
  are copies.
- `input_tokens` leaves out cached tokens. `output_tokens` includes reasoning.
- Only the latest call keeps its full prompt, so we assume the earlier calls sent the same one.
- Tool calls made together can finish in another order. The database names the call behind each output; without it, we
  assume their order.
- A background command's result arrives later as a system message. Its task number is the step of the call that ran it.
- A subagent is a session of its own. We count it under its parent.
- A compaction counts for the agent that compacted. A browser subagent's ("Browser Session Checkpoint") logs no tokens
  and has no call in the database, so it adds no cost.
- While the app is open, new rows sit in the `-wal` file, so we read a copy of both.
- Cache writes are not logged, so they are priced as fresh input.

To check it, compare session costs with [ccusage](https://github.com/ccusage/ccusage) (`ccusage antigravity session`),
which lists subagents separately.

Not covered yet: the Antigravity CLI, `swarm` and `run_workflow`.
