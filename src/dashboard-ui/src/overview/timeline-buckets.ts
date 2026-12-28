import { fullDate, monthLabel, shortDate } from "../lib/format";
import { GROUPS } from "../lib/costs";
import type { GroupKey } from "../types";

export type RangeKey = "30d" | "90d" | "all";
export type BucketUnit = "day" | "week" | "month";

export interface Bucket {
  key: string;
  label: string;
  tick: string;
  groups: Record<GroupKey, number>;
  total: number;
}

/** Daily costs as chart columns: by day, or by week or month when the range is long. */
export function buildBuckets(
  days: Record<string, Record<string, number>>,
  range: RangeKey,
): { buckets: Bucket[]; unit: BucketUnit } {
  const keys = Object.keys(days).sort();
  if (!keys.length) return { buckets: [], unit: "day" };

  const lastDate = new Date(`${keys[keys.length - 1]}T00:00:00Z`);
  let firstDate = new Date(`${keys[0]}T00:00:00Z`);
  if (range !== "all") {
    const windowDays = range === "30d" ? 29 : 89;
    const cutoff = new Date(lastDate.getTime() - windowDays * 86_400_000);
    if (cutoff > firstDate) firstDate = cutoff;
  }

  const spanDays = Math.round((lastDate.getTime() - firstDate.getTime()) / 86_400_000) + 1;
  const unit: BucketUnit = spanDays > 365 ? "month" : spanDays > 60 ? "week" : "day";

  const map = new Map<string, Bucket>();
  const cursor = new Date(firstDate);
  while (cursor <= lastDate) {
    const iso = cursor.toISOString().slice(0, 10);
    let bKey = iso;
    let label = fullDate(iso);
    let tick = shortDate(iso);
    if (unit === "week") {
      const dow = (cursor.getUTCDay() + 6) % 7;
      const mon = new Date(cursor.getTime() - dow * 86_400_000);
      bKey = mon.toISOString().slice(0, 10);
      label = `Week of ${fullDate(bKey)}`;
      tick = shortDate(bKey);
    } else if (unit === "month") {
      bKey = `${iso.slice(0, 7)}-01`;
      label = monthLabel(bKey);
      tick = monthLabel(bKey);
    }

    if (!map.has(bKey)) {
      map.set(bKey, {
        key: bKey,
        label,
        tick,
        groups: { prefix: 0, user: 0, context: 0, other: 0, output: 0 },
        total: 0,
      });
    }
    const dayCosts = days[iso];
    if (dayCosts) {
      const b = map.get(bKey)!;
      for (const g of GROUPS) {
        const v = dayCosts[g.key] ?? 0;
        b.groups[g.key] += v;
        b.total += v;
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return { buckets: [...map.values()], unit };
}

/** The ranges worth offering for this much history: none when "All" would show the same as the shortest. */
export function rangeOptionsFor(days: Record<string, Record<string, number>>): { value: RangeKey; label: string }[] {
  const keys = Object.keys(days).sort();
  const time = (day: string) => new Date(`${day}T00:00:00Z`).getTime();
  const span = keys.length < 2 ? keys.length : Math.round((time(keys.at(-1)!) - time(keys[0]!)) / 86_400_000) + 1;
  const options: { value: RangeKey; label: string }[] = [];
  if (span > 35) options.push({ value: "30d", label: "30d" });
  if (span > 100) options.push({ value: "90d", label: "90d" });
  if (options.length > 0) options.push({ value: "all", label: "All" });
  return options;
}
