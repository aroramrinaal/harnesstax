import { useMemo, useState } from "react";
import { SegmentedSwitch } from "../components/SegmentedSwitch";
import { ToolCostBar, ToolRows, ToolsFoot } from "../components/ToolCosts";
import { dollars, percent, toolLabel } from "../lib/format";
import type { ToolSummaryRow } from "../types";

interface ToolsSectionProps {
  tools: ToolSummaryRow[];
  total: number;
  neverCalledCost: number;
}

type ToolFilter = "all" | "called" | "unused";

const SHOWN_LIMIT = 10;

export function ToolsSection({ tools, total, neverCalledCost }: ToolsSectionProps) {
  const [filter, setFilter] = useState<ToolFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const [hovered, setHovered] = useState<ToolSummaryRow | null>(null);

  const unusedTools = useMemo(() => tools.filter((t) => t.declared > 0 && t.called === 0), [tools]);
  const unusedToolsCost = useMemo(() => unusedTools.reduce((s, t) => s + t.cost, 0), [unusedTools]);

  const filtered = useMemo(() => {
    if (filter === "called") return tools.filter((t) => t.called > 0);
    if (filter === "unused") return unusedTools;
    return tools;
  }, [tools, filter, unusedTools]);

  if (tools.length === 0) return null;

  const visible = showAll ? filtered : filtered.slice(0, SHOWN_LIMIT);
  const maxCost = Math.max(0.0001, filtered[0]?.cost ?? 0.0001);

  return (
    <section id="tools" className="section" aria-labelledby="tools-title">
      <div className="sec-head">
        <h2 id="tools-title" className="sec-title">
          Tools
          {unusedTools.length > 0 && (
            <span className="waste-badge" title={`${dollars(neverCalledCost)} total across all sessions where any tool went uncalled`}>
              <span className="dot-waste" aria-hidden="true" />
              <span>{unusedTools.length} never called</span>
              <strong>{dollars(unusedToolsCost)}</strong>
            </span>
          )}
          {unusedTools.length === 0 && neverCalledCost > 0 && (
            <span className="waste-badge">
              <span className="dot-waste" aria-hidden="true" />
              {dollars(neverCalledCost)} unused ({percent(total > 0 ? neverCalledCost / total : 0)})
            </span>
          )}
        </h2>

        {unusedTools.length > 0 && (
          <SegmentedSwitch
            label="Filter tools"
            className="tools-switch"
            value={filter}
            onChange={(next) => {
              setHovered(null);
              setFilter(next);
              setShowAll(false);
            }}
            options={[
              { value: "all", label: `All (${tools.length})` },
              { value: "called", label: "Called" },
              { value: "unused", label: `Never called (${unusedTools.length})` },
            ]}
          />
        )}
      </div>

      <div className="tk-table tools-table">
        <div className="tk-thead">
          <span>#</span>
          <span>Tool</span>
          <span>Def / Calls / Output</span>
          <span className="right">{filter === "unused" ? "Declared" : "Sessions"}</span>
          <span className="right">Calls</span>
          <span className="right">Total</span>
        </div>

        <ToolRows rows={tools} visible={visible} onLeave={() => setHovered(null)}>
          {(t, i) => {
            const unused = t.called === 0;
            return (
              <div
                className={`mrow tools-row${unused ? " is-waste" : ""}`}
                onPointerEnter={() => setHovered(t)}
              >
                <span className="rank">{String(i + 1).padStart(2, "0")}</span>
                <span className="tool-name" title={t.name}>
                  {unused && <span className="dot-waste" aria-hidden="true" />}
                  <span className="truncate">{toolLabel(t.name)}</span>
                </span>
                <ToolCostBar tool={t} max={maxCost} unused={unused} />
                <span className="mono-dim right" title={unused ? "Sessions that declared it" : "Sessions that called it"}>
                  {(unused ? t.declared : t.called).toLocaleString("en-US")}
                </span>
                <span className="mono-dim right">{t.calls.toLocaleString("en-US")}</span>
                <span className="mono-strong right">{dollars(t.cost)}</span>
              </div>
            );
          }}
        </ToolRows>
      </div>

      <ToolsFoot
        hovered={hovered}
        count={filtered.length}
        limit={SHOWN_LIMIT}
        showAll={showAll}
        onToggle={() => setShowAll((v) => !v)}
      />
    </section>
  );
}
