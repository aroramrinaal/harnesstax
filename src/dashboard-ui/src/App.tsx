import { useMemo } from "react";
import { harnessId } from "./format";
import type { DashboardPayload, HarnessChoice } from "./types";
import { CostSection } from "./components/CostSection";
import { Footer } from "./components/Footer";
import { HeroSection } from "./components/HeroSection";
import { SessionsSection } from "./components/SessionsSection";
import { SubagentsSection } from "./components/SubagentsSection";
import { TimelineChart } from "./components/TimelineChart";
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
        sum,
      })),
    [data.summary.harnesses],
  );

  const every: HarnessChoice[] = useMemo(
    () => [
      { key: "all", name: "All harnesses", sum: data.summary.all },
      ...(harnesses.length > 1 ? harnesses : []),
    ],
    [data.summary.all, harnesses],
  );

  return (
    <>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
        <defs>
          <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect className="hatch-bg" width="5" height="5" />
            <rect className="hatch-line" width="1.5" height="5" />
          </pattern>
        </defs>
      </svg>

      <header>
        <div className="top">
          <h1>HarnessTax</h1>
          <span className="badge">Local Token Accountant</span>
        </div>
      </header>

      <main>
        <HeroSection where={data.where} all={data.summary.all} notes={data.notes} />
        <CostSection choices={every} />
        <TimelineChart choices={every} allDays={data.summary.all.days} />
        <SessionsSection rows={data.summary.all.sessions_list} reports={data.reports} choices={every} />
        <ToolsSection harnesses={harnesses} />
        <SubagentsSection harnesses={harnesses} />
      </main>

      <Footer made={data.made} />
    </>
  );
}
