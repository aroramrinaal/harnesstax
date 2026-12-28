import { GROUPS, PART_LABELS, PART_ORDER, partGroup } from "../lib/costs";
import { dollars, percent } from "../lib/format";
import type { GroupKey } from "../types";

interface CostBreakdownProps {
  parts: Record<string, number>;
  reasoning: number;
  total: number;
  neverCalledCost?: number;
  compact?: boolean;
  activeGroup?: GroupKey | null;
  onHoverGroup?: (group: GroupKey | null) => void;
}

interface SubPart {
  key: string;
  label: string;
  cost: number;
  waste?: boolean;
}

interface GroupBlock {
  key: GroupKey;
  label: string;
  tag?: string;
  cost: number;
  share: number;
  children: SubPart[];
}

export function CostBreakdown({
  parts,
  reasoning,
  total,
  neverCalledCost = 0,
  compact = false,
  activeGroup = null,
  onHoverGroup,
}: CostBreakdownProps) {
  const blocks: GroupBlock[] = [];
  let maxKey: GroupKey | null = null;
  let maxCost = -1;

  for (const g of GROUPS) {
    const shown = PART_ORDER.filter((p) => partGroup(p) === g.key && (parts[p] ?? 0) > 0);
    if (!shown.length) continue;
    const cost = shown.reduce((acc, p) => acc + (parts[p] ?? 0), 0);
    if (cost > maxCost) {
      maxCost = cost;
      maxKey = g.key;
    }
    let tag: string | undefined;
    if (g.key === "output" && reasoning > 0 && (parts.output ?? 0) > 0) {
      tag = `${Math.round((reasoning / (parts.output ?? 1)) * 100)}% reasoning`;
    }
    const children: SubPart[] = [];
    for (const p of shown) {
      const pLabel = PART_LABELS[p] ?? p;
      if (pLabel !== g.label) {
        children.push({ key: p, label: pLabel, cost: parts[p] ?? 0 });
      }
      if (p === "tool_defs" && neverCalledCost > 0) {
        children.push({ key: "never_called", label: "never called", cost: neverCalledCost, waste: true });
      }
    }
    blocks.push({
      key: g.key,
      label: g.label,
      tag,
      cost,
      share: total > 0 ? cost / total : 0,
      children,
    });
  }

  if (!blocks.length) return null;

  return (
    <div
      className={`parts-grid${compact ? " compact" : ""}${activeGroup ? " synced" : ""}`}
      onPointerLeave={onHoverGroup ? () => onHoverGroup(null) : undefined}
    >
      {blocks.map((b) => {
        const isTop = b.key === maxKey;
        const isLit = activeGroup === b.key;
        return (
          <div
            key={b.key}
            className={`part-card${isTop ? " top" : ""}${isLit ? " lit" : ""}`}
            onPointerEnter={onHoverGroup ? () => onHoverGroup(b.key) : undefined}
          >
            <div className="part-head">
              <span className="part-title">
                <span className={`sw ${b.key}`} aria-hidden="true" />
                <span>{b.label}</span>
                {b.tag && <span className="part-tag">{b.tag}</span>}
              </span>
              <span className="part-bar" aria-hidden="true">
                <span className={`part-fill ${b.key}`} style={{ width: `${Math.max(1.5, b.share * 100)}%` }} />
              </span>
              <span className="part-cost">{dollars(b.cost)}</span>
              <span className={`part-share${isTop ? ` pill ${b.key}` : ""}`}>{percent(b.share)}</span>
            </div>

            {b.children.length > 0 && (
              <div className="part-subs">
                {b.children.map((sub) => {
                  const subShare = total > 0 ? sub.cost / total : 0;
                  return (
                    <div key={sub.key} className={`part-sub${sub.waste ? " is-waste" : ""}`}>
                      <span className="sub-name">
                        {sub.waste && <span className="dot-waste" aria-hidden="true" />}
                        <span className="truncate">{sub.label}</span>
                      </span>
                      <span className="sub-bar" aria-hidden="true">
                        <span
                          className={`sub-fill ${sub.waste ? "waste" : b.key}`}
                          style={{ width: `${Math.max(1, (sub.cost / Math.max(0.0001, b.cost)) * 100)}%` }}
                        />
                      </span>
                      <span className="sub-cost">{dollars(sub.cost)}</span>
                      <span className="sub-share">{percent(subShare)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
