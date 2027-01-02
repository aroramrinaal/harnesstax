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

Removing a Git worktree leaves the transcript and blobs in MCA's data directory, provided that directory is
outside the worktree. Regenerate the dashboard to refresh folder availability. Sessions from unavailable local
folders keep their original paths, history and costs. The indicator only checks whether the folder is accessible.

## Session counts

Compare `mca sessions summary` with **All MCA transcripts** in `harnesstax all --harness mca`.
Filter by main, fork, subagent, worker, experiment or other. The saved category wins. Older files use
launch tags, crew titles and worktree paths, and parent links. **Any fork origin** also finds workers
and experiments with a fork source. Requests through the source sequence number supply context only.

The cost view rolls subagent calls into their parents. **Excluded** lists top-level sessions with
no recorded usage or no applicable price, including the model hint and outcome when available.
Their cost is unknown. Search by session ID to find children and forks of that session.

**Simulated** lists runs from known simulators separately from missing usage. The adapter checks
each request, including compaction requests, against these exact markers. Here N means one or more
decimal digits.

| Simulator | Upstream | Response ID |
| --- | --- | --- |
| Escape | `FakeModel` | `gen-fake-N` |
| MCA preview lab | `MockProvider`, `MockHostA`, `MockHostB` | `gen-mock`, `gen-mock-N`, `chatcmpl-mock-N` |
| MCA test suite | `HostA`, `HostB` | `chatcmpl-abc` |

Either field suffices. Matching is case sensitive. The dashboard shows the matching marker and
supports searching for it. Search **All MCA transcripts** for `simulated` to include mixed runs.
Experiment tags, model names, prompt text, prices and folder names alone never trigger exclusion.
A new simulator with no recognized marker will still count if it supplies priced usage.

HarnessTax ignores simulated requests and their synthetic costs, even in mixed transcripts. Real
requests in the same experiment still count. A simulated reply can appear as context in a later
real call. The launch category and original MCA files stay unchanged.

Launch category, task outcome and cost coverage are independent. `other` means the launcher was
unrecognized. A canceled task can have a partial first response, a completed tool call or several
billable turns. A provider error can recur across prompts. HarnessTax counts recorded token usage
even on interrupted tasks. Without usage, model prices alone cannot reconstruct the bill.
For excluded sessions, the dashboard shows the last outcome and request count, excluding copied history.

## Stopped and continued tasks

One transcript holds one session, and each prompt starts a task. MCA continues a stopped session in the same file,
minutes or days later, so HarnessTax reads how every task ended, not only the last. The code is in
[`endings.py`](../../src/harnesstax/adapters/mca/endings.py).

| `ending` | What MCA logged for the last task |
| --- | --- |
| `done` | `done` |
| `stopped` | `canceled`, with the reason `interrupted` in newer versions |
| `limit` | a limit on turns, tool calls, cost or time |
| `failed` | `error`, such as a provider error |
| `unfinished` | nothing: it is still running, or MCA was killed |

`mca.stops` in the JSON report lists each stopped task: its number, what the stop cut off (`during`, `tools`), how
many replies it cut off before they reported usage (`unmetered`), and the seconds until the next prompt
(`continued_after`). The report's **Stops** section shows the latest five. In the dashboard, a session is marked
“stopped” when its last task was, or “2 stops” when it went on; **with stops** lists them all.

- Stops never change a cost. What a stopped task spent is counted, on the day it was spent.
- A reply cut off mid-stream has no usage in the log, so its cost is unknown and not in the total.
- Any later prompt counts as continuing. The log can't say whether it was the same work.
- The log can't say who stopped a task: Esc, the dashboard's stop button and a closed terminal look the same. When a
  killed session is resumed, MCA closes its last task as interrupted, so that reads as a stop too.
- A fork leaves out the stops it copied. A subagent's stop is listed under its parent.
- `status` keeps MCA's own word for the last task.

## Auto mode and session titles

Some of what MCA spends belongs to no agent's call. HarnessTax reads two such costs, in
[`side_costs.py`](../../src/harnesstax/adapters/mca/side_costs.py), and adds them to the session's total as parts of their
own under “Other”. Nothing splits them by token, so the calls' own split is the same as without them.

