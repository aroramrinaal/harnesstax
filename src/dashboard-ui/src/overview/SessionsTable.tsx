import { useState } from "react";
import { HarnessMark } from "../components/HarnessMark";
import { ModelCell } from "../components/ModelName";
import { SplitBar } from "../components/SplitBar";
import { dollars, fullDate, projectShort, shortId } from "../lib/format";
import { endingLabel } from "../lib/stops";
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
          <button key={row.path} type="button" className="mrow session-row" disabled={!!row.mca?.excluded} onClick={() => onOpen(row.path + row.session)}>
            {showHarnessCol && (
              <span className="s-harness" title={row.harness}>
                <HarnessMark name={row.harness} />
                <span className="s-harness-name">{row.harness}</span>
              </span>
            )}
            <span className="s-date mono-dim">{fullDate(row.started)}</span>
            <div className="session-project">
              <Project row={row} />
              {row.mca && (
                <small title={[row.session, row.mca.parent_session, row.mca.forked_from].filter(Boolean).join(" · ")}>
                  {row.mca.category}
                  {!row.mca.excluded && endingLabel(row.mca) && (
                    <> · <span className="stop-tag">{endingLabel(row.mca)}</span></>
                  )}
                  {row.mca.forked_from && row.mca.category !== "fork" && " · fork"}
                  {row.mca.nested && " · opens parent"}
                  {!!row.mca.simulated_calls && !row.mca.excluded && ` · ${row.mca.simulated_calls} simulated calls excluded`}
                  {!!row.mca.simulation_markers?.length && <> · {row.mca.simulation_markers.join(", ")}</>}
                  {row.mca.excluded && (
                    <>
                      {" · "}{row.mca.excluded} · {row.mca.attempts} attempt{row.mca.attempts === 1 ? "" : "s"}
                      <br />
                      {endingLabel(row.mca) ?? row.mca.status?.replaceAll("_", " ")}
                      {row.mca.finish === "tool_calls" && " after tool call"}
                      {row.mca.finish === "interrupted" && " during response"}
                      <br />
                      {row.session}
                    </>
                  )}
                </small>
              )}
            </div>
            <span className="s-model mono-dim">
              <ModelCell uses={row.model_uses} />
            </span>
            <span className="s-calls mono-dim right">{row.calls.toLocaleString("en-US")}</span>
            <span className="s-split" aria-hidden="true">
              {!row.mca?.excluded && <SplitBar groups={row.groups} total={row.total} minShare={0.015} />}
            </span>
            <span className="s-cost mono-strong right">{!row.calls || row.mca?.excluded ? "—" : dollars(row.total)}</span>
            <span className="s-arrow" aria-hidden="true">{!row.mca?.excluded && "→"}</span>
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
