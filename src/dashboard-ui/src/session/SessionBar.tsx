import { HarnessMark } from "../components/HarnessMark";
import { fullDate, shortId } from "../lib/format";
import type { SessionReportData } from "../types";

interface SessionBarProps {
  report: SessionReportData;
  live: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

/** Which session this is, and on a live page the button that reads its log again. */
export function SessionBar({ report, live, refreshing, onRefresh }: SessionBarProps) {
  return (
    <div className="session-top-meta">
      <span className="single-tag">
        <HarnessMark name={report.harness} />
        <span>{report.harness}</span>
      </span>
      <span className="single-tag">{shortId(report.session)}</span>
      {report.started && <span className="single-tag dim">{fullDate(report.started)}</span>}
      {live && (
        <button
          type="button"
          className="live-refresh-btn"
          onClick={onRefresh}
          disabled={refreshing}
          title="Re-read active session log (R)"
        >
          <span className="dot-live" aria-hidden="true" />
          <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
        </button>
      )}
    </div>
  );
}
