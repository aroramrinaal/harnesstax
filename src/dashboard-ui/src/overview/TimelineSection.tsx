import { useMemo, useState } from "react";
import { SegmentedSwitch } from "../components/SegmentedSwitch";
import { GROUPS } from "../lib/costs";
import { dollars } from "../lib/format";
import { TimelineChart } from "./TimelineChart";
import { buildBuckets, rangeOptionsFor, type RangeKey } from "./timeline-buckets";

interface TimelineSectionProps {
  days: Record<string, Record<string, number>>;
}

export function TimelineSection({ days }: TimelineSectionProps) {
  const rangeOptions = useMemo(() => rangeOptionsFor(days), [days]);
  const [range, setRange] = useState<RangeKey>("all");
  const effectiveRange: RangeKey = rangeOptions.some((o) => o.value === range) ? range : "all";
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const { buckets, unit } = useMemo(() => buildBuckets(days, effectiveRange), [days, effectiveRange]);
  if (!buckets.length) return null;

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
        <TimelineChart buckets={buckets} unit={unit} hovered={hoveredIdx} onHover={setHoveredIdx} />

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