| Part | What it is | Line in the log |
| --- | --- | --- |
| `auto_mode` | the checks of calls that had to leave the sandbox, in MCA's Auto mode | `permission_judge` |
| `titles` | naming and renaming the session | `title`, `title_cost` |

A check asks Gemini Decision 2 first (stage 1), then DeepSeek V4.1 Flash when that one isn't sure (stage 2). What
neither settles goes to the person. The report's **Auto mode** section says how many each one settled and what it cost,
then the latest calls that were blocked or asked about. In the JSON, `mca.auto_mode` has the same:

| Field | Meaning |
| --- | --- |
| `mode` | the session's permission mode at the end: `safe`, `auto` or `yolo` |
| `checks`, `allowed`, `blocked`, `cost` | calls the judge looked at, how it settled them, and its bill in dollars |
| `stages[]` | the same for each model. `passed_on` counts the checks it left to the next stage or to the person |
| `asked` | questions that reached the person, in any mode, and their answers |
| `sandboxed` | commands that stayed in the sandbox and needed no check |
| `decisions[]` | the last 50 calls that were blocked or asked about: what, by whom, why, and the answer |
| `by_subagents` | how many of the checks were for subagents and their cost, and the same for each one in `agents[]` |

- A check's `cost` is its whole bill. Lines from before that field have only each stage's cost, which are summed.
- A fork leaves out the checks and titles it copied. A subagent's checks count in its parent's session, as its summary
  requests do, and not in the subagent's own row. The dashboard shows them beside that row's cost (`+$0.0003 auto`).
- MCA's own figure for a subagent has its checks and summaries in it. So a row's cost plus its checks (plus its summary
  requests, if it had any) is the `cost` on MCA's `subagent` end lines, and those lines' `autoMode.cost` is the
  subagent's entry in `agents[]`.
- Sessions from before Auto mode read as they did. Only their titles are new in the total: until version 22 of the
  cache they were a note beside it, so a session with paid titles now costs that much more.
- The seven recordings without token usage stay out of the cost totals, title costs included.
- In a session counted in tokens, where no model has a price, a note says what these cost.

## Replay real sessions

With sibling checkouts, run these from the HarnessTax root. The [adapter test](../../tests/test_mca_reference.py)
checks these recordings in `../minimal-coding-agent/test/fixtures/reference/sessions/`. Each folder
contains a `*Head.jsonl` and any child transcripts. Calls include child and summary requests.

| Scenario | Calls | Mask sweeps | Summaries | Subagents | What to check |
| --- | ---: | ---: | ---: | ---: | --- |
| `mask-only` | 124 | 1 | 0 | 0 | 33 tool outputs cleared, then 49 more calls. HarnessTax shows OpenCode Go usage at API-equivalent prices. |
| `two-stage` | 230 | 3 | 1 | 0 | Sweeps clear 17, 26 and 49 outputs. A billed checkpoint retains 66 messages, followed by 67 more calls. |
| `one-child` | 14 | 0 | 0 | 1 | Legacy links via tool result and child header. The head makes 2 calls and the child makes 12. |
| `two-children` | 58 | 0 | 0 | 2 | Explicit start and end events. Count the head’s 9 calls and the children’s 23 and 26 calls once each. |
| `child-compaction` | 23 | 3 | 0 | 1 | Only the explorer compacted. It cleared five outputs after each of its calls 10, 15 and 19. The parent made two calls. |
| `child-two-stage` | 18 | 2 | 1 | 1 | The child masks after calls 6 and 9, summarizes after call 12, then makes three more calls. The parent never compacts. |
| `auto-mode` | 61 | 0 | 0 | 1 | Auto mode up to 123,000 tokens of context, with a resume. 8 checks cost $0.00392998185182, a quarter of the session's $0.01570677583682. |
| `auto-fork` | 4 | 0 | 0 | 0 | A fork of it, still in Auto mode: 57 inherited calls, and 2 checks of its own. |
| `auto-worker` | 4 | 0 | 0 | 1 | A subagent's check, in the line's first shape (no `cost` or `callId`). |
| `auto-crew` | 47 | 0 | 0 | 5 | Three explorers and two workers in Auto mode, one continued. 4 of the 5 checks were theirs. The total, $0.005718152093, is what OpenRouter said it billed. |

The test also counts each recording's cost by hand, straight from its lines in exact decimals, and expects the same
total to twelve decimals.

