import { useMemo, useState } from "react";
import { axisDollars, dollars, fullDate, monthLabel, shortDate } from "../format";
import { GROUPS, type GroupKey } from "../types";
import { SegmentedSwitch } from "./SegmentedSwitch";

type RangeKey = "30d" | "90d" | "all";

interface Bucket {
  key: string;
  label: string;
  tick: string;
  groups: Record<GroupKey, number>;
  total: number;
}

interface TimelineSectionProps {
  days: Record<string, Record<string, number>>;
}

function buildBuckets(days: Record<string, Record<string, number>>, range: RangeKey): { buckets: Bucket[]; unit: "day" | "week" | "month" } {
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
  const unit: "day" | "week" | "month" = spanDays > 365 ? "month" : spanDays > 60 ? "week" : "day";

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

export function TimelineSection({ days }: TimelineSectionProps) {
  const keys = useMemo(() => Object.keys(days).sort(), [days]);
  const totalSpanDays = useMemo(() => {
    if (keys.length < 2) return keys.length;
    const a = new Date(`${keys[0]}T00:00:00Z`).getTime();
    const b = new Date(`${keys[keys.length - 1]}T00:00:00Z`).getTime();
    return Math.round((b - a) / 86_400_000) + 1;
  }, [keys]);

  const rangeOptions = useMemo(() => {
    const opts: { value: RangeKey; label: string }[] = [];
    if (totalSpanDays > 35) opts.push({ value: "30d", label: "30d" });
    if (totalSpanDays > 100) opts.push({ value: "90d", label: "90d" });
    if (opts.length > 0) opts.push({ value: "all", label: "All" });
    return opts;
  }, [totalSpanDays]);

  const [range, setRange] = useState<RangeKey>("all");
  const effectiveRange: RangeKey = rangeOptions.some((o) => o.value === range) ? range : "all";
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const { buckets, unit } = useMemo(() => buildBuckets(days, effectiveRange), [days, effectiveRange]);
  if (!buckets.length) return null;

  const W = 1120;
  const H = 220;
  const padL = 56;
  const padR = 12;
  const padT = 14;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxVal = Math.max(0.01, ...buckets.map((b) => b.total));
  const band = plotW / buckets.length;
  const colW = Math.max(3, Math.min(34, band * 0.68));
  const xStep = Math.max(1, Math.ceil(buckets.length / 7));

  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] ?? null : null;
  const peakBucket = buckets.reduce((best, b) => (b.total > best.total ? b : best), buckets[0]!);
  const shownBucket = activeBucket ?? peakBucket;

  return (
    <section id="timeline" className="section" aria-labelledby="timeline-title">
      <div className="sec-head">
        <h2 id="timeline-title" className="sec-title">
          Over time <span className="sec-sub">by {unit}</span>
        </h2>
        {rangeOptions.length > 1 && (
          <SegmentedSwitch
            label="Time range"
            value={effectiveRange}
            options={rangeOptions}
            onChange={(next) => {
              setRange(next);
              setHoveredIdx(null);
            }}
          />
        )}
      </div>

      <div className="plot-box" onPointerLeave={() => setHoveredIdx(null)}>
        <svg className="columns" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Spend by ${unit}`}>
          {[0, 0.5, 1].map((frac) => {
            const val = maxVal * frac;
            const y = padT + plotH - frac * plotH;
            return (
              <g key={frac}>
                <line className={frac === 0 ? "plot-axis" : "plot-ref"} x1={padL} y1={y} x2={W - padR} y2={y} />
                <text className="plot-tick" x={padL - 10} y={y + 4} textAnchor="end">
                  {axisDollars(val)}
                </text>
              </g>
            );
          })}

          {buckets.map((b, idx) => {
            const cx = padL + idx * band + (band - colW) / 2;
            let yCursor = padT + plotH;
            const dimmed = hoveredIdx !== null && hoveredIdx !== idx;
            return (
              <g
                key={b.key}
                className={`plot-col${dimmed ? " dim" : ""}${hoveredIdx === idx ? " on" : ""}`}
                onPointerEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
              >
                <rect className="plot-hit" x={padL + idx * band} y={padT} width={band} height={plotH} />
                {GROUPS.map((g) => {
                  const val = b.groups[g.key];
                  if (val <= 0) return null;
                  const h = (val / maxVal) * plotH;
                  yCursor -= h;
                  if (h < 1.2) return null;
                  return <rect key={g.key} className={g.key} x={cx} y={yCursor} width={colW} height={h} rx={1.5} />;
                })}
                {(idx === 0 || idx === buckets.length - 1 || idx % xStep === 0) && (
                  <text
                    className="plot-tick"
                    x={idx === 0 ? cx : idx === buckets.length - 1 ? cx + colW : cx + colW / 2}
                    y={H - 6}
                    textAnchor={idx === 0 ? "start" : idx === buckets.length - 1 ? "end" : "middle"}
                  >
                    {b.tick}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        <div className="readout" aria-live="polite">
          <span className="readout-lead">
            {!activeBucket && <span className="micro-tag">Peak</span>}
            <strong>{shownBucket.label}</strong>
            <strong>{dollars(shownBucket.total)}</strong>
          </span>
          <span className="readout-parts">
            {GROUPS.filter((g) => shownBucket.groups[g.key] > 0).map((g) => (
              <span key={g.key} className="readout-item">
                <i className={`sw ${g.key}`} aria-hidden="true" />
                <span>{g.shortLabel}</span>
                <b>{dollars(shownBucket.groups[g.key])}</b>
              </span>
            ))}
          </span>
        </div>
      </div>
    </section>
  );
}
