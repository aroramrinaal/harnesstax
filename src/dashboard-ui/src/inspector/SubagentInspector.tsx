import { useEffect, useMemo, useState } from "react";
import { ContextRamp } from "../components/ContextRamp";
import { CostBand } from "../components/CostBand";
import { CostBreakdown } from "../components/CostBreakdown";
import { ModelTags } from "../components/ModelName";
import { sumParts } from "../lib/costs";
import { dollars, heroDollars, percent, plural, shortId, toolLabel } from "../lib/format";
import type { GroupKey, SubagentRunRow } from "../types";
import { Block, Inspector, type InspectorNav } from "./Inspector";

interface SubagentInspectorProps extends InspectorNav {
  run: SubagentRunRow;
  sessionTotal: number;
  unit: string;
}

/** One subagent run of a session. */
export function SubagentInspector({ run, sessionTotal, unit, ...nav }: SubagentInspectorProps) {
  const [activeGroup, setActiveGroup] = useState<GroupKey | null>(null);
  useEffect(() => setActiveGroup(null), [run.id]);

  const { parts, reasoning } = useMemo(() => sumParts(run.parts), [run.parts]);
  const unpriced = run.calls > 0 && run.unpriced === run.calls;

  return (
    <Inspector
      {...nav}
      item="subagent"
      titleId="modal-subagent-title"
      heading={
        <>
          <span className="micro-tag">{run.type}</span>
          <span className="mono-bright">{shortId(run.id)}</span>
          {sessionTotal > 0 && !unpriced && <span>{percent(run.share)} of session</span>}
        </>
      }
    >
      <div className="modal-hero">
        <h3 id="modal-subagent-title" className="modal-total">
          {unpriced ? "no price" : unit === "$" ? heroDollars(run.cost) : `${run.cost.toLocaleString("en-US")} tok`}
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
          {run.models.length > 0 && <ModelTags uses={run.model_uses} />}
        </div>
      </div>

      {run.cost > 0 && (
        <CostBand
          variant="inspector"
          groups={run.groups}
          total={run.cost}
          active={activeGroup}
          onActive={setActiveGroup}
        />
      )}

      {run.growth && (
        <div className="modal-block">
          <ContextRamp growth={run.growth} title="Subagent context growth" />
        </div>
      )}

      {run.cost > 0 && (
        <Block title="Where this subagent spent">
          <CostBreakdown
            parts={parts}
            reasoning={reasoning}
            total={run.cost}
            activeGroup={activeGroup}
            onHoverGroup={setActiveGroup}
            compact
          />
        </Block>
      )}

      {run.top_tools.length > 0 && (
        <Block title="Tools called" note={plural(run.tool_calls, "call")}>
          <ToolsCalled tools={run.top_tools} />
        </Block>
      )}
    </Inspector>
  );
}

function ToolsCalled({ tools }: { tools: SubagentRunRow["top_tools"] }) {
  const maxCost = Math.max(0.0001, ...tools.map((t) => t.cost));
  return (
    <div className="mini-list">
      {tools.map((t) => (
        <div key={t.name} className="mini-row tool-mini-row">
          <span className="mono-main truncate" title={t.name}>{toolLabel(t.name)}</span>
          <span className="bar-track" aria-hidden="true">
            {t.cost > 0 && (
              <span className="bar-fill context" style={{ width: `${Math.max(2, (t.cost / maxCost) * 100)}%` }} />
            )}
          </span>
          <span className="mono-dim right">{t.calls.toLocaleString("en-US")}×</span>
          <span className="mono-strong right">{t.cost > 0 ? dollars(t.cost) : "—"}</span>
        </div>
      ))}
    </div>
  );
}
