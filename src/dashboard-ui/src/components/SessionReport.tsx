import { useState } from "react";
import { dollars, percent, plural, shortId, shortNumber, toolLabel } from "../format";
import { GROUPS, type SessionReportData } from "../types";
import { PartsTable } from "./PartsTable";
import { StackedBar } from "./StackedBar";

interface SessionReportProps {
  report: SessionReportData;
}

const SESSION_TOOLS_LIMIT = 8;

export function SessionReport({ report }: SessionReportProps) {
  const [showAllTools, setShowAllTools] = useState(false);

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

  const visibleTools = showAllTools ? report.tools.by_tool : report.tools.by_tool.slice(0, SESSION_TOOLS_LIMIT);
  const hiddenToolCount = report.tools.by_tool.length - visibleTools.length;

  return (
    <div className="report">
      <p className="meta">
        {report.harness} session <b>{shortId(report.session)}</b>
        {report.cwd ? ` · ${report.cwd}` : ""}
        {report.models.length ? ` · ${report.models.join(", ")}` : ""}
      </p>

      <StackedBar groups={groups} total={report.total} showValue={false} />

      <dl className="stats">
        <div>
          <dt>Model calls</dt>
          <dd>
            {totalCalls.toLocaleString("en-US")}
            <small>{roleParts.join(" · ")}</small>
          </dd>
        </div>
        <div>
          <dt>Subagents</dt>
          <dd>
            {report.subagents.started > 0 ? plural(report.subagents.started, "subagent") : "None"}
            {report.subagents.started > 0 && (
              <small>{dollars(report.subagents.cost)} · {percent(report.subagents.share)}</small>
            )}
          </dd>
        </div>
        <div>
          <dt>Compactions</dt>
          <dd>{report.compactions > 0 ? report.compactions.toLocaleString("en-US") : "None"}</dd>
        </div>
        <div>
          <dt>Tools called</dt>
          <dd>
            {report.tools.calls.toLocaleString("en-US")}
            <small>
              {report.tools.by_tool.length}
              {report.tools.count != null ? ` of ${report.tools.count}` : ""} tools
            </small>
          </dd>
        </div>
        <div>
          <dt>Context overtook prefix</dt>
          <dd>
            {report.growth?.crossover_call ? `at call ${report.growth.crossover_call}` : "Never"}
            {report.growth && <small>over {plural(report.growth.calls, "main call")}</small>}
          </dd>
        </div>
        <div>
          <dt>Last call sent</dt>
          <dd>
            {report.growth ? `${shortNumber(report.growth.last_input)} tok` : "–"}
            {report.growth && report.growth.first_input > 0 && (
              <small>{(report.growth.last_input / report.growth.first_input).toFixed(1)}× the first</small>
            )}
          </dd>
        </div>
      </dl>

      <PartsTable
        parts={partsMap}
        reasoning={reasoning}
        total={report.total}
        neverCalledCost={report.tools.never_called_cost}
      />

      {report.first_request && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>First request ({report.first_request.tokens.toLocaleString("en-US")} tokens)</th>
                <th>Tokens</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(report.first_request.by_part)
                .sort((a, b) => b[1] - a[1])
                .map(([part, tok]) => (
                  <tr key={part} className="sub">
                    <td>{part.replace("_", " ")}</td>
                    <td>{Math.round(tok).toLocaleString("en-US")}</td>
                    <td>{percent(report.first_request!.tokens > 0 ? tok / report.first_request!.tokens : 0)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {(report.tools.by_tool.length > 0 || (report.tools.never_called && report.tools.never_called.length > 0)) && (
        <div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Tool</th>
                  <th>Calls</th>
                  <th>Definition</th>
                  <th>Calls $</th>
                  <th>Outputs</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {visibleTools.map((t) => (
                  <tr key={t.name}>
                    <td>{toolLabel(t.name)}</td>
                    <td>{t.calls.toLocaleString("en-US")}</td>
                    <td>{report.tools.never_called !== null ? dollars(t.definition_cost) : "–"}</td>
                    <td>{dollars(t.calls_cost)}</td>
                    <td>{dollars(t.outputs_cost)}</td>
                    <td><b>{dollars(t.cost)}</b></td>
                  </tr>
                ))}
                {report.tools.never_called && report.tools.never_called.length > 0 && (
                  <tr className="waste">
                    <td className="lead">
                      <i className="dot waste" aria-hidden="true" />
                      {plural(report.tools.never_called.length, "tool")} never called
                    </td>
                    <td>0</td>
                    <td>{dollars(report.tools.never_called_cost)}</td>
                    <td>–</td>
                    <td>–</td>
                    <td><b>{dollars(report.tools.never_called_cost)}</b></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {hiddenToolCount > 0 && (
            <button className="more-button" type="button" onClick={() => setShowAllTools(true)}>
              Show {hiddenToolCount} more tools
            </button>
          )}
          {report.tools.never_called && report.tools.never_called.length > 0 && (
            <p className="small">
              Never called: {report.tools.never_called.map((n) => toolLabel(n.name)).join(", ")}
            </p>
          )}
        </div>
      )}

      {report.tools.costliest_outputs.length > 0 && report.tools.costliest_outputs[0]!.cost > 0 && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Costliest tool outputs</th>
                <th>Size</th>
                <th>Sent</th>
                <th>Cost</th>
              </tr>
            </thead>
            <tbody>
              {report.tools.costliest_outputs.filter((o) => o.cost > 0).map((o, i) => (
                <tr key={i}>
                  <td><b>{toolLabel(o.tool)}</b> {o.label}</td>
                  <td>{shortNumber(o.tokens)} tok</td>
                  <td>{Math.round(o.sends)}×</td>
                  <td>{dollars(o.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {report.subagents.repeated_tool_calls > 0 && (
        <p className="small">
          <b>Repeated subagent calls:</b> {plural(report.subagents.repeated_tool_calls, "call")} repeated work another agent already did ({dollars(report.subagents.repeated_output_cost)}), e.g. {report.subagents.repeat_examples.join(", ")}.
        </p>
      )}

      {report.notes.length > 0 && (
        <div className="small">
          {report.notes.map((n, i) => <p key={i}>• {n}</p>)}
        </div>
      )}
    </div>
  );
}
