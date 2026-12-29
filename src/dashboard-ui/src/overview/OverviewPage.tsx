import { useMemo, useState } from "react";
import { CostBreakdown } from "../components/CostBreakdown";
import { Notes } from "../components/Notes";
import { Page } from "../components/Page";
import type { DockSection } from "../components/SectionDock";
import type { GroupKey, OverviewPayload } from "../types";
import { HarnessPicker } from "./HarnessPicker";
import { HeroOverview } from "./HeroOverview";
import { SessionsSection } from "./SessionsSection";
import { SubagentsSection } from "./SubagentsSection";
import { TimelineSection } from "./TimelineSection";
import { ToolsSection } from "./ToolsSection";
import { useHarnessChoice } from "./useHarnessChoice";

/** Every session's cost, for all harnesses or the one picked in the top bar. */
export function OverviewPage({ data }: { data: OverviewPayload }) {
  const { harnesses, choices, active, select } = useHarnessChoice(data.summary);
  const [activeGroup, setActiveGroup] = useState<GroupKey | null>(null);
  const sum = active.sum;

  const sections = useMemo<DockSection[]>(
    () => [
      { id: "overview", label: "Cost" },
      ...(Object.keys(sum.days).length > 0 ? [{ id: "timeline", label: "Time" }] : []),
      { id: "sessions", label: "Sessions" },
      ...(sum.tools.length > 0 ? [{ id: "tools", label: "Tools" }] : []),
      ...(sum.subagents.started > 0 ? [{ id: "subagents", label: "Agents" }] : []),
    ],
    [sum.days, sum.tools.length, sum.subagents.started],
  );

  const selectHarness = (key: string) => {
    setActiveGroup(null);
    select(key);
  };

  return (
    <Page
      sections={sections}
      bar={<HarnessPicker choices={choices} active={active} onSelect={selectHarness} />}
    >
      <HeroOverview
        active={active}
        harnesses={harnesses}
        activeGroup={activeGroup}
        onHoverGroup={setActiveGroup}
        onSelectHarness={selectHarness}
      />

      {sum.sessions > 0 && (
        <section id="breakdown" className="section" aria-labelledby="breakdown-title">
          <div className="sec-head">
            <h2 id="breakdown-title" className="sec-title">Where the cost goes</h2>
          </div>
          <CostBreakdown
            parts={sum.parts}
            reasoning={sum.reasoning}
            total={sum.total}
            neverCalledCost={sum.never_called_cost}
            activeGroup={activeGroup}
            onHoverGroup={setActiveGroup}
          />
        </section>
      )}

      <TimelineSection days={sum.days} />

      <SessionsSection
        key={active.key}
        extra={sum.mca_extra}
        rows={sum.sessions_list}
        reports={data.reports}
        showHarnessCol={active.key === "all" && harnesses.length > 1}
      />

      <ToolsSection tools={sum.tools} total={sum.total} neverCalledCost={sum.never_called_cost} />

      <SubagentsSection subagents={sum.subagents} totalSessions={sum.sessions} totalCost={sum.total} />

      <Notes made={data.made} notes={data.notes} notesTerm="Left out" />
    </Page>
  );
}
