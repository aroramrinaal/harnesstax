import { SplitBar } from "../components/SplitBar";
import { dollars, percent, shortNumber } from "../lib/format";
import type { HarnessChoice } from "../types";

interface HarnessDeckProps {
  harnesses: HarnessChoice[];
  /** What every harness cost together. */
  total: number;
  onSelect: (key: string) => void;
}

/** One card per harness, side by side: a click shows the page for that harness alone. */
export function HarnessDeck({ harnesses, total, onSelect }: HarnessDeckProps) {
  return (
    <div className="hdeck" aria-label="Spend by harness">
      {harnesses.map((h) => (
        <HarnessCard key={h.key} harness={h} share={total > 0 ? h.sum.total / total : 0} onSelect={onSelect} />
      ))}
    </div>
  );
}

interface HarnessCardProps {
  harness: HarnessChoice;
  share: number;
  onSelect: (key: string) => void;
}

function HarnessCard({ harness: { key, name, color, sum }, share, onSelect }: HarnessCardProps) {
  const average = sum.sessions > 0 ? sum.total / sum.sessions : 0;
  const prefix = sum.prefix_tokens[name];
  const groupShare = (group: string) => percent(sum.total > 0 ? (sum.groups[group] ?? 0) / sum.total : 0);

  return (
    <button type="button" className="hcard" onClick={() => onSelect(key)}>
      <div className="hcard-top">
        <span className="hcard-name">
          <span className="dot-brand" style={{ background: color }} aria-hidden="true" />
          <span>{name}</span>
        </span>
        <span className="hcard-share">{percent(share)}</span>
      </div>

      <div className="hcard-mid">
        <span className="hcard-cost">{dollars(sum.total)}</span>
        <span className="hcard-stats">
          <span>{sum.sessions} ses</span>
          <span>{dollars(average)}/ses</span>
          {prefix && <span>{shortNumber(prefix)} pre</span>}
        </span>
      </div>

      <div className="hcard-bar" aria-hidden="true">
        <SplitBar groups={sum.groups} total={sum.total} />
      </div>

      <div className="hcard-foot">
        <span>{groupShare("prefix")} pre</span>
        <span>{groupShare("context")} ctx</span>
        <span>{groupShare("output")} out</span>
      </div>
    </button>
  );
}
