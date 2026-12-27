import { useMemo, useState } from "react";
import { harnessId } from "./format";
import { harnessColor, type DashboardPayload, type HarnessChoice } from "./types";
import { CostBreakdown } from "./components/CostBreakdown";
import { Footer } from "./components/Footer";
import { HeroBand } from "./components/HeroBand";
import { NotesSection } from "./components/NotesSection";
import { SectionDock, type DockSection } from "./components/SectionDock";
import { SessionsSection } from "./components/SessionsSection";
import { SubagentsSection } from "./components/SubagentsSection";
import { TimelineSection } from "./components/TimelineSection";
import { ToolsSection } from "./components/ToolsSection";

interface AppProps {
  data: DashboardPayload;
}

export function App({ data }: AppProps) {
  const harnesses: HarnessChoice[] = useMemo(
    () =>
      Object.entries(data.summary.harnesses).map(([name, sum]) => ({
        key: harnessId(name),
        name,
        color: harnessColor(name),
        sum,
      })),
    [data.summary.harnesses],
  );

  const choices: HarnessChoice[] = useMemo(
    () =>
      harnesses.length > 1
        ? [{ key: "all", name: "All harnesses", color: "#e6edf3", sum: data.summary.all }, ...harnesses]
        : harnesses.length === 1
          ? [harnesses[0]!]
          : [{ key: "all", name: "All harnesses", color: "#e6edf3", sum: data.summary.all }],
    [data.summary.all, harnesses],
  );

  const [selectedKey, setSelectedKey] = useState<string>(choices[0]?.key ?? "all");
  const active = choices.find((c) => c.key === selectedKey) ?? choices[0]!;
  const sum = active.sum;

  const dockSections = useMemo<DockSection[]>(() => {
    const secs: DockSection[] = [
      { id: "overview", label: "Cost" },
      ...(Object.keys(sum.days).length > 0 ? [{ id: "timeline", label: "Time" }] : []),
      { id: "sessions", label: "Sessions" },
      ...(sum.tools.length > 0 ? [{ id: "tools", label: "Tools" }] : []),
      ...(sum.subagents.started > 0 ? [{ id: "subagents", label: "Agents" }] : []),
    ];
    return secs;
  }, [sum.days, sum.tools.length, sum.subagents.started]);

  return (
    <div className="page">
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
        <defs>
          <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect className="hatch-bg" width="5" height="5" />
            <rect className="hatch-line" width="1.5" height="5" />
          </pattern>
        </defs>
      </svg>

      <header className="topbar">
        <h1>HarnessTax</h1>
      </header>

      <SectionDock sections={dockSections} revealAfter="hero-total" />

      <main className="wrap">
        <HeroBand
          active={active}
          choices={choices}
          harnesses={harnesses}
          onSelectHarness={setSelectedKey}
        />

        <section id="breakdown" className="section" aria-labelledby="breakdown-title">
          <div className="sec-head">
            <h2 id="breakdown-title" className="sec-title">Where the cost goes</h2>
          </div>
          <CostBreakdown
            parts={sum.parts}
            reasoning={sum.reasoning}
            total={sum.total}
            neverCalledCost={sum.never_called_cost}
          />
        </section>

        <TimelineSection days={sum.days} />

        <SessionsSection
          rows={sum.sessions_list}
          reports={data.reports}
          showHarnessCol={active.key === "all" && harnesses.length > 1}
        />

        <ToolsSection
          tools={sum.tools}
          total={sum.total}
          neverCalledCost={sum.never_called_cost}
        />

        <SubagentsSection
          subagents={sum.subagents}
          totalSessions={sum.sessions}
          totalCost={sum.total}
        />

        <NotesSection notes={data.notes} />

        <Footer made={data.made} />
      </main>
    </div>
  );
}
