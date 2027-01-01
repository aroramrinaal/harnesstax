import { useMemo } from "react";
import { RepeatedCalls } from "../components/RepeatedCalls";
import { dollars, percent, plural } from "../lib/format";
import type { SessionReportData } from "../types";
import { SubagentRuns } from "./SubagentRuns";

interface AgentRow {
  key: string;
  label: string;
  /** One type of subagent, listed under the row that sums them. */
  sub?: boolean;
  runs?: number;
  calls: number;
  cost: number;
  unpriced?: boolean;
}

/** Who spent the session's cost: the main agent, its subagents (all, then by type) and compaction. */
function agentRows({ roles, subagents }: SessionReportData): AgentRow[] {
  const main = roles.main ?? { calls: 0, cost: 0 };
  const rows: AgentRow[] = [
    { key: "main", label: "Main agent", calls: main.calls, cost: main.cost },
    {
      key: "subagents",
      label: "Subagents",
      runs: subagents.started,
      calls: subagents.calls,
      cost: subagents.cost,
      unpriced: subagents.unpriced > 0 && subagents.cost === 0,
    },
  ];
  for (const [name, type] of Object.entries(subagents.by_type).sort((a, b) => b[1].cost - a[1].cost)) {
    rows.push({
      key: `type-${name}`,
      label: name,
      sub: true,
      runs: type.started,
      calls: type.calls,
      cost: type.cost,
      unpriced: type.calls > 0 && type.unpriced === type.calls,
    });
  }
  const compaction = roles.auxiliary;
  if (compaction && compaction.calls > 0) {
    rows.push({ key: "aux", label: "Compaction requests", calls: compaction.calls, cost: compaction.cost });
  }
  return rows;
}

interface AgentsSectionProps {
  report: SessionReportData;
  onOpenRun: (index: number) => void;
}

export function AgentsSection({ report, onOpenRun }: AgentsSectionProps) {
  const { subagents, total } = report;
  const rows = useMemo(() => agentRows(report), [report]);

  return (
    <section id="subagents" className="section" aria-labelledby="subagents-title">
      <div className="sec-head">
        <h2 id="subagents-title" className="sec-title">
          Agents
          <span className="sec-sub stat-strip">
            <span>{plural(subagents.started, "subagent")}</span>
            <span>{dollars(subagents.cost)} ({percent(subagents.share)})</span>
          </span>
        </h2>
      </div>

      <div className="tk-table subagents-table">
        <div className="tk-thead">
          <span>Agent</span>
          <span>Share</span>
          <span className="right">Runs</span>
          <span className="right">Calls</span>
          <span className="right">Cost</span>
        </div>

        <ol className="tk-rows">
          {rows.map((row) => (
            <li key={row.key} className={`mrow subagents-row${row.sub ? " sub-indent" : ""}`}>
              <span className={row.sub ? "mono-main" : "mono-strong"}>{row.label}</span>
              <span className="bar-track" aria-hidden="true">
                {!row.unpriced && row.cost > 0 && total > 0 && (
                  <span
                    className={`bar-fill ${row.sub ? "strong" : "neutral"}`}
                    style={{ width: `${Math.max(1.5, (row.cost / total) * 100)}%` }}
                  />
                )}
              </span>
              <span className="mono-dim right">{row.runs != null ? row.runs.toLocaleString("en-US") : "—"}</span>
              <span className="mono-dim right">{row.calls.toLocaleString("en-US")}</span>
              <span className={`${row.unpriced ? "mono-dim" : "mono-strong"} right`}>
                {row.unpriced ? "no price" : dollars(row.cost)}
              </span>
            </li>
          ))}
        </ol>
      </div>

      {subagents.runs && subagents.runs.length > 0 && <SubagentRuns runs={subagents.runs} endings={report.mca?.children} onOpen={onOpenRun} />}
      <RepeatedCalls subagents={subagents} style={{ marginTop: 12 }} />
    </section>
  );
}
