import { useState } from "react";
import { ToolCostBar } from "../components/ToolCosts";
import { dollars, plural, toolLabel } from "../lib/format";
import type { SessionTools } from "../types";

const SHOWN_LIMIT = 8;

/** The session's tools by cost, then what the tools it never called cost together, and their names. */
export function SessionToolList({ tools }: { tools: SessionTools }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? tools.by_tool : tools.by_tool.slice(0, SHOWN_LIMIT);
  const hidden = tools.by_tool.length - visible.length;
  const maxCost = Math.max(0.0001, tools.never_called_cost, ...tools.by_tool.map((t) => t.cost));
  const neverCalled = tools.never_called ?? [];

  return (
    <>
      <div className="mini-list">
        {visible.map((t) => (
          <div key={t.name} className="mini-row tool-mini-row">
            <span className="mono-main truncate" title={t.name}>{toolLabel(t.name)}</span>
            <ToolCostBar tool={t} max={maxCost} minWidth={1.5} />
            <span className="mono-dim right">{t.calls}×</span>
            <span className="mono-strong right">{dollars(t.cost)}</span>
          </div>
        ))}

        {neverCalled.length > 0 && (
          <div className="mini-row tool-mini-row is-waste">
            <span className="truncate">
              <span className="dot-waste" aria-hidden="true" />
              {plural(neverCalled.length, "tool")} never called
            </span>
            <span className="bar-track" aria-hidden="true">
              <span
                className="bar-fill waste"
                style={{ width: `${Math.max(1.5, (tools.never_called_cost / maxCost) * 100)}%` }}
              />
            </span>
            <span className="right">0×</span>
            <span className="mono-strong right">{dollars(tools.never_called_cost)}</span>
          </div>
        )}
      </div>

      {hidden > 0 && (
        <button type="button" className="btn-ghost sm" onClick={() => setShowAll(true)}>
          Show {hidden} more
        </button>
      )}

      {neverCalled.length > 0 && (
        <div className="unused-pills">
          {neverCalled.map((t) => (
            <span key={t.name} className="pill-waste">{toolLabel(t.name)}</span>
          ))}
        </div>
      )}

      {tools.never_called === null && (
        <p className="mono-dim" style={{ margin: "4px 0 0", fontSize: 12 }}>
          Tools never called: not known for this session.
        </p>
      )}
    </>
  );
}
