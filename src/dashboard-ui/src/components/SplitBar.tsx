import { GROUPS } from "../lib/costs";
import type { GroupKey } from "../types";

interface SplitBarProps {
  groups: Partial<Record<GroupKey, number>> | Record<string, number>;
  total: number;
  /** Groups below this share are left out. */
  minShare?: number;
}

/** A total's cost groups, as the segments of one stacked bar. The bar itself is the parent. */
export function SplitBar({ groups, total, minShare = 0 }: SplitBarProps) {
  if (total <= 0) return null;
  return GROUPS.map(({ key }) => {
    const cost = (groups as Record<string, number>)[key] ?? 0;
    if (cost <= 0 || cost / total < minShare) return null;
    return <i key={key} className={key} style={{ flexGrow: (cost / total) * 100, flexBasis: 0 }} />;
  });
}
