import { useMemo, useState } from "react";
import { dollars, harnessId, projectShort, shortDate } from "../format";
import { GROUPS, type HarnessChoice, type SessionListRow, type SessionReportData } from "../types";
import { SectionHead } from "./SectionHead";
import { SessionReport } from "./SessionReport";

interface SessionsSectionProps {
  rows: SessionListRow[];
  reports: Record<string, SessionReportData>;
  choices: HarnessChoice[];
}

const PAGE_SIZE = 10;

export function SessionsSection({ rows, reports, choices }: SessionsSectionProps) {
  const [harness, setHarness] = useState("all");
  const [sortBy, setSortBy] = useState<"cost" | "date">("cost");
  const [query, setQuery] = useState("");
  const [pageNo, setPageNo] = useState(0);
  const [openPaths, setOpenPaths] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (harness !== "all" && harnessId(r.harness) !== harness) return false;
      if (!q) return true;
      return (
        r.cwd.toLowerCase().includes(q) ||
        r.session.toLowerCase().includes(q) ||
        r.harness.toLowerCase().includes(q) ||
        r.models.some((m) => m.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) =>
      sortBy === "cost" ? b.total - a.total : b.started.localeCompare(a.started),
    );
  }, [rows, harness, sortBy, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(pageNo, totalPages - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const showHarnessCol = choices.length > 1 && harness === "all";

  const toggleOpen = (path: string) => {
    setOpenPaths((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  return (
    <section id="sessions" aria-labelledby="sessions-title">
      <SectionHead
        id="sessions"
        title={sortBy === "cost" ? "Most expensive sessions" : "Newest sessions"}
        choices={choices}
        selected={harness}
        onSelect={(k) => { setHarness(k); setPageNo(0); }}
      />

      <div className="list-head">
        <span>Click a session to open its full report.</span>
        <div className="controls-right">
          <input
            type="search"
            className="search-input"
            placeholder="Filter folder, model, or ID…"
            aria-label="Filter sessions"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPageNo(0); }}
          />
          <span className="sort">
            <button
              type="button"
              aria-pressed={sortBy === "cost"}
              onClick={() => { setSortBy("cost"); setPageNo(0); }}
            >
              Cost
            </button>
            <button
              type="button"
              aria-pressed={sortBy === "date"}
              onClick={() => { setSortBy("date"); setPageNo(0); }}
            >
              Date
            </button>
          </span>
        </div>
      </div>

      <div className={`sessions${showHarnessCol ? " with-harness" : ""}`}>
        <div className="srow shead">
          <span />
          {showHarnessCol && <span className="harness">Harness</span>}
          <span className="date">Date</span>
          <span className="project">Project</span>
          <span className="model">Model</span>
          <span className="calls">Calls</span>
          <span className="split">Split</span>
          <span className="cost">Cost</span>
        </div>

        {pageRows.map((row) => {
          const isOpen = Boolean(openPaths[row.path]);
          const rep = reports[row.path];
          return (
            <div key={row.path} className="session-item">
              <button
                type="button"
                className="srow session-trigger"
                aria-expanded={isOpen}
                onClick={() => toggleOpen(row.path)}
              >
                <span className={`chev${isOpen ? " open" : ""}`} aria-hidden="true">▸</span>
                {showHarnessCol && <span className="harness">{row.harness}</span>}
                <span className="date">{shortDate(row.started)}</span>
                <span className="project" title={row.cwd}>{projectShort(row.cwd)}</span>
                <span className="model" title={row.models.join(", ")}>{row.models[0] ?? "–"}</span>
                <span className="calls">{row.calls.toLocaleString("en-US")}</span>
                <span className="thin" aria-hidden="true">
                  {row.total > 0 && GROUPS.map((g) => {
                    const v = row.groups[g.key] ?? 0;
                    if (v / row.total < 0.015) return null;
                    return <i key={g.key} className={g.key} style={{ flex: `${v} 1 0px` }} />;
                  })}
                </span>
                <span className="cost"><b>{dollars(row.total)}</b></span>
              </button>
              {isOpen && rep && <SessionReport report={rep} />}
            </div>
          );
        })}
      </div>

      {filtered.length > PAGE_SIZE && (
        <nav className="pager" aria-label="Pages of sessions">
          <span>
            Showing {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, filtered.length)} of {filtered.length}
          </span>
          <div className="pages">
            <button type="button" disabled={safePage === 0} onClick={() => setPageNo(safePage - 1)}>Prev</button>
            {Array.from({ length: totalPages }, (_, i) => i)
              .filter((i) => i === 0 || i === totalPages - 1 || Math.abs(i - safePage) <= 1)
              .map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-current={i === safePage ? "page" : undefined}
                  onClick={() => setPageNo(i)}
                >
                  {i + 1}
                </button>
              ))}
            <button type="button" disabled={safePage >= totalPages - 1} onClick={() => setPageNo(safePage + 1)}>Next</button>
          </div>
        </nav>
      )}
    </section>
  );
}
