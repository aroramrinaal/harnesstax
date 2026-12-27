import { useEffect, useMemo, useState } from "react";
import { dollars, heroDollars, percent, plural, shortId, toolLabel } from "../format";
import { GROUPS, type GroupKey, type SubagentRunRow } from "../types";
import { ContextRamp } from "./ContextRamp";
import { CostBreakdown } from "./CostBreakdown";

interface SubagentModalProps {
  run: SubagentRunRow;
  index: number;
  totalCount: number;
  sessionTotal: number;
  unit: string;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}

export function SubagentModal({
  run,
  index,
  totalCount,
  sessionTotal,
  unit,
  onClose,
  onPrev,
  onNext,
}: SubagentModalProps) {
  const [activeGroup, setActiveGroup] = useState<GroupKey | null>(null);

  useEffect(() => {
    setActiveGroup(null);
  }, [run.id]);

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

  const { partsMap, reasoning } = useMemo(() => {
    const p: Record<string, number> = {};
    let r = 0;
    for (const row of run.parts) {
      p[row.part] = (p[row.part] ?? 0) + row.cost;
      if (row.reasoning) r += row.reasoning;
    }
    return { partsMap: p, reasoning: r };
  }, [run.parts]);

  const allUnpriced = run.calls > 0 && run.unpriced === run.calls;
  const maxToolCost = Math.max(0.0001, ...run.top_tools.map((t) => t.cost));
  const activeSeg = activeGroup ? GROUPS.find((g) => g.key === activeGroup) ?? null : null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-subagent-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-bar">
          <div className="modal-id">
            <span className="micro-tag">{run.type}</span>
            <span className="mono-bright">{shortId(run.id)}</span>
            {sessionTotal > 0 && !allUnpriced && <span>{percent(run.share)} of session</span>}
          </div>

          <div className="modal-nav">
            <span className="modal-count">
              {index + 1} / {totalCount}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={onPrev}
              disabled={index <= 0}
              aria-label="Previous subagent"
              title="Previous subagent (←)"
            >
              ←
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onNext}
              disabled={index >= totalCount - 1}
              aria-label="Next subagent"
              title="Next subagent (→)"
            >
              →
            </button>
            <button
              type="button"
              className="icon-btn close"
              onClick={onClose}
              aria-label="Close inspector"
              title="Close (Esc)"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div className="modal-hero">
            <h3 id="modal-subagent-title" className="modal-total">
              {allUnpriced ? "no price" : unit === "$" ? heroDollars(run.cost) : `${run.cost.toLocaleString("en-US")} tok`}
            </h3>
            <div className="hero-meta">
              <span className="hero-stat">
                <strong>{run.calls.toLocaleString("en-US")}</strong>
                <span>{run.calls === 1 ? "call" : "calls"}</span>
              </span>
              {run.tool_calls > 0 && (
                <span className="hero-stat">
                  <strong>{run.tool_calls.toLocaleString("en-US")}</strong>
                  <span>{run.tool_calls === 1 ? "tool call" : "tool calls"}</span>
                </span>
              )}
            </div>
            <div className="modal-meta">
              {run.description && <span className="modal-path">{run.description}</span>}
              {run.models.length > 0 && (
                <div className="model-tags">
                  {run.models.map((m) => (
                    <span key={m} className="tag-mono">{m}</span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {run.cost > 0 && (
            <div className="modal-band-wrap" onPointerLeave={() => setActiveGroup(null)}>
              <div className={`modal-band${activeGroup ? " dim" : ""}`}>
                {GROUPS.map((g) => {
                  const v = run.groups[g.key] ?? 0;
                  if (v <= 0) return null;
                  const share = v / run.cost;
                  return (
                    <div
                      key={g.key}
                      className={`mseg ${g.key}${activeGroup === g.key ? " on" : ""}`}
                      style={{ flexGrow: share * 100, flexBasis: 0 }}
                      onPointerEnter={() => setActiveGroup(g.key)}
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
                    <b>{dollars(run.groups[activeSeg.key] ?? 0)}</b>
                    <span className="muted">({percent((run.groups[activeSeg.key] ?? 0) / run.cost)})</span>
                  </span>
                ) : (
                  <span className="readout-key">
                    {GROUPS.filter((g) => (run.groups[g.key] ?? 0) > 0).map((g) => (
                      <span key={g.key} className="readout-item">
                        <i className={`sw ${g.key}`} />
                        <span>{g.shortLabel}</span>
                        <b>{percent((run.groups[g.key] ?? 0) / run.cost)}</b>
                      </span>
                    ))}
                  </span>
                )}
              </div>
            </div>
          )}

          {run.growth && (
            <div className="modal-block">
              <ContextRamp growth={run.growth} title="Subagent context growth" />
            </div>
          )}

          {run.cost > 0 && (
            <div className="modal-block">
              <h4 className="modal-h4">Where this subagent spent</h4>
              <CostBreakdown
                total={run.cost}
                parts={partsMap}
                reasoning={reasoning}
                neverCalledCost={0}
                activeGroup={activeGroup}
                onHoverGroup={setActiveGroup}
                compact
              />
            </div>
          )}

          {run.top_tools.length > 0 && (
            <div className="modal-block">
              <h4 className="modal-h4">
                Tools called
                <span className="sec-sub">{plural(run.tool_calls, "call")}</span>
              </h4>
              <div className="mini-list">
                {run.top_tools.map((t) => (
                  <div key={t.name} className="mini-row tool-mini-row">
                    <span className="mono-main truncate" title={t.name}>{toolLabel(t.name)}</span>
                    <span className="bar-track" aria-hidden="true">
                      {t.cost > 0 && (
                        <span
                          className="bar-fill context"
                          style={{ width: `${Math.max(2, (t.cost / maxToolCost) * 100)}%` }}
                        />
                      )}
                    </span>
                    <span className="mono-dim right">{t.calls.toLocaleString("en-US")}×</span>
                    <span className="mono-strong right">{t.cost > 0 ? dollars(t.cost) : "—"}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
