# Claude Code

How HarnessTax reads Claude Code sessions. The code is in
[`src/harnesstax/adapters/claude_code.py`](../../src/harnesstax/adapters/claude_code.py).

## Where sessions live

Under `~/.claude/` (or `CLAUDE_CONFIG_DIR`, and any other `~/.claude*` folder):

| File | Format | What we take from it |
|---|---|---|
| `projects/<project>/<id>.jsonl` | JSON lines | model calls, tokens, tool calls and outputs, prompts |
| `projects/<project>/<id>/subagents/**/agent-*.jsonl` | JSON lines | the same, for each subagent |
| `agent-*.meta.json`, beside each subagent's log | JSON | the subagent's type, description and parent |

## How it was made

Each entry names its parent, so a log is a chain. For every call, the adapter walks up that chain to the last compaction:
that is what the call sent.

## Gotchas

- One response is written as several lines, one per content block. They share a request id and repeat the same usage, so
  count it once.
- `input_tokens` leaves out cached tokens. Cache writes come in two prices: 5 minutes and 1 hour.
- The system prompt and tool definitions are kept in newer releases only. For older ones, their size is estimated.
- A background task's result arrives later as a `<task-notification>`. It counts as output of the call that started it.
- Text such as `<system-reminder>` sits inside user messages, but Claude Code added it, so it counts as instructions.
- Claude Code does not log the usage of its own side requests, such as compaction summaries and titles. The real bill is
  a bit higher.
- A branched session starts with a copy of the session it came from, with the same entry ids. Those calls count in the
  earliest session that holds them. In the branch they are only context.

To check it, compare session costs with [ccusage](https://github.com/ccusage/ccusage) (`ccusage claude session`). A
branch and its original can be divided differently there, but together they match.
