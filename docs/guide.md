# Guide

Everything the [README](../README.md) leaves out: every command, the dashboard and its link, each agent's plug-in,
using it from your phone, and common questions. How the cost is split is in [method.md](method.md).

## Every command

These are this fork's commands; the original HarnessTax lacks some of them. The README says
[how to install the fork](../README.md#added-in-this-fork).

```bash
harnesstax all [FOLDER ...] [--open]     # every session, and the dashboard
harnesstax                               # the latest session started in this folder
harnesstax --session-id 5e867aa3         # one session, by its id (the start of it is enough)
harnesstax path/to/session.jsonl --json  # one session's report, as JSON
harnesstax last                          # the last saved report, such as the one at exit
harnesstax statusline                    # one line for Claude Code's status line
harnesstax help [COMMAND]                # what each command does

harnesstax report SESSION --open           # a single-session page, in a browser
harnesstax report SESSION --open --live    # re-read the log on refresh, while the session runs
harnesstax report SESSION --open --port 0  # let the OS pick a free port
harnesstax report SESSION --stop           # stop the live page that shows this session
harnesstax report SESSION --out FILE       # write the page to FILE, with no link to it
harnesstax report SESSION --open --no-link # open the page from its file, with no server

harnesstax all --open                      # the dashboard, in a browser
harnesstax all --port PORT                 # serve the dashboard on PORT, in the foreground until Ctrl+C
harnesstax all --background                # serve the dashboard in the background, for an hour
harnesstax all --out FILE                  # write the dashboard to FILE, with no link to it
harnesstax all --no-link                   # only write the dashboard's file
```

`SESSION` is the path of a session's log. To name a session by its id, give `--session-id ID` instead.

`--port` defaults to 4829, or any free port; `--port 0` picks a free one. On `all`, `--port` cannot be combined
with `--background`, and `--out` leaves out the link unless `--port` is given. `--harness` limits either command
to one agent, and `--save` keeps a copy of a report in `~/.harnesstax/reports`.

## The dashboard

`harnesstax all` writes the dashboard to `~/.harnesstax/dashboard.html`, one file that needs no network. It is one
page, and a menu on each section picks all your agents or one of them:

- where the cost goes, part by part
- the cost by day or week
- every session, most expensive first, which opens to its full report
- for MCA, the sessions that were stopped, and whether they went on ([details](adapters/MCA.md#stopped-and-continued-tasks))
- each tool, with what its definition, calls and outputs cost, and the tools no session ever called
- the main agent and the subagents, by type

The first run reads every log and can take a minute, with a small coin to show it is working, which then stays beside the total; later runs read only
the logs that changed. To read logs kept elsewhere instead, pass their folders: `harnesstax all path/to/logs`.

### The link

At the end, `harnesstax all` gives two ways to open the dashboard: a link (`http://127.0.0.1:4829/`) and the file.

- The link answers only on your host, only to requests for 127.0.0.1, and on Linux only to your own user, except on
  WSL and on hosts where `/proc/net/tcp` cannot be read.
- Open the link when `harnesstax all` or `/ht all` prints it. While no HarnessTax server runs, another user of a
  shared host could answer at that address.
- `harnesstax all` serves it until you press Ctrl+C. With `--background`, and for `/ht all`, it stops an hour after
  your last visit, and the same command brings it back.
- It uses port 4829 when that is free, and says so when the port changes.
- On a host you reach over SSH, it also prints the command to run on your own computer first, such as
  `ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:4829:127.0.0.1:4829 you@host`.
- `--no-link` leaves the link out, and `--out FILE` writes the dashboard to that file, with no link.

### One session's page

`harnesstax report SESSION --open` serves one session on its own page instead of the dashboard, at a link like
the one above. Add `--live` to re-read the session log each time you refresh (the page's Refresh button or `R`),
for a session your agent is still writing to. `--port PORT` picks the port, `--out FILE` writes the page to that
file, and `--open --no-link` opens the page from its file, `~/.harnesstax/session.html` by default, with no server.

While a `--live` page is up, HarnessTax keeps a note of it in `~/.harnesstax/live/`, one per session log. The
session's `--json` report then carries it as `web_ui` (its `url` and `pid`; `null` when no page is up), so whatever
shows the report, such as MCA's `/ht`, can point to the page instead of starting a second one. `--stop` ends that
page from any terminal.

## In your agent

Each plug-in runs its own copy of HarnessTax with the `python3` on your host, version 3.10 or later. In your terminal,
`/ht` (`ht` in Codex) answers at once, without a model call. `/ht all` covers every session and
writes the dashboard; the first time, it can take a minute. Claude Code and Codex show a one-line summary after each
compaction, for example
`HarnessTax so far: $4.12 · prefix 38% · context 49% · output 13% · 18/23 tools unused (/ht for the full report)`,
and Pi keeps one in its footer. When you quit Claude Code or Pi, the full report prints in your terminal.

### Claude Code

- Colors follow Claude Code's theme, dark or light, and each one means one thing, as on the dashboard: the bars wear
  the colors of the parts (prefix blue, user prompts light blue, accumulated context gold, output teal, other gray),
  red marks tools never called, and gray marks what matters less. With the theme "auto", the plug-in reads the
  terminal's `COLORFGBG`; without it, text keeps the terminal's own color. `NO_COLOR=1` turns colors off.
- With the command installed (see the [README](../README.md#added-in-this-fork)), the status line can keep a running summary. Add to
  `~/.claude/settings.json`: `{"statusLine": {"type": "command", "command": "harnesstax statusline"}}`.

### Codex

- When Codex next starts, it asks you to review three new hooks: trust them (or later, in `/hooks`). Codex runs a
  plug-in's hooks only once you trust them, and asks again after each update of the plug-in.
- Codex rejects slash commands it does not know before any plug-in sees them, so type `ht` on its own. The plug-in
  answers it at once, without a model call.
- From Codex 0.162 on, the report has the same colors in a terminal as in Claude Code. It stays plain text in
  Codex's other apps and while Codex's remote control is on.
- `$ht` (press Enter to pick "ht (harnesstax)" from Codex's skill list) asks Codex to run the report instead. That
  costs model calls like any request, and the answer shows wherever you follow the session, such as the ChatGPT app.
- `$ht all` asks to run outside Codex's sandbox, which cannot write HarnessTax's files: approve it, or type `ht all`.
- Codex 0.173 and later keep a session in a background server after you quit, so the report does not print when
  you quit. Type `ht` before you quit.

### Pi

- `/ht` opens the report in a panel; Enter or Esc closes it.
- Pi's log leaves out the system prompt and the tool definitions it sends. The extension records them, whichever
  provider Pi calls, so sessions started after you install it get the cost of each tool.

### MCA and Antigravity (this fork)

- **MCA** has its own built-in `/ht` screen (no plug-in to install from this repo) that calls
  `harnesstax report <session.jsonl> --harness mca --json`; see [docs/adapters/MCA.md](adapters/MCA.md).
- **Google Antigravity** has no in-agent `/ht` command; HarnessTax reads its desktop app logs directly
  ([docs/adapters/ANTIGRAVITY.md](adapters/ANTIGRAVITY.md)).

### From your phone

With [Remote Control](https://code.claude.com/docs/en/remote-control), the Claude app on your phone drives Claude Code
on your host, and the ChatGPT app can do the same for Codex. Your agent can install and run HarnessTax for you:
send it one of these messages.

To try it without installing anything:

```text
Run uvx harnesstax all --no-link and show me its output exactly as printed.
```

To install the plug-in in Claude Code:

```text
Run claude plugin install harnesstax --marketplace HarnessTax/harnesstax
```

Then send `/reload-plugins`, and `/ht`. Your phone shows Claude's replies but not the plug-in's own answer, so while
Remote Control is on, `/ht` answers through Claude: the report comes as Claude's reply, for the cost of one model call.
In Codex, install the plug-in as above and send `$ht`.

The dashboard stays on your host, and so does the report printed when you quit. A phone can open neither its link
nor its file, so `/ht all` says which host they open on. Claude Code on the web runs in the cloud, where HarnessTax
sees only the sessions of that cloud machine and no browser can reach the dashboard.

## Supported agents

| Agent | Logs it reads |
|---|---|
| Claude&nbsp;Code | `~/.claude/projects` (and any `~/.claude*` folder), with each session's subagents |
| Codex | `~/.codex/sessions` and `archived_sessions` (and any `~/.codex*` folder) |
| Pi | `~/.pi/agent/sessions`, and the folder set as Pi's `sessionDir` |
| Antigravity (this fork) | `~/.gemini/antigravity`, with each session's subagents ([details](adapters/ANTIGRAVITY.md)) |
| MCA (this fork) | `~/.local/share/mca/sessions`, with each session's subagents ([details](adapters/MCA.md)) |

Codex compresses its older logs. HarnessTax reads them with Python 3.14 or later, the `zstandard` package or the `zstd`
command, whichever is there, and says how many it could not read. More agents are coming soon.

## Questions

### Does `/ht` cost tokens?

Not in your terminal: there the plug-in answers `/ht` (`ht` in Codex) on your host, before the prompt reaches
the model. These ways of asking go through the model and cost what any turn costs:

- `/ht` while Claude Code's Remote Control is on, or in Claude Code on the web. Only Claude's replies reach you there,
  so Claude shows the report in its reply.
- `$ht` in Codex.
- Asking in your own words, such as "what did this session cost?".

### I pay for a subscription. What do the dollar amounts mean?

They are what the same tokens would cost through the API, at public prices. A subscription does not charge per token,
so they are not your bill. They still show where your usage goes, on one scale for every session and agent.

### Does HarnessTax send my data anywhere?

No. HarnessTax reads your agents' logs and writes only to `~/.harnesstax`. It makes no network calls and has no
telemetry. The dashboard is a single HTML file that loads nothing from the internet, and its link answers only on your
host, only to requests for 127.0.0.1, and on Linux only to your own user while HarnessTax runs, except on WSL and on
hosts where `/proc/net/tcp` cannot be read. On a Mac or Windows computer that other people use at the same time,
`--no-link` keeps the dashboard to its file. When you use your agent from a phone, what reaches the phone travels
through your agent's own connection, not through HarnessTax.

### What if a model has no price?

HarnessTax uses the public API prices in [`prices.json`](../src/harnesstax/prices.json). Pi also records its own cost,
which counts for models not listed there. A call without a price counts as $0, a session with no priced call shows
tokens instead of dollars, and `harnesstax all` leaves such sessions out of its sums and names their models. A
subagent whose model has no price says "no price" rather than $0. To add or change a price, write
`~/.harnesstax/prices.json` in the same form as the bundled file.
