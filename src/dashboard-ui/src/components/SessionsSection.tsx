import { useEffect, useMemo, useState } from "react";
import { dollars, fullDate, modelShort, projectShort, shortId } from "../format";
import { providerInfo } from "../logos";
import { GROUPS, harnessColor, type ModelUse, type SessionListRow, type SessionReportData } from "../types";
import { Dropdown } from "./Dropdown";
import { ModelCell, ModelName, modelTitle } from "./ModelName";
import { SegmentedSwitch } from "./SegmentedSwitch";
import { SessionModal } from "./SessionModal";

interface SessionsSectionProps {
  rows: SessionListRow[];
  reports: Record<string, SessionReportData>;
  showHarnessCol: boolean;
}

const PAGE_SIZE = 15;

/** What the model filter picks: one model from one provider. */
const useKey = (use: ModelUse) => `${use.provider} ${use.model}`;

function pageWindow(current: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i);
  if (current < 4) return [0, 1, 2, 3, 4, null, total - 1];
  if (current > total - 5) return [0, null, total - 5, total - 4, total - 3, total - 2, total - 1];
  return [0, null, current - 1, current, current + 1, null, total - 1];
}

export function SessionsSection({ rows, reports, showHarnessCol }: SessionsSectionProps) {
  const [sortBy, setSortBy] = useState<"cost" | "date">("cost");
  const [modelFilter, setModelFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [pageNo, setPageNo] = useState(0);
  const [openPath, setOpenPath] = useState<string | null>(null);

  const modelOptions = useMemo(() => {
    const found = new Map<string, { use: ModelUse; sessions: number }>();
    for (const r of rows) {
      for (const use of r.model_uses) {
        const entry = found.get(useKey(use)) ?? { use, sessions: 0 };
        entry.sessions += 1;
        found.set(useKey(use), entry);
      }
    }
    const sorted = [...found.entries()].sort(
      ([, a], [, b]) => b.sessions - a.sessions || modelShort(a.use.model).localeCompare(modelShort(b.use.model)),
    );
    return [
      { value: "all", label: "All models", meta: `${rows.length}` },
      ...sorted.map(([key, { use, sessions }]) => ({
        value: key,
        label: use.provider ? `${modelShort(use.model)} via ${providerInfo(use.provider).name}` : modelShort(use.model),
        content: <ModelName use={use} />,
        meta: `${sessions}`,
      })),
    ];
  }, [rows]);

  // Reset filters cleanly if global harness switches and current model is absent
  useEffect(() => {
    if (modelFilter !== "all" && !modelOptions.some((o) => o.value === modelFilter)) {
      setModelFilter("all");
    }
    setPageNo(0);
  }, [rows, modelFilter, modelOptions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (modelFilter !== "all" && !r.model_uses.some((use) => useKey(use) === modelFilter)) return false;
      if (!q) return true;
      return (
        r.cwd.toLowerCase().includes(q) ||
        r.session.toLowerCase().includes(q) ||
        r.harness.toLowerCase().includes(q) ||
        r.model_uses.some((use) => modelTitle(use).toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) =>
      sortBy === "cost" ? b.total - a.total : b.started.localeCompare(a.started),
    );
  }, [rows, modelFilter, sortBy, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(pageNo, totalPages - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const openIndex = openPath ? filtered.findIndex((r) => r.path === openPath) : -1;
  const openReport = openIndex >= 0 ? reports[filtered[openIndex]!.path] ?? null : null;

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
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPageNo(0);
            }}
          />
          {modelOptions.length > 2 && (
            <Dropdown
              label="Model"
              value={modelFilter}
              options={modelOptions}
              onChange={(next) => {
                setModelFilter(next);
                setPageNo(0);
              }}
            />
          )}
          <SegmentedSwitch
            label="Sort sessions"
            value={sortBy}
            onChange={(next) => {
              setSortBy(next);
              setPageNo(0);
            }}
            options={[
              { value: "cost", label: "Cost" },
              { value: "date", label: "Date" },
            ]}
          />
        </div>
      </div>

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
          {pageRows.map((row) => (
            <li key={row.path}>
              <button
                type="button"
                className="mrow session-row"
                onClick={() => setOpenPath(row.path)}
              >
                {showHarnessCol && (
                  <span className="s-harness">
                    <span className="dot-brand" style={{ background: harnessColor(row.harness) }} aria-hidden="true" />
                    <span>{row.harness}</span>
                  </span>
                )}
                <span className="s-date mono-dim">{fullDate(row.started)}</span>
                <span className="s-project truncate" title={row.cwd || row.session}>
                  {row.cwd ? projectShort(row.cwd, 34) : shortId(row.session)}
                </span>
                <span className="s-model mono-dim">
                  <ModelCell uses={row.model_uses} />
                </span>
                <span className="s-calls mono-dim right">{row.calls.toLocaleString("en-US")}</span>
                <span className="s-split" aria-hidden="true">
                  {row.total > 0 &&
                    GROUPS.map((g) => {
                      const v = row.groups[g.key] ?? 0;
                      if (v / row.total < 0.015) return null;
                      return <i key={g.key} className={g.key} style={{ flexGrow: (v / row.total) * 100, flexBasis: 0 }} />;
                    })}
                </span>
                <span className="s-cost mono-strong right">{dollars(row.total)}</span>
                <span className="s-arrow" aria-hidden="true">→</span>
              </button>
            </li>
          ))}
        </ol>

        {pageRows.length === 0 && (
          <div className="empty-state">No matching sessions.</div>
        )}
      </div>

      {filtered.length > PAGE_SIZE && (
        <nav className="pager" aria-label="Session pages">
          <span className="mono-dim">
            {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString("en-US")}
          </span>
          <div className="pages">
            <button type="button" disabled={safePage === 0} onClick={() => setPageNo(safePage - 1)}>
              ←
            </button>
            {pageWindow(safePage, totalPages).map((p, i) =>
              p === null ? (
                <span key={`gap-${i}`} className="page-gap" aria-hidden="true">…</span>
              ) : (
                <button
                  key={p}
                  type="button"
                  aria-current={p === safePage ? "page" : undefined}
                  onClick={() => setPageNo(p)}
                >
                  {p + 1}
                </button>
              ),
            )}
            <button type="button" disabled={safePage >= totalPages - 1} onClick={() => setPageNo(safePage + 1)}>
              →
            </button>
          </div>
        </nav>
      )}

      {openReport && openIndex >= 0 && (
        <SessionModal
          report={openReport}
          index={openIndex}
          totalCount={filtered.length}
          onClose={() => setOpenPath(null)}
          onPrev={() => {
            if (openIndex > 0) setOpenPath(filtered[openIndex - 1]!.path);
          }}
          onNext={() => {
            if (openIndex < filtered.length - 1) setOpenPath(filtered[openIndex + 1]!.path);
          }}
        />
      )}
    </section>
  );
}
