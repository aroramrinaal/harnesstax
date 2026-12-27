# Codex

How HarnessTax reads Codex sessions. The code is in
[`src/harnesstax/adapters/codex.py`](../../src/harnesstax/adapters/codex.py).

## Where sessions live

Under `~/.codex/` (or `CODEX_HOME`, and any other `~/.codex*` folder):

| File | Format | What we take from it |
|---|---|---|
| `sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl` | JSON lines | model calls, tokens, tool calls and outputs, prompts |
| `archived_sessions/rollout-*` | the same | the same, for archived sessions |

Codex compresses older files to `.jsonl.zst`. Reading them needs Python 3.14, the `zstandard` package or the `zstd` command.

## How it was made

A rollout lists everything in the order it entered the conversation. The adapter reads it top to bottom, and each
`token_count` event closes a call with its usage.

## Gotchas

- `input_tokens` already includes cached tokens, and `output_tokens` includes reasoning.
- Codex sometimes repeats a `token_count`. Skip it when the running total has not changed.
- The system prompt is always there (`base_instructions`). Tool definitions are in newer releases only (`additional_tools`);
  for older ones, their size is estimated.
- A subagent has a rollout of its own, which names its parent thread. A forked one starts with a copy of its parent's
  history, which is context and not new calls.
- `auto-review` subagents are Codex checking an action, not something the model started.
- Compaction can happen on OpenAI's side. Older releases do not log what that cost.
- Some messages between agents are encrypted, so only their length is known.
- Editing an earlier prompt continues the session in a second file, `rollout-<time>-<id>_<part>.jsonl`. Its
  `history_base` says how much of the first file it keeps. Both are read as one session.

To check it, compare costs with [ccusage](https://github.com/ccusage/ccusage) (`ccusage codex session`), which lists
subagents and second files separately.
