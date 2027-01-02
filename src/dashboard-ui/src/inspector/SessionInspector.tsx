import { useEffect, useMemo, useState } from "react";
import { CostBand } from "../components/CostBand";
import { CostBreakdown } from "../components/CostBreakdown";
import { HarnessMark } from "../components/HarnessMark";
import { ModelTags } from "../components/ModelName";
import { RepeatedCalls } from "../components/RepeatedCalls";
import { AutoModeList, autoModeNote } from "../components/AutoModeList";
import { StopList, hasStops } from "../components/StopList";
import { sumParts } from "../lib/costs";
import { dollars, fullDate, heroDollars, percent, plural, shortId, shortNumber, toolLabel } from "../lib/format";
import { endingLabel } from "../lib/stops";
import type { CostliestOutput, FirstRequest, GroupKey, SessionReportData } from "../types";
import { Block, Inspector, type InspectorNav } from "./Inspector";
import { SessionKpis } from "./SessionKpis";
import { SessionToolList } from "./SessionToolList";

interface SessionInspectorProps extends InspectorNav {
  report: SessionReportData;
}

/** One session of the overview's list. */
export function SessionInspector({ report, ...nav }: SessionInspectorProps) {
  const [activeGroup, setActiveGroup] = useState<GroupKey | null>(null);
  useEffect(() => setActiveGroup(null), [report.path]);

  const { parts, groups, reasoning } = useMemo(() => sumParts(report.parts), [report.parts]);
  const { tools, first_request: first } = report;
  const outputs = tools.costliest_outputs.filter((o) => o.cost > 0);

  return (
    <Inspector
      {...nav}
      item="session"
      titleId="modal-session-title"
      heading={
        <>
          <span className="modal-harness">
            <HarnessMark name={report.harness} />
            <span>{report.harness}</span>
          </span>
          <span className="mono-bright">{shortId(report.session)}</span>
          {endingLabel(report.mca) && <span className="stop-tag">{endingLabel(report.mca)}</span>}
          {report.started && <span className="hero-range">{fullDate(report.started)}</span>}
        </>
      }
    >
      <div className="modal-hero">
        <h3 id="modal-session-title" className="modal-total">
          {heroDollars(report.total)}
        </h3>
        <div className="modal-meta">
          {report.cwd && <span className="modal-path" title={report.cwd}>{report.cwd}</span>}
          {report.project_unavailable && <span className="part-tag">Folder unavailable · Session saved</span>}
          {report.models.length > 0 && <ModelTags uses={report.model_uses} />}
        </div>
      </div>

      <CostBand
        variant="inspector"
        groups={groups}
        total={report.total}
        active={activeGroup}
        onActive={setActiveGroup}
      />

      <SessionKpis report={report} />

      {report.mca?.auto_mode && (
        <Block title="Auto mode" note={autoModeNote(report.mca.auto_mode, report.total, report.unit)}>
          <AutoModeList auto={report.mca.auto_mode} />
        </Block>
      )}

      {report.mca && hasStops(report.mca) && (
        <Block title="Stops" note={`${report.mca.stops?.length ?? 0} of ${plural(report.mca.tasks ?? 0, "task")}`}>
          <StopList mca={report.mca} />
        </Block>
      )}

      <Block title="Cost split">
        <CostBreakdown
          parts={parts}
          reasoning={reasoning}
          total={report.total}
          neverCalledCost={tools.never_called_cost}
          compact
        />
      </Block>

      {first && Object.keys(first.by_part).length > 0 && (
        <Block title="First request" note={`${first.tokens.toLocaleString("en-US")} tok`}>
          <FirstRequestList request={first} />
        </Block>
      )}

      {(tools.by_tool.length > 0 || (tools.never_called?.length ?? 0) > 0) && (
        <Block title="Tools">
          {/* Another session starts with its list closed. */}
          <SessionToolList key={report.path} tools={tools} />
        </Block>
      )}

      {outputs.length > 0 && (
        <Block title="Costliest outputs">
          <OutputList outputs={outputs} />
        </Block>
      )}

      <RepeatedCalls subagents={report.subagents} />

      {report.notes.length > 0 && (
        <div className="modal-notes">
          {report.notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </div>
      )}
    </Inspector>
  );
}

function FirstRequestList({ request }: { request: FirstRequest }) {
  const parts = Object.entries(request.by_part).sort((a, b) => b[1] - a[1]);
  return (
    <div className="mini-list">
      {parts.map(([part, tokens]) => {
        const share = request.tokens > 0 ? tokens / request.tokens : 0;
        return (
          <div key={part} className="mini-row">
            <span className="mono-main">{part.replace(/_/g, " ")}</span>
            <span className="bar-track" aria-hidden="true">
              <span className="bar-fill neutral" style={{ width: `${Math.max(1.5, share * 100)}%` }} />
            </span>
            <span className="mono-dim right">{Math.round(tokens).toLocaleString("en-US")}</span>
            <span className="mono-dim right">{percent(share)}</span>
          </div>
        );
      })}
    </div>
  );
}

function OutputList({ outputs }: { outputs: CostliestOutput[] }) {
  return (
    <div className="mini-list">
      {outputs.map((o, i) => (
        <div key={i} className="mini-row output-mini-row">
          <span className="output-label" title={o.label}>
            <b>{toolLabel(o.tool)}</b> {o.label}
          </span>
          <span className="mono-dim right">{shortNumber(o.tokens)} tok</span>
          <span className="mono-dim right">{Math.round(o.sends)}×</span>
          <span className="mono-strong right">{dollars(o.cost)}</span>
        </div>
      ))}
    </div>
  );
}
