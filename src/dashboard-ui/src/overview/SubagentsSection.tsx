import { dollars, percent, plural } from "../lib/format";
import type { SubagentSummary } from "../types";

interface SubagentsSectionProps {
  subagents: SubagentSummary;
  totalSessions: number;
  totalCost: number;
}

export function SubagentsSection({ subagents, totalSessions, totalCost }: SubagentsSectionProps) {
  if (subagents.started <= 0) return null;

  const entries = Object.entries(subagents.by_type).sort((a, b) => b[1].cost - a[1].cost);
  const priced = entries.filter(([, r]) => !(r.calls > 0 && r.unpriced === r.calls) && r.cost > 0);
  const maxCost = Math.max(0.0001, ...priced.map(([, r]) => r.cost));
  const pricedRuns = subagents.started - subagents.unpriced;

  return (
    <section id="subagents" className="section" aria-labelledby="subagents-title">
      <div className="sec-head">
        <h2 id="subagents-title" className="sec-title">
          Subagents
          <span className="sec-sub stat-strip">
            <span>{plural(pricedRuns, "run")}</span>
            <span>{subagents.sessions}/{totalSessions} sessions</span>
            <span>{dollars(subagents.cost)} ({percent(totalCost > 0 ? subagents.cost / totalCost : 0)})</span>
            {subagents.unpriced > 0 && <span>{subagents.unpriced} unpriced</span>}
          </span>
        </h2>
      </div>

      <div className="tk-table subagents-table">
        <div className="tk-thead">
          <span>Type</span>
          <span>Share</span>
          <span className="right">Runs</span>
          <span className="right">Calls</span>
          <span className="right">Cost</span>
        </div>

        <ol className="tk-rows">
          {entries.map(([name, row], idx) => {
            const unpriced = row.calls > 0 && row.unpriced === row.calls;
            return (
              <li key={name} className="mrow subagents-row">
                <span className={idx === 0 && !unpriced ? "mono-strong" : "mono-main"}>{name}</span>
                <span className="bar-track" aria-hidden="true">
                  {!unpriced && row.cost > 0 && (
                    <span
                      className={`bar-fill ${idx === 0 ? "strong" : "neutral"}`}
                      style={{ width: `${Math.max(1.5, (row.cost / maxCost) * 100)}%` }}
                    />
                  )}
                </span>
                <span className="mono-dim right">{row.started.toLocaleString("en-US")}</span>
                <span className="mono-dim right">{row.calls.toLocaleString("en-US")}</span>
                <span className={`${unpriced ? "mono-dim" : "mono-strong"} right`}>
                  {unpriced ? "no price" : dollars(row.cost)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
