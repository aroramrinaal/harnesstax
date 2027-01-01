import { ContextRamp } from "../components/ContextRamp";
import { CostBand } from "../components/CostBand";
import { ModelTags } from "../components/ModelName";
import { dollars, heroDollars, shortNumber } from "../lib/format";
import { endingLabel } from "../lib/stops";
import { callCount, roleCounts } from "../lib/roles";
import type { GroupKey, SessionReportData } from "../types";

interface MastheadProps {
  report: SessionReportData;
  groups: Record<string, number>;
  activeGroup: GroupKey | null;
  onActiveGroup: (group: GroupKey | null) => void;
}

/** The session's cost and what it was, beside how its context grew, over the ribbon of its cost groups. */
export function Masthead({ report, groups, activeGroup, onActiveGroup }: MastheadProps) {
  const unused = report.tools.never_called_cost ?? 0;
  if (report.mca?.simulated_only && !callCount(report.roles)) {
    return (
      <section id="overview" aria-labelledby="hero-total">
        <h2 id="hero-total" className="sec-title">Simulated MCA session</h2>
        <p>Excluded from usage and cost totals. The local simulator supplied the response data.</p>
        <SessionIdentity report={report} />
      </section>
    );
  }
  return (
    <section id="overview" aria-labelledby="hero-total">
      <div className={`autopsy-hero${report.growth ? "" : " solo"}`}>
        <div className="autopsy-lead">
          <div className="hero-figure">
            <h2 id="hero-total" className="hero-total">
              {report.unit === "$" ? heroDollars(report.total) : `${shortNumber(report.total)} tok`}
            </h2>
            <SessionStats report={report} />
          </div>
          <SessionIdentity report={report} />
        </div>
        {report.growth && (
          <ContextRamp growth={report.growth} compactionEvents={report.compaction_events} unit={report.unit} />
        )}
      </div>

      <CostBand
        variant="ribbon"
        groups={groups}
        total={report.total}
        active={activeGroup}
        onActive={onActiveGroup}
        extraKey={
          unused > 0 && (
            <span className="readout-item waste-ink">
              <span className="dot-waste" style={{ marginRight: 0 }} aria-hidden="true" />
              <span>Unused</span>
              <b className="waste-ink">{dollars(unused)}</b>
            </span>
          )
        }
      />
    </section>
  );
}

function SessionStats({ report }: { report: SessionReportData }) {
  const calls = callCount(report.roles);
  const { started } = report.subagents;
  const toolsCalled = report.tools.by_tool.filter((t) => t.calls > 0).length;
  const maskCount = report.mask_compactions ?? (report.compaction_events ?? []).filter((e) => e.stage === "mask").length;
  return (
    <div className="hero-meta">
      <span className="hero-stat">
        <strong>{calls.toLocaleString("en-US")}</strong>
        <span>{calls === 1 ? "call" : "calls"}</span>
      </span>
      <span className="hero-stat">
        <strong>
          {toolsCalled}
          {report.tools.count != null ? `/${report.tools.count}` : ""}
        </strong>
        <span>tools</span>
      </span>
      {started > 0 && (
        <span className="hero-stat">
          <strong>{started.toLocaleString("en-US")}</strong>
          <span>{started === 1 ? "subagent" : "subagents"}</span>
        </span>
      )}
      {maskCount > 0 && (
        <span className="hero-stat">
          <strong>{maskCount.toLocaleString("en-US")}</strong>
          <span>{maskCount === 1 ? "mask" : "masks"}</span>
        </span>
      )}
      {report.compactions > 0 && (
        <span className="hero-stat">
          <strong>{report.compactions.toLocaleString("en-US")}</strong>
          <span>{maskCount > 0 ? (report.compactions === 1 ? "summary" : "summaries") : report.compactions === 1 ? "compaction" : "compactions"}</span>
        </span>
      )}
    </div>
  );
}

/** The folder, the models and, when more than the main agent made calls, the calls of each role. */
function SessionIdentity({ report }: { report: SessionReportData }) {
  const roles = roleCounts(report.roles);
  const ending = endingLabel(report.mca);
  if (!report.cwd && report.models.length === 0 && roles.length <= 1 && !ending) return null;
  return (
    <div className="session-identity">
      {report.cwd && (
        <span className="session-cwd" title={report.cwd}>
          {report.cwd}
        </span>
      )}
      {report.project_unavailable && <span className="part-tag">Folder unavailable · Session saved</span>}
      {ending && (
        <div className="role-pills">
          <span className="part-tag">{ending}</span>
        </div>
      )}
      {report.models.length > 0 && <ModelTags uses={report.model_uses} />}
      {roles.length > 1 && (
        <div className="role-pills">
          {roles.map((role) => (
            <span key={role} className="part-tag">{role}</span>
          ))}
        </div>
      )}
    </div>
  );
}
