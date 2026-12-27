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
          <div className="modal-nav">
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
            <span className="modal-pos">
              {index + 1} / {totalCount}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector" title="Close (Esc)">
            ×
          </button>
        </div>

        <div className="modal-body">
          <header className="modal-head">
            <div className="modal-kicker">
              <span className="micro-tag">{run.type}</span>
              <span className="mono-dim">{shortId(run.id)}</span>
              {sessionTotal > 0 && !allUnpriced && (
                <span className="mono-dim">{percent(run.share)} of session</span>
              )}
            </div>

            <div className="modal-headline">
              <h2 id="modal-subagent-title" className="modal-total">
                {allUnpriced ? "no price" : unit === "$" ? heroDollars(run.cost) : `${run.cost.toLocaleString("en-US")} tok`}
              </h2>
              <span className="modal-meta stat-strip">
                <span>{plural(run.calls, "call")}</span>
                {run.tool_calls > 0 && <span>{plural(run.tool_calls, "tool call")}</span>}
              </span>
            </div>

            {run.description && <p className="modal-cwd">{run.description}</p>}

            {run.models.length > 0 && (
              <div className="model-tags">
                {run.models.map((m) => (
                  <span key={m} className="tag-mono">{m}</span>
                ))}
              </div>
            )}

            {run.cost > 0 && (
              <div className="modal-split-wrap">
                <div className="s-split modal-split" onMouseLeave={() => setActiveGroup(null)}>
                  {GROUPS.map((g) => {
                    const v = run.groups[g.key] ?? 0;
                    if (v <= 0) return null;
                    return (
                      <i
                        key={g.key}
                        className={g.key}
                        style={{ flexGrow: (v / run.cost) * 100, flexBasis: 0 }}
                        onMouseEnter={() => setActiveGroup(g.key)}
                      />
                    );
                  })}
                </div>
                <div className="modal-split-readout">
                  {activeSeg ? (
                    <span>
                      <i className={`sw ${activeSeg.key}`} />
                      <b>{activeSeg.label}</b> {dollars(run.groups[activeSeg.key] ?? 0)} ({percent((run.groups[activeSeg.key] ?? 0) / run.cost)})
                    </span>
                  ) : (
                    GROUPS.filter((g) => (run.groups[g.key] ?? 0) > 0).map((g) => (
                      <span key={g.key}>
                        <i className={`sw ${g.key}`} />
                        {g.shortLabel} {percent((run.groups[g.key] ?? 0) / run.cost)}
                      </span>
                    ))
                  )}
                </div>
              </div>
            )}
          </header>

          {run.growth && (
            <div className="modal-block">
              <ContextRamp growth={run.growth} title="Subagent context growth" />
            </div>
          )}

          {run.cost > 0 && (
            <div className="modal-block">
              <h3 className="modal-sec-title">Where this subagent spent</h3>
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
              <h3 className="modal-sec-title">
                Tools called
                <span className="sec-sub">{plural(run.tool_calls, "call")}</span>
              </h3>
              <ol className="tk-rows">
                {run.top_tools.map((t) => (
                  <li key={t.name} className="mrow modal-tool-row">
                    <span className="tool-name">{toolLabel(t.name)}</span>
                    <span className="bar-track" aria-hidden="true">
                      {t.cost > 0 && (
                        <span
                          className="bar-fill context"
                          style={{ width: `${Math.max(2, (t.cost / maxToolCost) * 100)}%` }}
                        />
                      )}
                    </span>
                    <span className="mono-dim right">{t.calls.toLocaleString("en-US")}</span>
                    <span className="mono-strong right">{t.cost > 0 ? dollars(t.cost) : "—"}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
