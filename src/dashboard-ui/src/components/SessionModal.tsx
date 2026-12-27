import { useEffect, useState } from "react";
import { dollars, fullDate, heroDollars, percent, plural, shortId, shortNumber, toolLabel } from "../format";
import { GROUPS, harnessColor, type GroupKey, type SessionReportData } from "../types";
import { CostBreakdown } from "./CostBreakdown";

interface SessionModalProps {
  report: SessionReportData;
  index: number;
  totalCount: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}

const MODAL_TOOLS_LIMIT = 8;

export function SessionModal({
  report,
  index,
  totalCount,
  onClose,
  onPrev,
  onNext,
}: SessionModalProps) {
  const [showAllTools, setShowAllTools] = useState(false);
  const [hoveredGroup, setHoveredGroup] = useState<GroupKey | null>(null);

  useEffect(() => {
    setShowAllTools(false);
    setHoveredGroup(null);
  }, [report.path]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && index > 0) onPrev();
      else if (e.key === "ArrowRight" && index < totalCount - 1) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [index, totalCount, onClose, onPrev, onNext]);

  const groups: Record<string, number> = {};
  const partsMap: Record<string, number> = {};
  let reasoning = 0;
  for (const p of report.parts) {
    partsMap[p.part] = (partsMap[p.part] ?? 0) + p.cost;
    groups[p.group] = (groups[p.group] ?? 0) + p.cost;
    if (p.reasoning) reasoning += p.reasoning;
  }

  const totalCalls = Object.values(report.roles).reduce((s, r) => s + r.calls, 0);
  const roleParts = Object.entries(report.roles)
    .sort(([a], [b]) => (a === "main" ? -1 : b === "main" ? 1 : a.localeCompare(b)))
    .map(([k, v]) => `${v.calls.toLocaleString("en-US")} ${k === "auxiliary" ? "compaction" : k}`);

  const visibleTools = showAllTools ? report.tools.by_tool : report.tools.by_tool.slice(0, MODAL_TOOLS_LIMIT);
  const hiddenTools = report.tools.by_tool.length - visibleTools.length;
  const maxToolCost = Math.max(
    0.0001,
    report.tools.never_called_cost,
    ...report.tools.by_tool.map((t) => t.cost),
  );

  const firstParts = report.first_request
    ? Object.entries(report.first_request.by_part).sort((a, b) => b[1] - a[1])
    : [];

  const costliest = report.tools.costliest_outputs.filter((o) => o.cost > 0);
  const hColor = harnessColor(report.harness);

  const activeSeg = hoveredGroup
    ? GROUPS.find((g) => g.key === hoveredGroup) ?? null
    : null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-session-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-bar">
          <div className="modal-id">
            <span className="modal-harness">
              <span className="dot-brand" style={{ background: hColor }} aria-hidden="true" />
              <span>{report.harness}</span>
            </span>
            <span className="mono-bright">{shortId(report.session)}</span>
            {report.started && <span className="hero-range">{fullDate(report.started)}</span>}
          </div>

          <div className="modal-nav">
            <span className="modal-count">
              {index + 1} / {totalCount}
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous session"
              disabled={index <= 0}
              onClick={onPrev}
            >
              ←
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next session"
              disabled={index >= totalCount - 1}
              onClick={onNext}
            >
              →
            </button>
            <button
              type="button"
              className="icon-btn close"
              aria-label="Close session inspector"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div className="modal-hero">
            <h3 id="modal-session-title" className="modal-total">
              {heroDollars(report.total)}
            </h3>
            <div className="modal-meta">
              {report.cwd && <span className="modal-path" title={report.cwd}>{report.cwd}</span>}
              {report.models.length > 0 && (
                <div className="model-tags">
                  {report.models.map((m) => (
                    <span key={m} className="tag-mono">{m}</span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Session stacked split bar */}
          <div className="modal-band-wrap" onPointerLeave={() => setHoveredGroup(null)}>
            <div className={`modal-band${hoveredGroup ? " dim" : ""}`}>
              {GROUPS.map((g) => {
                const v = groups[g.key] ?? 0;
                if (v <= 0 || report.total <= 0) return null;
                const share = v / report.total;
                return (
                  <div
                    key={g.key}
                    className={`mseg ${g.key}${hoveredGroup === g.key ? " on" : ""}`}
                    style={{ flexGrow: share * 100, flexBasis: 0 }}
                    onPointerEnter={() => setHoveredGroup(g.key)}
                  >
                    {share >= 0.1 ? percent(share) : ""}
                  </div>
                );
              })}
            </div>
            <div className="readout compact">
              {activeSeg ? (
                <span className="readout-item">
                  <i className={`sw ${activeSeg.key}`} />
                  <strong>{activeSeg.label}</strong>
                  <b>{dollars(groups[activeSeg.key] ?? 0)}</b>
                  <span className="muted">({percent(report.total > 0 ? (groups[activeSeg.key] ?? 0) / report.total : 0)})</span>
                </span>
              ) : (
                <span className="readout-key">
                  {GROUPS.filter((g) => (groups[g.key] ?? 0) > 0).map((g) => (
                    <span key={g.key} className="readout-item">
                      <i className={`sw ${g.key}`} />
                      <span>{g.shortLabel}</span>
                      <b>{percent(report.total > 0 ? (groups[g.key] ?? 0) / report.total : 0)}</b>
                    </span>
                  ))}
                </span>
              )}
            </div>
          </div>

          {/* 6-tile mono KPI grid */}
          <dl className="kpi-grid">
            <div className="kpi-tile">
              <dt>Calls</dt>
              <dd>
                <strong>{totalCalls.toLocaleString("en-US")}</strong>
                {roleParts.length > 0 && <small>{roleParts.join("  ")}</small>}
              </dd>
            </div>
            <div className="kpi-tile">
              <dt>Subagents</dt>
              <dd>
                <strong>{report.subagents.started > 0 ? report.subagents.started : "0"}</strong>
                {report.subagents.started > 0 && (
                  <small>{dollars(report.subagents.cost)} ({percent(report.subagents.share)})</small>
                )}
              </dd>
            </div>
            <div className="kpi-tile">
              <dt>Compactions</dt>
              <dd>
                <strong>{report.compactions.toLocaleString("en-US")}</strong>
              </dd>
            </div>
            <div className="kpi-tile">
              <dt>Tools</dt>
              <dd>
                <strong>{report.tools.calls.toLocaleString("en-US")}</strong>
                <small>
                  {report.tools.by_tool.filter((row) => row.calls > 0).length}
                  {report.tools.count != null ? `/${report.tools.count}` : ""} used
                </small>
              </dd>
            </div>
            <div className="kpi-tile">
              <dt>Crossover</dt>
              <dd>
                <strong>{report.growth?.crossover_call ? `call ${report.growth.crossover_call}` : "—"}</strong>
                {report.growth && <small>{plural(report.growth.calls, "main call")}</small>}
              </dd>
            </div>
            <div className="kpi-tile">
              <dt>Last input</dt>
              <dd>
                <strong>{report.growth ? `${shortNumber(report.growth.last_input)}` : "—"}</strong>
                {report.growth && report.growth.first_input > 0 && (
                  <small>{(report.growth.last_input / report.growth.first_input).toFixed(1)}× first</small>
                )}
              </dd>
            </div>
          </dl>

          {/* Cost breakdown */}
          <div className="modal-block">
            <h4 className="modal-h4">Cost split</h4>
            <CostBreakdown
              parts={partsMap}
              reasoning={reasoning}
              total={report.total}
              neverCalledCost={report.tools.never_called_cost}
              compact
            />
          </div>

          {/* First request */}
          {report.first_request && firstParts.length > 0 && (
            <div className="modal-block">
              <h4 className="modal-h4">
                First request <span className="sec-sub">{report.first_request.tokens.toLocaleString("en-US")} tok</span>
              </h4>
              <div className="mini-list">
                {firstParts.map(([part, tok]) => {
                  const share = report.first_request!.tokens > 0 ? tok / report.first_request!.tokens : 0;
                  return (
                    <div key={part} className="mini-row">
                      <span className="mono-main">{part.replace(/_/g, " ")}</span>
                      <span className="bar-track" aria-hidden="true">
                        <span className="bar-fill neutral" style={{ width: `${Math.max(1.5, share * 100)}%` }} />
                      </span>
                      <span className="mono-dim right">{Math.round(tok).toLocaleString("en-US")}</span>
                      <span className="mono-dim right">{percent(share)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Session tools */}
          {(report.tools.by_tool.length > 0 || (report.tools.never_called && report.tools.never_called.length > 0)) && (
            <div className="modal-block">
              <h4 className="modal-h4">Tools</h4>
              <div className="mini-list tools-mini">
                {visibleTools.map((t) => (
                  <div key={t.name} className="mini-row tool-mini-row">
                    <span className="mono-main truncate" title={t.name}>{toolLabel(t.name)}</span>
                    <span className="bar-track" aria-hidden="true">
                      <span className="bar-stack" style={{ width: `${Math.max(1.5, (t.cost / maxToolCost) * 100)}%` }}>
                        {t.definition_cost > 0 && <i className="prefix" style={{ flexGrow: (t.definition_cost / Math.max(1e-9, t.cost)) * 100, flexBasis: 0 }} />}
                        {t.calls_cost > 0 && <i className="output" style={{ flexGrow: (t.calls_cost / Math.max(1e-9, t.cost)) * 100, flexBasis: 0 }} />}
                        {t.outputs_cost > 0 && <i className="context" style={{ flexGrow: (t.outputs_cost / Math.max(1e-9, t.cost)) * 100, flexBasis: 0 }} />}
                      </span>
                    </span>
                    <span className="mono-dim right">{t.calls}×</span>
                    <span className="mono-strong right">{dollars(t.cost)}</span>
                  </div>
                ))}

                {report.tools.never_called && report.tools.never_called.length > 0 && (
                  <div className="mini-row tool-mini-row is-waste">
                    <span className="truncate">
                      <span className="dot-waste" aria-hidden="true" />
                      {plural(report.tools.never_called.length, "tool")} never called
                    </span>
                    <span className="bar-track" aria-hidden="true">
                      <span
                        className="bar-fill waste"
                        style={{ width: `${Math.max(1.5, (report.tools.never_called_cost / maxToolCost) * 100)}%` }}
                      />
                    </span>
                    <span className="right">0×</span>
                    <span className="mono-strong right">{dollars(report.tools.never_called_cost)}</span>
                  </div>
                )}
              </div>

              {hiddenTools > 0 && (
                <button type="button" className="btn-ghost sm" onClick={() => setShowAllTools(true)}>
                  Show {hiddenTools} more
                </button>
              )}

              {report.tools.never_called && report.tools.never_called.length > 0 && (
                <div className="unused-pills">
                  {report.tools.never_called.map((n) => (
                    <span key={n.name} className="pill-waste">{toolLabel(n.name)}</span>
                  ))}
                </div>
              )}

              {report.tools.never_called === null && (
                <p className="mono-dim" style={{ margin: "4px 0 0", fontSize: 12 }}>
                  Tools never called: not known for this session.
                </p>
              )}
            </div>
          )}

          {/* Costliest tool outputs */}
          {costliest.length > 0 && (
            <div className="modal-block">
              <h4 className="modal-h4">Costliest outputs</h4>
              <div className="mini-list">
                {costliest.map((o, i) => (
                  <div key={i} className="mini-row output-mini-row">
                    <span className="output-label" title={o.label}>
                      <b>{toolLabel(o.tool)}</b> {o.label}
                    </span>
                    <span className="mono-dim right">{shortNumber(o.tokens)} tok</span>
                    <span className="mono-dim right">{Math.round(o.sends)}×</span>
                    <span className="mono-strong right">{dollars(o.cost)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Repeated subagent calls & notes */}
          {report.subagents.repeated_tool_calls > 0 && (
            <div className="modal-callout">
              <span className="dot-waste" aria-hidden="true" />
              <span>
                {plural(report.subagents.repeated_tool_calls, "repeated subagent call")} ({dollars(report.subagents.repeated_output_cost)})
                {report.subagents.repeat_examples.length > 0 ? ` — ${report.subagents.repeat_examples.join(", ")}` : ""}
              </span>
            </div>
          )}

          {report.notes.length > 0 && (
            <div className="modal-notes">
              {report.notes.map((n, i) => (
                <p key={i}>{n}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
