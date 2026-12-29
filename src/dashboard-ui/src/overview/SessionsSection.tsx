import { useState } from "react";
import { Dropdown } from "../components/Dropdown";
import { SegmentedSwitch } from "../components/SegmentedSwitch";
import { SessionInspector } from "../inspector/SessionInspector";
import type { SessionListRow, SessionReportData } from "../types";
import { Pager } from "./Pager";
import { SessionsTable } from "./SessionsTable";
import { useSessionFilters } from "./useSessionFilters";

interface SessionsSectionProps {
  rows: SessionListRow[];
  reports: Record<string, SessionReportData>;
  showHarnessCol: boolean;
}

const PAGE_SIZE = 15;

/** Every session, with its filters, pages and the inspector that a row opens. */
export function SessionsSection({ rows, reports, showHarnessCol }: SessionsSectionProps) {
  const list = useSessionFilters(rows, PAGE_SIZE);
  const [openPath, setOpenPath] = useState<string | null>(null);

  const { filtered } = list;
  const openIndex = openPath ? filtered.findIndex((r) => r.path === openPath) : -1;
  const openReport = openIndex >= 0 ? reports[filtered[openIndex]!.path] : undefined;
  const openAt = (index: number) => {
    const row = filtered[index];
    if (row) setOpenPath(row.path);
  };

  return (
    <section id="sessions" className="section" aria-labelledby="sessions-title">
      <div className="sec-head">
        <h2 id="sessions-title" className="sec-title">
          Sessions <span className="sec-sub">{filtered.length.toLocaleString("en-US")}</span>
        </h2>

        <div className="sessions-controls">
          <input
            type="search"
            className="search-box"
            placeholder="Filter folder, model, id"
            aria-label="Filter sessions"
            value={list.query}
            onChange={(e) => list.setQuery(e.target.value)}
          />
          {list.modelOptions.length > 2 && (
            <Dropdown label="Model" value={list.model} options={list.modelOptions} onChange={list.setModel} />
          )}
          <SegmentedSwitch
            label="Sort sessions"
            value={list.sortBy}
            onChange={list.setSortBy}
            options={[
              { value: "cost", label: "Cost" },
              { value: "date", label: "Date" },
            ]}
          />
        </div>
      </div>

      <SessionsTable rows={list.pageRows} pageSize={PAGE_SIZE} showHarnessCol={showHarnessCol} onOpen={setOpenPath} />
      <Pager page={list.page} pageSize={PAGE_SIZE} count={filtered.length} onPage={list.setPage} />

      {openReport && (
        <SessionInspector
          report={openReport}
          index={openIndex}
          totalCount={filtered.length}
          onClose={() => setOpenPath(null)}
          onPrev={() => openAt(openIndex - 1)}
          onNext={() => openAt(openIndex + 1)}
        />
      )}
    </section>
  );
}
