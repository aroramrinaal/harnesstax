import type { ReactNode } from "react";
import { dollars, percent, plural, shortNumber } from "../lib/format";
import { callCount, roleCounts } from "../lib/roles";
import type { SessionReportData } from "../types";

export function SessionKpis({ report }: { report: SessionReportData }) {
  const { subagents, tools, growth } = report;
  const roles = roleCounts(report.roles);
  const toolsUsed = tools.by_tool.filter((t) => t.calls > 0).length;
  const maskCount = report.mask_compactions ?? (report.compaction_events ?? []).filter((e) => e.stage === "mask").length;
  const totalCompactions = report.compactions + maskCount;
  const compactionNote = [
    maskCount > 0 && plural(maskCount, "mask"),
    report.compactions > 0 && `${report.compactions} ${report.compactions === 1 ? "summary" : "summaries"}`,
    report.roles.auxiliary && dollars(report.roles.auxiliary.cost),
  ].filter(Boolean).join(" · ");
  return (
    <dl className="kpi-grid">
      <Kpi
        name="Calls"
        value={callCount(report.roles).toLocaleString("en-US")}
        note={roles.length > 0 && roles.join("  ")}
      />
      <Kpi
        name="Subagents"
        value={subagents.started > 0 ? subagents.started : "0"}
        note={subagents.started > 0 && `${dollars(subagents.cost)} (${percent(subagents.share)})`}
      />
      <Kpi
        name="Compactions"
        value={totalCompactions.toLocaleString("en-US")}
        note={compactionNote}
      />
      <Kpi
        name="Tools"
        value={tools.calls.toLocaleString("en-US")}
        note={`${toolsUsed}${tools.count != null ? `/${tools.count}` : ""} used`}
      />
      <Kpi
        name="Crossover"
        value={growth?.crossover_call ? `call ${growth.crossover_call}` : "—"}
        note={growth && plural(growth.calls, "main call")}
      />
      <Kpi
        name="Last input"
        value={growth ? shortNumber(growth.last_input) : "—"}
        note={growth && growth.first_input > 0 && `${(growth.last_input / growth.first_input).toFixed(1)}× first`}
      />
    </dl>
  );
}

function Kpi({ name, value, note }: { name: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="kpi-tile">
      <dt>{name}</dt>
      <dd>
        <strong>{value}</strong>
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}
