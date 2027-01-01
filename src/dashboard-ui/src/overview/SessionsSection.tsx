import { useMemo, useState } from "react";
import { Dropdown } from "../components/Dropdown";
import { SegmentedSwitch } from "../components/SegmentedSwitch";
import { SessionInspector } from "../inspector/SessionInspector";
import type { SessionListRow, SessionReportData } from "../types";
import { Pager } from "./Pager";
import { SessionsTable } from "./SessionsTable";
import { useSessionFilters } from "./useSessionFilters";

interface SessionsSectionProps {
  rows: SessionListRow[];
  extra?: SessionListRow[];
  reports: Record<string, SessionReportData>;
  showHarnessCol: boolean;
}

const PAGE_SIZE = 15;
const EMPTY: SessionListRow[] = [];
const categories = [
  ["main", "Main"], ["fork", "Forks"], ["subagent", "Subagents"],
  ["worker", "Agent workers"], ["experiment", "Experiments"], ["other", "Other launches"],
] as const;

/** Every session, with its filters, pages and the inspector that a row opens. */
export function SessionsSection({ rows, extra = EMPTY, reports, showHarnessCol }: SessionsSectionProps) {
  const simulated = extra.filter((r) => r.mca?.excluded === "simulated");
  const [scope, setScope] = useState(rows.length ? "priced" : simulated.length ? "simulated" : "excluded");
  const inventory = useMemo(() => [...rows.filter((r) => r.mca), ...extra], [rows, extra]);
  const excluded = extra.filter((r) => r.mca?.excluded && r.mca.excluded !== "simulated");
  const children = extra.length - excluded.length - simulated.length;
  const stopped = inventory.filter((r) => r.mca?.stops?.length).length;
  const views = [
    { value: "priced", label: "In cost totals", meta: String(rows.length) },
    ...(showHarnessCol ? [{ value: "mca", label: "MCA in cost totals", meta: String(inventory.length - extra.length) }] : []),
    { value: "all", label: "All MCA transcripts", meta: String(inventory.length) },
    ...(stopped > 0 ? [{ value: "stopped", label: "With stops", meta: String(stopped) }] : []),
    ...categories.map(([value, label]) => ({
      value, label, meta: String(inventory.filter((r) => r.mca?.category === value).length),
    })),
    { value: "lineage", label: "Any fork origin", meta: String(inventory.filter((r) => r.mca?.forked_from).length) },
    ...(simulated.length ? [{ value: "simulated", label: "Simulated", meta: String(simulated.length) }] : []),
    { value: "excluded", label: "Excluded", meta: String(excluded.length) },
  ];
  const scoped = useMemo(() => {
    if (scope === "priced") return rows;
    if (scope === "mca") return rows.filter((r) => r.mca);
    if (scope === "all") return inventory;
    if (scope === "simulated") return extra.filter((r) => r.mca?.excluded === "simulated");
    if (scope === "excluded") return extra.filter((r) => r.mca?.excluded && r.mca.excluded !== "simulated");
    if (scope === "stopped") return inventory.filter((r) => r.mca?.stops?.length);
    if (scope === "lineage") return inventory.filter((r) => r.mca?.forked_from);
    return inventory.filter((r) => r.mca?.category === scope);
  }, [rows, extra, inventory, scope]);
  const list = useSessionFilters(scoped, PAGE_SIZE);
  const [openPath, setOpenPath] = useState<string | null>(null);

  const { filtered } = list;
  const inspectable = useMemo(() => filtered.filter((r) => !r.mca?.excluded), [filtered]);
  const openIndex = openPath ? inspectable.findIndex((r) => (r.path + r.session) === openPath) : -1;
  const openReport = openIndex >= 0 ? reports[inspectable[openIndex]!.path] : undefined;
  const openAt = (index: number) => {
    const row = inspectable[index];
    if (row) setOpenPath(row.path + row.session);
  };

  return (
    <section id="sessions" className="section" aria-labelledby="sessions-title">
      <div className="sec-head">
        <h2 id="sessions-title" className="sec-title">
          Sessions <span className="sec-sub">{filtered.length.toLocaleString("en-US")}</span>
        </h2>

        <div className="sessions-controls">
          {inventory.length > 0 && (
            <Dropdown align="left" label="Session category" value={scope} options={views} onChange={setScope} />
          )}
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

      {inventory.length > 0 && (
        <div className="mca-counts">
          <button onClick={() => setScope("all")}>{inventory.length} MCA transcripts</button>
          <button onClick={() => setScope(showHarnessCol ? "mca" : "priced")}>{inventory.length - extra.length} MCA in cost totals</button>
          <button onClick={() => setScope("subagent")}>{children} subagents included in parents</button>
          {simulated.length > 0 && (
            <button onClick={() => setScope("simulated")}>{simulated.length} simulated</button>
          )}
          {stopped > 0 && <button onClick={() => setScope("stopped")}>{stopped} with stops</button>}
          <button onClick={() => setScope("excluded")}>{excluded.length} excluded</button>
        </div>
      )}
      <SessionsTable rows={list.pageRows} pageSize={PAGE_SIZE} showHarnessCol={showHarnessCol} onOpen={setOpenPath} />
      <Pager page={list.page} pageSize={PAGE_SIZE} count={filtered.length} onPage={list.setPage} />

      {openReport && (
        <SessionInspector
          report={openReport}
          index={openIndex}
          totalCount={inspectable.length}
          onClose={() => setOpenPath(null)}
          onPrev={() => openAt(openIndex - 1)}
          onNext={() => openAt(openIndex + 1)}
        />
      )}
    </section>
  );
}
