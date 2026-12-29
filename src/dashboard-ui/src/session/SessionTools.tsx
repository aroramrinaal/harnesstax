import { useMemo, useState } from "react";
import { SegmentedSwitch } from "../components/SegmentedSwitch";
import { ToolCostBar, ToolRows, ToolsFoot } from "../components/ToolCosts";
import { dollars, toolLabel } from "../lib/format";
import type { SessionTools as SessionToolsData, ToolCosts } from "../types";

type ToolFilter = "all" | "called" | "unused";

const SHOWN_LIMIT = 12;

/** The tools called and those only declared, in one list by cost. */
function allTools(tools: SessionToolsData): ToolCosts[] {
  const defsKnown = tools.never_called !== null;
  const called = tools.by_tool.map((t) => ({ ...t, definition_cost: defsKnown ? t.definition_cost : 0 }));
  const unused = (tools.never_called ?? []).map((t) => ({
    name: t.name,
    calls: 0,
    definition_cost: t.cost,
    calls_cost: 0,
    outputs_cost: 0,
    cost: t.cost,
  }));
  return [...called, ...unused].sort((a, b) => b.cost - a.cost);
}

export function SessionTools({ tools }: { tools: SessionToolsData }) {
  const [filter, setFilter] = useState<ToolFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const [hovered, setHovered] = useState<ToolCosts | null>(null);

  const rows = useMemo(() => allTools(tools), [tools]);
  const filtered = useMemo(
    () => (filter === "all" ? rows : rows.filter((t) => (t.calls === 0) === (filter === "unused"))),
    [rows, filter],
  );

  const visible = showAll ? filtered : filtered.slice(0, SHOWN_LIMIT);
  const maxCost = Math.max(0.0001, filtered[0]?.cost ?? 0.0001);
  const neverCalled = tools.never_called?.length ?? 0;
  const defsKnown = tools.never_called !== null;

  return (
    <section id="tools" className="section" aria-labelledby="tools-title">
      <div className="sec-head">
        <h2 id="tools-title" className="sec-title">
          Tools
          {neverCalled > 0 && (
            <span className="waste-badge">
              <span className="dot-waste" aria-hidden="true" />
              <span>{neverCalled} never called</span>
              <strong>{dollars(tools.never_called_cost)}</strong>
            </span>
          )}
        </h2>

        {neverCalled > 0 && (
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
              { value: "all", label: `All (${rows.length})` },
              { value: "called", label: `Called (${tools.by_tool.filter((t) => t.calls > 0).length})` },
              { value: "unused", label: `Never called (${neverCalled})` },
            ]}
          />
        )}
      </div>

      <div className="tk-table session-tools-table">
        <div className="tk-thead">
          <span>#</span>
          <span>Tool</span>
          <span>Def / Calls / Output</span>
          <span className="right">Calls</span>
          <span className="right">Total</span>
        </div>

        <ToolRows rows={rows} visible={visible} onLeave={() => setHovered(null)}>
          {(t, i) => {
            const unused = t.calls === 0;
            return (
              <div
                className={`mrow session-tools-row${unused ? " is-waste" : ""}`}
                onPointerEnter={() => setHovered(t)}
              >
                <span className="rank">{String(i + 1).padStart(2, "0")}</span>
                <span className="tool-name" title={t.name}>
                  {unused && <span className="dot-waste" aria-hidden="true" />}
                  <span className="truncate">{toolLabel(t.name)}</span>
                </span>
                <ToolCostBar tool={t} max={maxCost} unused={unused} />
                <span className="mono-dim right">{t.calls.toLocaleString("en-US")}</span>
                <span className="mono-strong right">{dollars(t.cost)}</span>
              </div>
            );
          }}
        </ToolRows>
      </div>

      <ToolsFoot
        hovered={hovered}
        defsKnown={defsKnown}
        count={filtered.length}
        limit={SHOWN_LIMIT}
        showAll={showAll}
        onToggle={() => setShowAll((v) => !v)}
      />

      {!defsKnown && (
        <p className="mono-dim" style={{ marginTop: 10, fontSize: 12 }}>
          Tools never called: not known for this session.
        </p>
      )}
    </section>
  );
}
