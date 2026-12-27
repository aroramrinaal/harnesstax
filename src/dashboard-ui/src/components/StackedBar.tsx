import { useState, type MouseEvent } from "react";
import { dollars, percent } from "../format";
import { GROUPS, type GroupKey } from "../types";

interface StackedBarProps {
  label?: string;
  groups: Record<string, number>;
  total: number;
  showValue?: boolean;
}

export function StackedBar({ label, groups, total, showValue = true }: StackedBarProps) {
  const [tip, setTip] = useState<{ x: number; y: number; key: GroupKey; label: string; cost: number; share: number } | null>(null);

  if (total <= 0) return null;

  const segments = GROUPS.map((g) => ({
    ...g,
    cost: groups[g.key] ?? 0,
    share: (groups[g.key] ?? 0) / total,
  })).filter((s) => s.cost > 0);

  const onMove = (e: MouseEvent, seg: (typeof segments)[number]) => {
    setTip({ x: e.clientX + 12, y: e.clientY + 12, key: seg.key, label: seg.label, cost: seg.cost, share: seg.share });
  };

  return (
    <div className={`bar-row${!label && !showValue ? " only" : ""}`}>
      {label && <span className="bar-label">{label}</span>}
      <div className="tall">
        {segments.map((seg) => (
          <div
            key={seg.key}
            className={`block ${seg.key}`}
            style={{ flex: `${seg.cost} 1 0px` }}
            aria-label={`${seg.label}: ${dollars(seg.cost)} (${percent(seg.share)})`}
            onMouseMove={(e) => onMove(e, seg)}
            onMouseLeave={() => setTip(null)}
          >
            {seg.share >= 0.08 ? percent(seg.share) : ""}
          </div>
        ))}
      </div>
      {showValue && <span className="bar-value">{dollars(total)}</span>}
      {tip && (
        <div className="tooltip" style={{ left: tip.x, top: tip.y }} role="tooltip">
          <div className="tip-head">{label ? `${label} · ${tip.label}` : tip.label}</div>
          <div className="tip-row">
            <i className={`key ${tip.key}`} />
            <b>{dollars(tip.cost)}</b>
            <span>({percent(tip.share)})</span>
          </div>
        </div>
      )}
    </div>
  );
}
