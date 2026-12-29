import type { ReactNode } from "react";
import { dollars, toolLabel } from "../lib/format";
import type { ToolCosts } from "../types";

interface ToolCostBarProps {
  tool: ToolCosts;
  /** The most that a tool in the list cost: its bar fills the track. */
  max: number;
  minWidth?: number;
  /** Colours the definition as waste. */
  unused?: boolean;
}

/** A tool's cost beside the costliest one's, split into definition, calls and outputs. */
export function ToolCostBar({ tool, max, minWidth = 1.2, unused = false }: ToolCostBarProps) {
  const segments = [
    { fill: unused ? "waste" : "prefix", cost: tool.definition_cost },
    { fill: "output", cost: tool.calls_cost },
    { fill: "context", cost: tool.outputs_cost },
  ];
  return (
    <span className="bar-track" aria-hidden="true">
      <span className="bar-stack" style={{ width: `${Math.max(minWidth, (tool.cost / max) * 100)}%` }}>
        {segments.map(
          ({ fill, cost }) =>
            cost > 0 && (
              <i key={fill} className={fill} style={{ flexGrow: (cost / Math.max(1e-9, tool.cost)) * 100, flexBasis: 0 }} />
            ),
        )}
      </span>
    </span>
  );
}

interface ToolRowsProps<T> {
  rows: T[];
  visible: T[];
  onLeave: () => void;
  children: (tool: T, index: number) => ReactNode;
}

/** Keep rows in cost order so a filter can fold them away in place. */
export function ToolRows<T extends ToolCosts>({ rows, visible, onLeave, children }: ToolRowsProps<T>) {
  const ranks = new Map(visible.map((tool, i) => [tool, i]));
  return (
    <ol className="tk-rows tool-rows" onPointerLeave={onLeave}>
      {rows.map((tool, i) => {
        const rank = ranks.get(tool);
        return (
          <li key={tool.name} className="tool-slot" inert={rank === undefined}>
            <div>{children(tool, rank ?? i)}</div>
          </li>
        );
      })}
    </ol>
  );
}

interface ToolsFootProps {
  hovered: ToolCosts | null;
  /** False when the log does not say which tools were declared, so what their definitions cost is not known. */
  defsKnown?: boolean;
  /** How many tools the list has, and how many it shows until opened. */
  count: number;
  limit: number;
  showAll: boolean;
  onToggle: () => void;
}

/** Under a tools table: the bars' key or the hovered tool's figures, and the button that shows every tool. */
export function ToolsFoot({ hovered, defsKnown = true, count, limit, showAll, onToggle }: ToolsFootProps) {
  return (
    <div className="sec-foot">
      <div className="readout compact" aria-live="polite">
        {hovered ? (
          <span className="readout-parts">
            <strong>{toolLabel(hovered.name)}</strong>
            <span className="readout-item">
              <i className={`sw ${hovered.calls === 0 ? "waste" : "prefix"}`} />
              Def <b>{defsKnown ? dollars(hovered.definition_cost) : "—"}</b>
            </span>
            <span className="readout-item">
              <i className="sw output" />
              Calls <b>{dollars(hovered.calls_cost)}</b>
            </span>
            <span className="readout-item">
              <i className="sw context" />
              Outputs <b>{dollars(hovered.outputs_cost)}</b>
            </span>
          </span>
        ) : (
          <span className="readout-key">
            <span className="readout-item"><i className="sw prefix" />Definition</span>
            <span className="readout-item"><i className="sw output" />Calls</span>
            <span className="readout-item"><i className="sw context" />Outputs</span>
          </span>
        )}
      </div>

      {/* Two tools over the limit are not worth a button. */}
      <button type="button" className="btn-ghost" inert={count <= limit + 2} onClick={onToggle}>
        {showAll ? `Show top ${limit}` : `Show all ${count}`}
      </button>
    </div>
  );
}
