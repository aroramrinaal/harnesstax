import { useMemo, useState } from "react";
import { AutoModeList, autoModeNote } from "../components/AutoModeList";
import { CostBreakdown } from "../components/CostBreakdown";
import { Notes } from "../components/Notes";
import { Page } from "../components/Page";
import type { DockSection } from "../components/SectionDock";
import { StopList, hasStops } from "../components/StopList";
import { useLiveReport } from "../hooks/useLiveReport";
import { SubagentInspector } from "../inspector/SubagentInspector";
import { sumParts } from "../lib/costs";
import { plural } from "../lib/format";
import type { GroupKey, SessionReportData } from "../types";
import { AgentsSection } from "./AgentsSection";
import { CostliestOutputs } from "./CostliestOutputs";
import { FirstRequestSplit } from "./FirstRequestSplit";
import { Masthead } from "./Masthead";
import { SessionBar } from "./SessionBar";
import { SessionTools } from "./SessionTools";

interface SessionPageProps {
  report: SessionReportData;
  made: string;
  live?: boolean;
}

/** One session on a page of its own. */
export function SessionPage({ report: initialReport, made: initialMade, live = false }: SessionPageProps) {
  const { report, made, refreshing, refresh } = useLiveReport(initialReport, initialMade, live);
  const [activeGroup, setActiveGroup] = useState<GroupKey | null>(null);
  const [openRun, setOpenRun] = useState<number | null>(null);

  const sums = useMemo(() => sumParts(report.parts), [report.parts]);
  const outputs = useMemo(
    () => report.tools.costliest_outputs.filter((o) => o.cost > 0),
    [report.tools.costliest_outputs],
  );
  const first = report.first_request;
  const hasFirstParts = first !== null && Object.values(first.by_part).some((tokens) => tokens > 0);
  const hasTools = report.tools.by_tool.length + (report.tools.never_called?.length ?? 0) > 0;
  const hasSubagents = report.subagents.started > 0;
  const showStops = hasStops(report.mca);
  const auto = report.mca?.auto_mode;

  const sections = useMemo<DockSection[]>(
    () => [
      { id: "overview", label: "Autopsy" },
      { id: "anatomy", label: "Split" },
      ...(hasTools ? [{ id: "tools", label: "Tools" }] : []),
      ...(outputs.length > 0 ? [{ id: "outputs", label: "Outputs" }] : []),
      ...(hasSubagents ? [{ id: "subagents", label: "Agents" }] : []),
      ...(auto ? [{ id: "auto-mode", label: "Auto mode" }] : []),
      ...(showStops ? [{ id: "stops", label: "Stops" }] : []),
    ],
    [hasTools, outputs.length, hasSubagents, auto, showStops],
  );

  const runs = report.subagents.runs ?? [];
  const run = openRun !== null ? runs[openRun] : undefined;

  return (
    <Page
      sections={sections}
      bar={<SessionBar report={report} live={live} refreshing={refreshing} onRefresh={() => void refresh()} />}
      overlay={
        run && (
          <SubagentInspector
            run={run}
            index={openRun!}
            totalCount={runs.length}
            sessionTotal={report.total}
            unit={report.unit}
            onClose={() => setOpenRun(null)}
            onPrev={() => setOpenRun(Math.max(0, openRun! - 1))}
            onNext={() => setOpenRun(Math.min(runs.length - 1, openRun! + 1))}
          />
        )
      }
    >
      <Masthead report={report} groups={sums.groups} activeGroup={activeGroup} onActiveGroup={setActiveGroup} />

      <section id="anatomy" className="section" aria-label="Session cost and first request">
        <div className={`dual-grid${hasFirstParts ? "" : " single"}`}>
          <div className="dual-col">
            <div className="sec-head">
              <h2 className="sec-title">Where the cost goes</h2>
            </div>
            <CostBreakdown
              parts={sums.parts}
              reasoning={sums.reasoning}
              total={report.total}
              neverCalledCost={report.tools.never_called_cost}
              compact
              activeGroup={activeGroup}
              onHoverGroup={setActiveGroup}
            />
          </div>
          {hasFirstParts && <FirstRequestSplit request={first} />}
        </div>
      </section>

      {hasTools && <SessionTools tools={report.tools} />}
      {outputs.length > 0 && <CostliestOutputs outputs={outputs} tools={report.tools} />}
      {hasSubagents && <AgentsSection report={report} onOpenRun={setOpenRun} />}
      {auto && (
        <section id="auto-mode" className="section" aria-labelledby="auto-mode-title">
          <div className="sec-head">
            <h2 id="auto-mode-title" className="sec-title">
              Auto mode <span className="sec-sub">{autoModeNote(auto, report.total, report.unit)}</span>
            </h2>
          </div>
          <AutoModeList auto={auto} />
        </section>
      )}
      {report.mca && showStops && (
        <section id="stops" className="section" aria-labelledby="stops-title">
          <div className="sec-head">
            <h2 id="stops-title" className="sec-title">
              Stops{" "}
              <span className="sec-sub">{report.mca.stops?.length ?? 0} of {plural(report.mca.tasks ?? 0, "task")}</span>
            </h2>
          </div>
          <StopList mca={report.mca} />
        </section>
      )}

      <Notes made={made} notes={report.notes} notesTerm="This session" inDollars={report.unit !== "tokens"} />
    </Page>
  );
}