```bash
ref=../minimal-coding-agent/test/fixtures/reference
MCA_REFERENCE_DIR="$ref" uv run --extra dev python -m pytest -q tests/test_mca_reference.py
uv run harnesstax report "$ref"/sessions/child-two-stage/*Head.jsonl --harness mca --json
MCA_DATA_DIR="$ref" uv run harnesstax all --harness mca --out /tmp/mca-reference.html --no-link
```

The full dashboard should show 28 MCA transcripts, with 14 sessions in cost totals, 7 nested
subagents and 7 excluded sessions. Expect 542 calls. The `fork-source` → `fork-model` → `fork-again`
chain contributes three calls. The new `experiment` and `unknown-launch` scenarios cover the
remaining launch types. The seven no-usage recordings cover partial responses, cancellation
after a tool call and rejected requests, including eight attempts in one session.

For a single-session page,
replace `--json` with `--out /tmp/mca-session.html --no-link`. See `$ref/README.md` for the
scenario names and how to run the same checkout through MCA's `/ht` in the TUI lab.

For `child-two-stage`, the child’s 15 ordinary calls cost $0.007884505332. Its summary
(`roles.auxiliary`) adds $0.000796496976, already included in MCA’s subagent end event.
The parent's two calls bring the session to $0.009010005048.

## Compaction accounting

Masking replaces old tool results with short placeholders. It makes no model request. A summary replaces
older messages with a checkpoint and keeps a tail of recent messages. The next ordinary request includes
that new context. Its input charge is separate from the cost of producing the checkpoint.

In the JSON report, `roles.auxiliary` includes both input and output for summary requests, including billed
retries and failed attempts. These charges are already in the session total. The cost split places their input
under “Compaction requests” and their output under “Output”. A failed attempt leaves the history unchanged.

`compactions` counts successful summaries and `mask_compactions` counts mask sweeps across the session and
its inline agents. Each `subagents.runs[]` entry gives that child's own counts under the same field names.
For `child-compaction`, both the session and child report three mask sweeps. The main agent's chart uses
only its own `compaction_events`, an empty list in this case. It shows the next request's
measured input when available. For an intermediate rewrite before another compaction, or at the end of a
session, it uses MCA's estimate if present. The next request can include new messages.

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
- A kept task that stopped early leaves a history the transcript doesn't spell out. Each tool call still running gets
  MCA's "Stopped before it finished" result. If a safety check declined the last request, that step is left out and
  a short notice stands in its place. Both follow `completeHistory` and `acceptedHistory` in MCA's `src/agent.ts`.
- Compaction has two stages: `mask` swaps old tool outputs for short placeholders, `summary` replaces old messages.
- `<mca-*>` tags inside user messages are MCA's own notices, so they count as instructions. So does the
  `<skill_content>` of a skill started with `/skill`.
- Not every user message is the user's. Images a tool opened come in one, and count as that tool's output. A subagent's
  task and a relayed note (`mca steer --note`) count as messages between agents.
- MCA appends the project's instruction files and the skills list to its system prompt. Both count as instructions.
- Gemini on OpenCode Console doesn't bill earlier reasoning as input again, so it isn't carried context there. Every
  other model we could measure does, Gemini on OpenRouter included.
- A request cut off before the provider reported usage has an unknown cost. The report says how many there were.
- A subagent is a session of its own. We count it under its parent, and support the older ways MCA linked them. Swarm
  workers stay separate sessions.
- Skip `.trash/` and `index.jsonl`.

## Prices

My own `~/.harnesstax/prices.json` comes first, then the known rates (`prices.json` in the adapter, and HarnessTax's).
For an unknown model, the split is estimated from the cost MCA logged. OpenCode Go is a subscription, so it is shown at
API prices. Sarvam bills in rupees, so it is converted to dollars.

When MCA recorded a positive cost, HarnessTax scales the catalog rates together to match it, preserving the price
ratios for fresh input, cached input and output. The recorded cost knows what the tables can't: a price that has
changed, or what an OpenRouter host billed. Missing or zero costs use the table's rates. User overrides still take
priority.

DeepSeek costs double in its peak hours (UTC, Monday to Friday, 1:00–4:00 and 6:00–10:00) on its own API, MiniMax and
OpenCode Go. Go records no cost, so there the hours decide. Its `monthShare` times the plan's monthly limit gives the
list cost to check against.
