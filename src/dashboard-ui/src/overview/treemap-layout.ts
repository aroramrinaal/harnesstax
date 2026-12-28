import { GROUPS, PART_LABELS, PART_ORDER, partGroup } from "../lib/costs";
import type { GroupKey } from "../types";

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

export interface PlacedLeaf extends TreemapLeaf {
  rect: Rect;
}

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

/** The tiles of a cost split: a rectangle per group, divided among the parts of that group. */
export function placeParts(parts: Record<string, number>, total: number, neverCalledCost: number): PlacedLeaf[] {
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
}
