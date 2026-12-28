import { OverviewPage } from "./overview/OverviewPage";
import { SessionPage } from "./session/SessionPage";
import type { DashboardPayload } from "./types";

export function App({ data }: { data: DashboardPayload }) {
  if (data.mode === "session") {
    return <SessionPage report={data.report} made={data.made} live={data.live} />;
  }
  return <OverviewPage data={data} />;
}
