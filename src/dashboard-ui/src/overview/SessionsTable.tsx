import { useState } from "react";
import { ModelCell } from "../components/ModelName";
import { SplitBar } from "../components/SplitBar";
import { dollars, fullDate, projectShort, shortId } from "../lib/format";
import { harnessColor } from "../lib/harnesses";
import type { SessionListRow } from "../types";

interface SessionsTableProps {
  rows: SessionListRow[];
  pageSize: number;
  showHarnessCol: boolean;
  onOpen: (path: string) => void;
}

export function SessionsTable({ rows, pageSize, showHarnessCol, onOpen }: SessionsTableProps) {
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

      <ol className="tk-rows folding-rows">
        {Array.from({ length: pageSize }, (_, index) => (
          <SessionSlot key={index} current={rows[index]} showHarnessCol={showHarnessCol} onOpen={onOpen} />
        ))}
      </ol>

      <div className="fold" inert={rows.length > 0}>
        <div><div className="empty-state">No matching sessions.</div></div>
      </div>
    </div>
  );
}

/** Keep just one page of slots. The outgoing row stays visible while its slot closes. */
function SessionSlot({ current, showHarnessCol, onOpen }: Pick<SessionsTableProps, "showHarnessCol" | "onOpen"> & {
  current: SessionListRow | undefined;
}) {
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const row = current ?? last;

  return (
    <li className="fold" inert={!current}>
      <div>
        {row && (
          <button key={row.path} type="button" className="mrow session-row" onClick={() => onOpen(row.path)}>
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
        )}
      </div>
    </li>
  );
}

/** The session's folder. In a narrow column the path before it is left out. */
function Project({ row }: { row: SessionListRow }) {
  const path = row.cwd ? projectShort(row.cwd, 34) : shortId(row.session);
  const start = path.lastIndexOf("/") + 1;
  if (row.project_unavailable) {
    return (
      <span className="s-project" title={`${row.cwd} · Folder unavailable on this host. Session saved.`}>
        <span className="s-folder"><small className="mono-dim">Unavailable · </small>{path.slice(start)}</span>
      </span>
    );
  }
  return (
    <span className="s-project" title={row.cwd || row.session}>
      <span>{path.slice(0, start)}</span>
      <span className="s-folder">{path.slice(start)}</span>
    </span>
  );
}
