import { dateRange, dollars, heroDollars, percent, shortNumber } from "../format";
import { GROUPS, type GroupKey, type HarnessChoice } from "../types";
import { CostTreemap } from "./CostTreemap";

interface HeroOverviewProps {
  active: HarnessChoice;
  harnesses: HarnessChoice[];
  activeGroup: GroupKey | null;
  onHoverGroup: (group: GroupKey | null) => void;
  onSelectHarness: (key: string) => void;
}

export function HeroOverview({
  active,
  harnesses,
  activeGroup,
  onHoverGroup,
  onSelectHarness,
}: HeroOverviewProps) {
  const sum = active.sum;
  const total = sum.total || 0;

  const ctxCost = sum.groups.context ?? 0;
  const prefixCost = sum.groups.prefix ?? 0;
  const outputCost = sum.groups.output ?? 0;
  const toolOutCost = sum.parts.tool_output ?? 0;
  const unusedCost = sum.never_called_cost ?? 0;

  const ctxShare = total > 0 ? ctxCost / total : 0;
  const prefixShare = total > 0 ? prefixCost / total : 0;
  const outputShare = total > 0 ? outputCost / total : 0;
  const unusedShare = total > 0 ? unusedCost / total : 0;
  const reasoningShare = outputCost > 0 && sum.reasoning > 0 ? sum.reasoning / outputCost : 0;

  const activePrefixTokens =
    active.key !== "all"
      ? sum.prefix_tokens[active.name]
      : Object.keys(sum.prefix_tokens).length === 1
        ? Object.values(sum.prefix_tokens)[0]
        : undefined;

  const showHarnessCards = active.key === "all" && harnesses.length > 1;

  return (
    <section id="overview" aria-labelledby="hero-total">
      <div className="hero-bento">
        <div className="hero-left">
          <div className="hero-figure">
            <h2 id="hero-total" className="hero-total">
              {heroDollars(sum.total)}
            </h2>
            <div className="hero-meta">
              <span className="hero-stat">
                <strong>{sum.sessions.toLocaleString("en-US")}</strong>
                <span>{sum.sessions === 1 ? "session" : "sessions"}</span>
              </span>
              <span className="hero-stat">
                <strong>{sum.calls.toLocaleString("en-US")}</strong>
                <span>{sum.calls === 1 ? "call" : "calls"}</span>
              </span>
              {sum.first && (
                <span className="hero-range">{dateRange(sum.first, sum.last)}</span>
              )}
            </div>
          </div>

          <div
            className="signal-grid"
            onPointerLeave={() => onHoverGroup(null)}
          >
            <button
              type="button"
              className={`sig-card${activeGroup === "context" ? " lit" : ""}`}
              onPointerEnter={() => onHoverGroup("context")}
            >
              <span className="sig-top">
                <span className="sw context" aria-hidden="true" />
                <span className="sig-label">Context</span>
                <span className="sig-money">{dollars(ctxCost)}</span>
              </span>
              <span className="sig-val context-ink">{percent(ctxShare)}</span>
              <span className="sig-sub">
                {toolOutCost > 0
                  ? `${percent(total > 0 ? toolOutCost / total : 0)} tool outputs`
                  : `${sum.context_led}/${sum.sessions} context-led`}
              </span>
            </button>

            <button
              type="button"
              className={`sig-card${activeGroup === "prefix" ? " lit" : ""}`}
              onPointerEnter={() => onHoverGroup("prefix")}
            >
              <span className="sig-top">
                <span className="sw prefix" aria-hidden="true" />
                <span className="sig-label">Prefix</span>
                <span className="sig-money">{dollars(prefixCost)}</span>
              </span>
              <span className="sig-val prefix-ink">{percent(prefixShare)}</span>
              <span className="sig-sub">
                {activePrefixTokens
                  ? `${shortNumber(activePrefixTokens)} median tok`
                  : `${sum.context_led}/${sum.sessions} context-led`}
              </span>
            </button>

            <button
              type="button"
              className={`sig-card${activeGroup === "output" ? " lit" : ""}`}
              onPointerEnter={() => onHoverGroup("output")}
            >
              <span className="sig-top">
                <span className="sw output" aria-hidden="true" />
                <span className="sig-label">Output</span>
                <span className="sig-money">{dollars(outputCost)}</span>
              </span>
              <span className="sig-val output-ink">{percent(outputShare)}</span>
              <span className="sig-sub">
                {reasoningShare > 0 ? `${percent(reasoningShare)} reasoning` : "tokens generated"}
              </span>
            </button>

            <button
              type="button"
              className={`sig-card${activeGroup === "prefix" && unusedCost > 0 ? " lit" : ""}`}
              onPointerEnter={() => onHoverGroup(unusedCost > 0 ? "prefix" : "user")}
            >
              <span className="sig-top">
                <span className={unusedCost > 0 ? "sw waste" : "sw user"} aria-hidden="true" />
                <span className="sig-label">{unusedCost > 0 ? "Unused tools" : "User prompts"}</span>
                <span className="sig-money">{dollars(unusedCost > 0 ? unusedCost : (sum.groups.user ?? 0))}</span>
              </span>
              <span className={`sig-val ${unusedCost > 0 ? "waste-ink" : "user-ink"}`}>
                {unusedCost > 0 ? percent(unusedShare) : percent(total > 0 ? (sum.groups.user ?? 0) / total : 0)}
              </span>
              <span className="sig-sub">
                {unusedCost > 0 ? "declared, 0 calls" : "input typed"}
              </span>
            </button>
          </div>
        </div>

        <div className="hero-right">
          <CostTreemap
            parts={sum.parts}
            total={sum.total}
            neverCalledCost={sum.never_called_cost}
            activeGroup={activeGroup}
            onHoverGroup={onHoverGroup}
          />
        </div>
      </div>

      {showHarnessCards && (
        <div className="hdeck" aria-label="Spend by harness">
          {harnesses.map((h) => {
            const share = sum.total > 0 ? h.sum.total / sum.total : 0;
            const avg = h.sum.sessions > 0 ? h.sum.total / h.sum.sessions : 0;
            const medPrefix = h.sum.prefix_tokens[h.name];
            const hCtx = h.sum.total > 0 ? (h.sum.groups.context ?? 0) / h.sum.total : 0;
            const hPre = h.sum.total > 0 ? (h.sum.groups.prefix ?? 0) / h.sum.total : 0;
            const hOut = h.sum.total > 0 ? (h.sum.groups.output ?? 0) / h.sum.total : 0;

            return (
              <button
                key={h.key}
                type="button"
                className="hcard"
                onClick={() => onSelectHarness(h.key)}
              >
                <div className="hcard-top">
                  <span className="hcard-name">
                    <span className="dot-brand" style={{ background: h.color }} aria-hidden="true" />
                    <span>{h.name}</span>
                  </span>
                  <span className="hcard-share">{percent(share)}</span>
                </div>

                <div className="hcard-mid">
                  <span className="hcard-cost">{dollars(h.sum.total)}</span>
                  <span className="hcard-stats">
                    <span>{h.sum.sessions} ses</span>
                    <span>{dollars(avg)}/ses</span>
                    {medPrefix && <span>{shortNumber(medPrefix)} pre</span>}
                  </span>
                </div>

                <div className="hcard-bar" aria-hidden="true">
                  {GROUPS.map((g) => {
                    const v = h.sum.groups[g.key] ?? 0;
                    if (v <= 0 || h.sum.total <= 0) return null;
                    return <i key={g.key} className={g.key} style={{ flexGrow: (v / h.sum.total) * 100, flexBasis: 0 }} />;
                  })}
                </div>

                <div className="hcard-foot">
                  <span>{percent(hPre)} pre</span>
                  <span>{percent(hCtx)} ctx</span>
                  <span>{percent(hOut)} out</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
