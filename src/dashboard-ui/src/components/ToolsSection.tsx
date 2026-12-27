import { useState } from "react";
import { dollars, percent, toolLabel } from "../format";
import type { HarnessChoice } from "../types";
import { SectionHead } from "./SectionHead";

interface ToolsSectionProps {
  harnesses: HarnessChoice[];
}

const TOOLS_SHOWN = 12;

export function ToolsSection({ harnesses }: ToolsSectionProps) {
  const [picked, setPicked] = useState(harnesses[0]?.key ?? "");
  const [showAll, setShowAll] = useState(false);

  const active = harnesses.find((h) => h.key === picked) ?? harnesses[0];
  if (!active || active.sum.tools.length === 0) return null;

  const tools = active.sum.tools;
  const visible = showAll ? tools : tools.slice(0, TOOLS_SHOWN);
  const remaining = tools.length - visible.length;

  return (
    <section id="tools" aria-labelledby="tools-title">
      <SectionHead
        id="tools"
        title="Tools"
        choices={harnesses}
        selected={active.key}
        onSelect={(k) => { setPicked(k); setShowAll(false); }}
      />

      {active.sum.never_called_cost > 0 && (
        <p className="waste-line">
          <i className="dot waste" aria-hidden="true" />
          <b>{dollars(active.sum.never_called_cost)}</b>{" "}
          ({percent(active.sum.total > 0 ? active.sum.never_called_cost / active.sum.total : 0)}) spent declaring tools that were never called.
        </p>
      )}

      <div className="scroll" style={{ marginTop: 10 }}>
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Sessions</th>
              <th>Calls</th>
              <th>Definition</th>
              <th>Calls $</th>
              <th>Outputs</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((t) => (
              <tr key={t.name} className={t.calls === 0 ? "waste" : undefined}>
                <td>{toolLabel(t.name)}</td>
                <td>{t.called}/{t.declared || t.called}</td>
                <td>{t.calls.toLocaleString("en-US")}</td>
                <td>{t.definition_cost > 0 ? dollars(t.definition_cost) : "–"}</td>
                <td>{t.calls_cost > 0 ? dollars(t.calls_cost) : "–"}</td>
                <td>{t.outputs_cost > 0 ? dollars(t.outputs_cost) : "–"}</td>
                <td><b>{dollars(t.cost)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {remaining > 0 && (
        <button className="more-button" type="button" onClick={() => setShowAll(true)}>
          Show {remaining} more tools
        </button>
      )}
    </section>
  );
}
