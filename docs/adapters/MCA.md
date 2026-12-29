# MCA (minimal-coding-agent)

How HarnessTax reads MCA sessions. The code is in
[`src/harnesstax/adapters/mca/`](../../src/harnesstax/adapters/mca/).

## Where sessions live

Under `~/.local/share/mca/` (or `$XDG_DATA_HOME/mca`; set `MCA_DATA_DIR` to read another folder):

| File | Format | What we take from it |
|---|---|---|
| `sessions/<project>/<id>.jsonl` | JSON lines | model calls, tokens, costs, tool calls, compactions |
| `blobs/<sha256>` | plain files, named by hash | system prompt, tool definitions, large tool outputs |

The transcript points to its blobs by hash. A copied folder works too, as long as `blobs/` comes with it.

## How it was made

MCA logs everything the report needs, so the adapter only reads files: no plug-in, and no change to MCA. It replays the
transcript line by line to rebuild what each call sent (`replay.py`).

## `/ht` inside MCA

MCA's `/ht` screen runs `harnesstax report <session.jsonl> --harness mca --json` and draws the result itself. Two
fields of that JSON are there for it: `growth.series`, what each call sent in tokens (prefix, accumulated context and
the rest), for its chart; and `web_ui`, the live page already showing the session, if one is up. Its `o` key starts
that page with `--open --live --port 0` and stops it again; a page it did not start itself it stops with `--stop`.

## Gotchas

- MCA and Pi transcripts both open with a `session` line. MCA's has an `mca` field or an id that starts with `ses_`.
- MCA logs the provider next to the model on every request. The dashboard shows both, since a model id alone does not
  say who served it: `google/...` can come through OpenRouter.
- `promptTokens` already includes cached and cache-write tokens. Subtract them to get fresh input.
- A failed or canceled task leaves the context unless it was kept, but its calls were still billed.
- Compaction has two stages: `mask` swaps old tool outputs for short placeholders, `summary` replaces old messages.
- `<mca-*>` tags inside user messages are MCA's own notices, so they count as instructions.
- A subagent is a session of its own. We count it under its parent, and support the older ways MCA linked them. Swarm
  workers stay separate sessions.
- Skip `.trash/` and `index.jsonl`.

## Prices

My own `~/.harnesstax/prices.json` comes first, then the known rates (`prices.json` in the adapter, and HarnessTax's).
For an unknown model, the split is estimated from the cost MCA logged. OpenCode Go is a subscription, so it is shown at
API prices. Sarvam bills in rupees, so it is converted to dollars.

For direct DeepSeek requests, MCA includes peak-hour pricing in the recorded cost. When that cost is positive,
HarnessTax scales the catalog rates together to match it, preserving the price ratios for fresh input, cached input
and output. Missing or zero costs use the base rates. User overrides still take priority.
