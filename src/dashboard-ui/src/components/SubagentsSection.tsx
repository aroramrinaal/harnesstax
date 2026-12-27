import { useState } from "react";
import { dollars, percent, plural } from "../format";
import type { HarnessChoice } from "../types";
import { SectionHead } from "./SectionHead";

interface SubagentsSectionProps {
  harnesses: HarnessChoice[];
}

export function SubagentsSection({ harnesses }: SubagentsSectionProps) {
  const withSubagents = harnesses.filter((h) => h.sum.subagents.started > 0);
  const [picked, setPicked] = useState(withSubagents[0]?.key ?? "");

  if (withSubagents.length === 0) return null;
  const active = withSubagents.find((h) => h.key === picked) ?? withSubagents[0]!;
  const sub = active.sum.subagents;
  const entries = Object.entries(sub.by_type).sort((a, b) => b[1].cost - a[1].cost);
  const maxCost = Math.max(0.0001, ...entries.map(([, r]) => r.cost));

  return (
    <section id="subagents" aria-labelledby="subagents-title">
      <SectionHead
        id="subagents"
        title="Subagents"
        choices={withSubagents}
        selected={active.key}
        onSelect={setPicked}
      />

      <p className="small" style={{ marginBottom: 12 }}>
        {plural(sub.started, "subagent")} across {sub.sessions} of {plural(active.sum.sessions, "session")} ·{" "}
        <b>{dollars(sub.cost)}</b> ({percent(active.sum.total > 0 ? sub.cost / active.sum.total : 0)} of {active.name} spend)
      </p>

      <div className="agents">
        <div className="arow ahead">
          <span>Type</span>
          <span />
          <span className="aval">Cost</span>
          <span className="ashare">Calls</span>
        </div>
        {entries.map(([name, row], idx) => (
          <div key={name} className={`arow${idx === 0 ? " strong" : ""}`}>
            <span className="aname">{name} ({row.started})</span>
            <span className="track">
              <i className={`nb${idx === 0 ? " strong" : ""}`} style={{ width: `${(row.cost / maxCost) * 100}%` }} />
            </span>
            <span className="aval">{dollars(row.cost)}</span>
            <span className="ashare">{row.calls.toLocaleString("en-US")}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
