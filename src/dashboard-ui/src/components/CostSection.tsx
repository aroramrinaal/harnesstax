import { useState } from "react";
import { GROUPS, type HarnessChoice } from "../types";
import { PartsTable } from "./PartsTable";
import { StackedBar } from "./StackedBar";

interface CostSectionProps {
  choices: HarnessChoice[];
}

export function CostSection({ choices }: CostSectionProps) {
  const [picked, setPicked] = useState(choices[0]?.key ?? "all");
  const active = choices.find((c) => c.key === picked) ?? choices[0];
  if (!active) return null;

  return (
    <section id="cost" aria-labelledby="cost-title">
      <div className="head">
        <h2 id="cost-title">Where the cost goes</h2>
      </div>

      <p className="legend">
        {GROUPS.map((g) => (
          <span key={g.key}>
            <i className={`sw ${g.key}`} aria-hidden="true" />
            {g.label}
          </span>
        ))}
      </p>
      <p className="defs">
        <b>Prefix:</b> sent again with every call.{" "}
        <b>Accumulated context:</b> grows with every call.{" "}
        <b>Other:</b> compaction requests, input not in the log.
      </p>

      <div className="bars">
        {choices.map((c) => (
          <StackedBar
            key={c.key}
            label={c.key === "all" ? "All" : c.name}
            groups={c.sum.groups}
            total={c.sum.total}
          />
        ))}
      </div>

      {choices.length > 1 && (
        <div className="picker">
          <span className="pick">
            <select
              id="cost-pick"
              aria-label="Where the cost goes: harness"
              value={active.key}
              onChange={(e) => setPicked(e.target.value)}
            >
              {choices.map((c) => (
                <option key={c.key} value={c.key}>{c.name}</option>
              ))}
            </select>
          </span>
        </div>
      )}

      <PartsTable
        parts={active.sum.parts}
        reasoning={active.sum.reasoning}
        total={active.sum.total}
        neverCalledCost={active.sum.never_called_cost}
      />
    </section>
  );
}
