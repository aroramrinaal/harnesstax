> [!NOTE]
> This is my fork of [HarnessTax](https://github.com/HarnessTax/harnesstax), with [extra adapters](#added-in-this-fork) for Google Antigravity and MCA, my own coding agent.

<div align="center">

# HarnessTax

[Website](https://harnesstax.github.io/accountant/) · [Paper](https://arxiv.org/abs/2612.05657) · [Dataset](https://huggingface.co/datasets/melissapan/harnesstax)

See where your coding agent's tokens go, from the logs that Claude Code, Codex, Pi, Google Antigravity and MCA already keep.

</div>

## About

HarnessTax offers two things:

- **An analysis of every session on your host.** One command prints an overview and opens a dashboard in your browser.
- **A plug-in for Claude Code, Codex and Pi.** Type `/ht` in Claude Code or Pi, or `ht` in Codex, for the report of the
  session you are in. In this fork, MCA has its own built-in `/ht` screen ([details](docs/adapters/MCA.md)).

Both run locally and make no model calls, so the analysis adds no cost.

Every coding agent runs a model inside a harness, the software that decides what goes into each model call. Our
[paper](https://arxiv.org/abs/2612.05657) finds that, for a fixed model, the harness has little effect on success rate
but a much larger effect on cost, which we call the harness tax. HarnessTax splits the cost of your own sessions with
the paper's method.

## Added in this fork

| Agent | How it is read |
|---|---|
| Google Antigravity (desktop app) | [docs/adapters/ANTIGRAVITY.md](docs/adapters/ANTIGRAVITY.md) |
| MCA (minimal-coding-agent), my own coding agent | [docs/adapters/MCA.md](docs/adapters/MCA.md) |

These two adapters are my own work. They are not part of the paper or its results. To run this fork:

```bash
uvx --from git+https://github.com/aroramrinaal/harnesstax harnesstax all --open
```

To keep the `harnesstax` command, install it from a clone; `-e` makes it follow your edits:

```bash
git clone https://github.com/aroramrinaal/harnesstax
uv tool install -e ./harnesstax
```

The commands under [Getting started](#getting-started) install the original HarnessTax, which reads Claude Code, Codex
and Pi. Once this fork is installed as above, `uvx harnesstax` runs the fork instead.

## Getting started

### Understand every session on your host

```bash
uvx harnesstax all --open
```

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png"><img alt="The dashboard, with the total cost and where the cost goes for all agents and for each one" src="docs/images/dashboard-light.png" width="100%"></picture>

<sub>The picture shows a sample of the paper's public runs.</sub>

### Understand the session you are in

| Agent | Install once | Then type |
|---|---|---|
| Claude Code | `/plugin marketplace add HarnessTax/harnesstax`<br>`/plugin install harnesstax@harnesstax` | `/ht` |
| Codex | `codex plugin marketplace add HarnessTax/harnesstax`<br>`codex plugin add harnesstax@harnesstax` | `ht` |
| Pi | `pi install npm:harnesstax` | `/ht` |

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/terminal-ht-dark.svg"><img alt="Claude Code after typing /ht: the report of the session, with bars of where its cost goes" src="docs/images/terminal-ht-light.svg"></picture>

`/ht all` (`ht all` in Codex) shows the overview of every session and writes the dashboard. When you quit Claude
Code or Pi, the session's report prints in your terminal.

In this fork, MCA has its own built-in `/ht` screen (no plug-in to install; see
[docs/adapters/MCA.md](docs/adapters/MCA.md)), while Google Antigravity is read from its log files only.

### From your phone

HarnessTax works with [Remote Control](https://code.claude.com/docs/en/remote-control), where the Claude app on your
phone drives Claude Code on your host. To see every session, send Claude:

```text
Run uvx harnesstax all --no-link and show me its output exactly as printed.
```

To install the plug-in, send:

```text
Run claude plugin install harnesstax --marketplace HarnessTax/harnesstax
```

Then send `/reload-plugins` and `/ht`. With Remote Control on, the report comes as Claude's reply, for the cost of one
model call.

For more details:

- [Full guide](docs/guide.md)
- [Cost-splitting method](docs/method.md)
- [Reproducing the paper](paper/README.md)

## Contributing

HarnessTax is plain Python with no dependencies. Each agent has an adapter in
[`src/harnesstax/adapters/`](src/harnesstax/adapters/) that reads its logs. The cost split and the reports are the same
for every agent. To add an agent, start with [`adapters/__init__.py`](src/harnesstax/adapters/__init__.py), which
describes what an adapter does. The plug-ins are in [`integrations/`](integrations/), and Codex's in
[`src/codex-plugin/`](src/codex-plugin/).

```bash
uv run --extra dev python -m pytest -q      # run the tests
PYTHONPATH=src python3 -m harnesstax all    # run from a clone
```

The dashboard UI is a React + TypeScript app in [`src/dashboard-ui/`](src/dashboard-ui/). Its output,
`src/harnesstax/dashboard_assets/bundle.js` and `bundle.css`, is checked in, so after editing anything under
`src/dashboard-ui/`, rebuild before committing:

```bash
cd src/dashboard-ui
npm install
npm run build      # node build.mjs: writes src/harnesstax/dashboard_assets/bundle.{js,css}
npm run typecheck  # tsc --noEmit
```

| In `src/dashboard-ui/src/` | Holds |
| --- | --- |
| `overview/` | the page over every session |
| `session/` | the page of one session |
| `inspector/` | the slide-over that shows a session or a subagent run |
| `components/`, `hooks/` | what more than one of those uses |
| `lib/` | formatting, cost groups, harness colours and logos: no React |
| `types.ts` | the data that `dashboard.py` embeds in the page |
| `styles/` | one file per piece, in the same folders; `index.css` sets their order, and each file holds its own breakpoints |

## Citation

If you use HarnessTax, please cite our [paper](https://arxiv.org/abs/2612.05657):

```bibtex
@misc{pan2026harnesstaxdoesharnessmatter,
      title={HarnessTax: How Much Does the Harness Matter for Coding Agents?},
      author={Melissa Z. Pan and Shuo Yang and Negar Arabzadeh and Wei-Lin Chiang and Ion Stoica and Matei Zaharia},
      year={2026},
      eprint={2612.05657},
      archivePrefix={arXiv},
      primaryClass={cs.AI},
      url={https://arxiv.org/abs/2612.05657},
}
```

## License

[Apache 2.0](LICENSE)
