import { ModelCell } from "../components/ModelName";
import { SplitBar } from "../components/SplitBar";
import { dollars, fullDate, projectShort, shortId } from "../lib/format";
import { harnessColor } from "../lib/harnesses";
import type { SessionListRow } from "../types";

interface SessionsTableProps {
  rows: SessionListRow[];
  showHarnessCol: boolean;
  onOpen: (path: string) => void;
}

export function SessionsTable({ rows, showHarnessCol, onOpen }: SessionsTableProps) {
  return (
    <div className={`tk-table sessions-table${showHarnessCol ? " with-harness" : ""}`}>
      <div className="tk-thead">
        {showHarnessCol && <span>Harness</span>}
        <span>Date</span>
        <span>Project</span>
        <span>Model</span>
        <span className="right">Calls</span>
        <span>Split</span>
        <span className="right">Cost</span>
        <span />
      </div>

      <ol className="tk-rows">
        {rows.map((row) => (
          <li key={row.path}>
            <button type="button" className="mrow session-row" onClick={() => onOpen(row.path)}>
              {showHarnessCol && (
                <span className="s-harness">
                  <span className="dot-brand" style={{ background: harnessColor(row.harness) }} aria-hidden="true" />
                  <span>{row.harness}</span>
                </span>
              )}
              <span className="s-date mono-dim">{fullDate(row.started)}</span>
              <Project row={row} />
              <span className="s-model mono-dim">
                <ModelCell uses={row.model_uses} />
              </span>
              <span className="s-calls mono-dim right">{row.calls.toLocaleString("en-US")}</span>
              <span className="s-split" aria-hidden="true">
                <SplitBar groups={row.groups} total={row.total} minShare={0.015} />
              </span>
              <span className="s-cost mono-strong right">{dollars(row.total)}</span>
              <span className="s-arrow" aria-hidden="true">→</span>
            </button>
          </li>
        ))}
      </ol>

      {rows.length === 0 && <div className="empty-state">No matching sessions.</div>}
    </div>
  );
}

/** The session's folder. In a narrow column the path before it is left out. */
function Project({ row }: { row: SessionListRow }) {
  const path = row.cwd ? projectShort(row.cwd, 34) : shortId(row.session);
  const start = path.lastIndexOf("/") + 1;
  return (
    <span className="s-project" title={row.cwd || row.session}>
      <span>{path.slice(0, start)}</span>
      <span className="s-folder">{path.slice(start)}</span>
    </span>
  );
}
