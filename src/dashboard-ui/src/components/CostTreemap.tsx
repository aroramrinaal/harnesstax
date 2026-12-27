import { useMemo, useState } from "react";
import { dollars, percent } from "../format";
import { GROUPS, PART_LABELS, PART_ORDER, partGroup, type GroupKey } from "../types";

export interface TreemapLeaf {
  id: string;
  label: string;
  group: GroupKey;
  groupLabel: string;
  cost: number;
  share: number;
  /** Optional fraction of this leaf that represents waste (e.g. never-called tool defs). */
  wasteCost?: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PlacedLeaf extends TreemapLeaf {
  rect: Rect;
}

const SHORT_PART_LABELS: Record<string, string> = {
  tool_defs: "Tool defs",
  system: "System",
  harness_prompt: "Prefix",
  instructions: "Instructions",
  user: "User",
  tool_output: "Tool outputs",
  agent_message: "Agent msgs",
  response: "Responses",
  reasoning: "Reasoning",
  summary: "Summaries",
  compaction: "Compaction",
  unlogged: "Unlogged",
  output: "Output",
};

/**
 * Simple deterministic binary-split treemap layout in percentage coordinates (0..100).
 * Keeps tiles roughly square by splitting along the longer axis of the current box,
 * producing clean, crisp proportional rectangles without external dependencies.
 */
function layoutBinary(items: TreemapLeaf[], rect: Rect): PlacedLeaf[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [{ ...items[0]!, rect }];

  const total = items.reduce((s, it) => s + it.cost, 0);
  if (total <= 0) return [];

  // Split into two balanced halves by value
  let acc = 0;
  let splitIdx = 1;
  const half = total / 2;
  for (let i = 0; i < items.length - 1; i++) {
    acc += items[i]!.cost;
    splitIdx = i + 1;
    if (acc >= half) break;
  }

  const leftItems = items.slice(0, splitIdx);
  const rightItems = items.slice(splitIdx);
  const leftSum = leftItems.reduce((s, it) => s + it.cost, 0);
  const ratio = leftSum / total;

  // Aspect-aware split (treemap box is roughly 1.35:1 wide on desktop)
  const horizontal = rect.w * 1.35 >= rect.h;
  if (horizontal) {
    const w1 = rect.w * ratio;
    return [
      ...layoutBinary(leftItems, { x: rect.x, y: rect.y, w: w1, h: rect.h }),
      ...layoutBinary(rightItems, { x: rect.x + w1, y: rect.y, w: rect.w - w1, h: rect.h }),
    ];
  }
  const h1 = rect.h * ratio;
  return [
    ...layoutBinary(leftItems, { x: rect.x, y: rect.y, w: rect.w, h: h1 }),
    ...layoutBinary(rightItems, { x: rect.x, y: rect.y + h1, w: rect.w, h: rect.h - h1 }),
  ];
}

interface CostTreemapProps {
  parts: Record<string, number>;
  total: number;
  neverCalledCost: number;
  activeGroup: GroupKey | null;
  onHoverGroup: (group: GroupKey | null) => void;
}

export function CostTreemap({
  parts,
  total,
  neverCalledCost,
  activeGroup,
  onHoverGroup,
}: CostTreemapProps) {
  const [hoveredLeaf, setHoveredLeaf] = useState<TreemapLeaf | null>(null);

  const placed = useMemo(() => {
    if (total <= 0) return [];
    const groupLabelMap = new Map(GROUPS.map((g) => [g.key, g.label]));

    // Build leaves per part, folding tiny slivers (<1.2%) per group or keeping significant parts distinct
    const rawLeaves: TreemapLeaf[] = [];
    for (const p of PART_ORDER) {
      const cost = parts[p] ?? 0;
      if (cost <= 0) continue;
      const g = partGroup(p);
      rawLeaves.push({
        id: p,
        label: PART_LABELS[p] ?? p,
        group: g,
        groupLabel: groupLabelMap.get(g) ?? g,
        cost,
        share: cost / total,
        wasteCost: p === "tool_defs" && neverCalledCost > 0 ? Math.min(cost, neverCalledCost) : undefined,
      });
    }

    // Group leaves by category first so parts of the same group stay spatially clustered!
    const byGroup = GROUPS.map((g) => {
      const children = rawLeaves.filter((l) => l.group === g.key).sort((a, b) => b.cost - a.cost);
      const sum = children.reduce((s, c) => s + c.cost, 0);
      return { group: g.key, label: g.label, sum, children };
    })
      .filter((g) => g.sum > 0)
      .sort((a, b) => b.sum - a.sum);

    // First lay out top-level group rectangles, then subdivide each group into its constituent parts
    const groupStubs: TreemapLeaf[] = byGroup.map((g) => ({
      id: g.group,
      label: g.label,
      group: g.group,
      groupLabel: g.label,
      cost: g.sum,
      share: g.sum / total,
    }));
    const groupRects = layoutBinary(groupStubs, { x: 0, y: 0, w: 100, h: 100 });

    const out: PlacedLeaf[] = [];
    for (const gr of groupRects) {
      const entry = byGroup.find((g) => g.group === gr.group);
      if (!entry) continue;
      out.push(...layoutBinary(entry.children, gr.rect));
    }
    return out;
  }, [parts, total, neverCalledCost]);

  if (!placed.length) return null;

  const focusLeaf = hoveredLeaf ?? placed.reduce((best, l) => (l.cost > best.cost ? l : best), placed[0]!);

  return (
    <div
      className="tmap-shell"
      onPointerLeave={() => {
        setHoveredLeaf(null);
        onHoverGroup(null);
      }}
    >
      <div className={`tmap-canvas${activeGroup ? " dim" : ""}`} role="img" aria-label="Proportional cost treemap">
        {placed.map((leaf) => {
          const area = leaf.rect.w * leaf.rect.h;
          const showLabel = leaf.rect.w >= 17 && leaf.rect.h >= 16 && area >= 380;
          const showCost = leaf.rect.w >= 20 && leaf.rect.h >= 24 && area >= 560;
          const tileTitle = leaf.rect.w < 26 ? (SHORT_PART_LABELS[leaf.id] ?? leaf.label) : leaf.label;
          const isLit = activeGroup === leaf.group;
          const isExact = hoveredLeaf?.id === leaf.id;
          const wasteRatio = leaf.wasteCost && leaf.cost > 0 ? Math.min(1, leaf.wasteCost / leaf.cost) : 0;

          return (
            <div
              key={leaf.id}
              className={`tmap-tile ${leaf.group}${isLit ? " lit" : ""}${isExact ? " exact" : ""}`}
              style={{
                left: `${leaf.rect.x}%`,
                top: `${leaf.rect.y}%`,
                width: `${leaf.rect.w}%`,
                height: `${leaf.rect.h}%`,
              }}
              onPointerEnter={() => {
                setHoveredLeaf(leaf);
                onHoverGroup(leaf.group);
              }}
              onClick={() => {
                setHoveredLeaf(leaf);
                onHoverGroup(leaf.group);
              }}
            >
              {wasteRatio > 0 && (
                <span
                  className="tmap-waste-strip"
                  style={{ width: `${Math.max(4, wasteRatio * 100)}%` }}
                  aria-hidden="true"
                />
              )}
              {showLabel && (
                <div className="tmap-copy">
                  <span className="tmap-name">{tileTitle}</span>
                  {showCost && (
                    <span className="tmap-val">
                      <span>{percent(leaf.share)}</span>
                      <span>{dollars(leaf.cost)}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="tmap-foot" aria-live="polite">
        <span className="tmap-read">
          <span className={`sw ${focusLeaf.group}`} aria-hidden="true" />
          <strong>{focusLeaf.label}</strong>
          <span className="muted">({focusLeaf.groupLabel})</span>
          <b>{dollars(focusLeaf.cost)}</b>
          <span className="muted">{percent(focusLeaf.share)}</span>
          {focusLeaf.wasteCost ? (
            <span className="tmap-waste-note">{dollars(focusLeaf.wasteCost)} never called</span>
          ) : null}
        </span>
      </div>
    </div>
  );
}
