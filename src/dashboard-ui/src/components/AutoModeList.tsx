import { dollars, fullDate, percent, plural } from "../lib/format";
import { modelLogo } from "../lib/logos";
import type { AutoMode, AutoModeDecision } from "../types";
import { LogoMark } from "./ModelName";

/** A judge's model without its maker and its date. */
function judgeName(model: string): string {
  const name = model.split("/").pop() ?? model;
  return name.replace(/-(20\d{6}|\d{4})$/, "") || "unknown model";
}

/** The judge's model with its lab's mark, as models look everywhere else. */
function Judge({ model }: { model: string }) {
  const name = judgeName(model);
  const logo = modelLogo(name);
  return (
    <span className="mono-main model-label" title={model}>
      {logo && <LogoMark logo={logo} />}
      <span className="truncate">{name}</span>
    </span>
  );
}

/** A check costs a few hundredths of a cent: two decimals would say nothing. */
export function small(cost: number): string {
  return cost >= 0.00005 && cost < 0.01 ? "$" + cost.toFixed(4) : dollars(cost);
}

function listed(counts: [number, string][]): string {
  return counts
    .filter(([count]) => count > 0)
    .map(([count, name]) => `${count.toLocaleString()} ${name}`)
    .join(", ");
}

function verdict(decision: AutoModeDecision): string {
  if (decision.outcome === "blocked") return "Blocked";
  if (decision.answer === "deny") return "You declined";
  if (!decision.answer || decision.answer === "canceled" || decision.answer === "no_one") return "Not answered";
  return "You allowed";
}

export function autoModeNote(auto: AutoMode, total: number, unit: string): string {
  if (!auto.checks) return "no call had to be checked";
  const share = unit === "$" && total > 0 ? `, ${percent(auto.cost / total)} of the cost` : "";
  return `${plural(auto.checks, "call")} checked for ${small(auto.cost)}${share}`;
}

/** Who settled each call that had to leave the sandbox, and the calls that were stopped or asked about. */
export function AutoModeList({ auto }: { auto: AutoMode }) {
  const { asked } = auto;
  return (
    <div className="mini-list">
      {auto.stages.map((stage) => (
        <div key={`${stage.stage}-${stage.model}`} className="mini-row auto-row">
          <Judge model={stage.model} />
          <span className="mono-dim">
            {listed([[stage.allowed, "allowed"], [stage.blocked, "blocked"], [stage.passed_on, "unsure"]])}
          </span>
          <span className="mono-dim">{plural(stage.checks, "check")}</span>
          <span className="mono-main auto-cost">{small(stage.cost)}</span>
        </div>
      ))}
      {auto.by_subagents?.agents.map((agent) => (
        <div key={agent.id} className="mini-row auto-row">
          <span className="mono-main">{agent.type}</span>
          <span className="mono-dim auto-what" title={agent.description || agent.id}>
            {[agent.description, listed([[agent.allowed, "allowed"], [agent.blocked, "blocked"]])].filter(Boolean).join(" · ")}
          </span>
          <span className="mono-dim">{plural(agent.checks, "check")}</span>
          <span className="mono-main auto-cost">{small(agent.cost)}</span>
        </div>
      ))}
      {asked.questions > 0 && (
        <div className="mini-row auto-row">
          <span className="mono-main">You</span>
          <span className="mono-dim">
            {listed([[asked.allowed, "allowed"], [asked.declined, "declined"], [asked.unanswered, "unanswered"]])}
          </span>
          <span className="mono-dim">{plural(asked.questions, "question")}</span>
        </div>
      )}
      {auto.sandboxed > 0 && (
        <div className="mini-row auto-row">
          <span className="mono-main">Sandbox</span>
          <span className="mono-dim">ran with no check</span>
          <span className="mono-dim">{plural(auto.sandboxed, "command")}</span>
        </div>
      )}
      {auto.decisions?.map((decision, at) => (
        <div key={at} className="mini-row auto-row">
          <span className="mono-main">{verdict(decision)}</span>
          <span className="mono-main auto-what" title={[decision.what, decision.reason].filter(Boolean).join("\n")}>
            {decision.what}
          </span>
          <span className="mono-dim" title={decision.time}>{fullDate(decision.time)}</span>
        </div>
      ))}
    </div>
  );
}
