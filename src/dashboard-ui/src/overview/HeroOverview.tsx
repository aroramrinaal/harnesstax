import { dateRange, heroDollars } from "../lib/format";
import type { GroupKey, HarnessChoice } from "../types";
import { CostTreemap } from "./CostTreemap";
import { HarnessDeck } from "./HarnessDeck";
import { SignalCards } from "./SignalCards";

interface HeroOverviewProps {
  active: HarnessChoice;
  harnesses: HarnessChoice[];
  activeGroup: GroupKey | null;
  onHoverGroup: (group: GroupKey | null) => void;
  onSelectHarness: (key: string) => void;
}

export function HeroOverview({ active, harnesses, activeGroup, onHoverGroup, onSelectHarness }: HeroOverviewProps) {
  const sum = active.sum;
  if (!sum.sessions && sum.mca_extra?.length) {
    return (
      <section id="overview" aria-labelledby="hero-total">
        <h2 id="hero-total" className="sec-title">No sessions in cost totals</h2>
        <p>See the session list for simulation, usage and pricing details.</p>
      </section>
    );
  }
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
                <span>{sum.sessions === 1 ? "session" : "sessions"}{sum.mca_extra?.length ? " in cost totals" : ""}</span>
              </span>
              <span className="hero-stat">
                <strong>{sum.calls.toLocaleString("en-US")}</strong>
                <span>{sum.calls === 1 ? "call" : "calls"}</span>
              </span>
              {sum.first && <span className="hero-range">{dateRange(sum.first, sum.last)}</span>}
            </div>
          </div>
          <SignalCards active={active} activeGroup={activeGroup} onHoverGroup={onHoverGroup} />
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

      {active.key === "all" && harnesses.length > 1 && (
        <HarnessDeck harnesses={harnesses} total={sum.total} onSelect={onSelectHarness} />
      )}
    </section>
  );
}
