import { useRef } from "react";
import { useWidth } from "../hooks/useWidth";
import { GROUPS } from "../lib/costs";
import { axisDollars } from "../lib/format";
import type { Bucket, BucketUnit } from "./timeline-buckets";

/** In a wide box the chart is one drawing that scales. In a narrow one that would shrink its labels past reading, so
 * it is drawn at the box's own width, with as many dates as fit. */
const WIDE = { W: 1120, H: 220, padL: 56, dates: 7 };
const NARROW_BELOW = 900;
const padR = 12;
const padT = 14;
const padB = 28;
/** Room for a date before the last one, which ends at the edge. */
const DATE_ROOM = 64;

function geometry(width: number) {
  if (width >= NARROW_BELOW) return WIDE;
  const W = Math.max(200, width);
  const padL = 44;
  return { W, H: 160, padL, dates: Math.max(2, Math.min(7, Math.floor((W - padL - padR) / DATE_ROOM))) };
}

interface TimelineChartProps {
  buckets: Bucket[];
  unit: BucketUnit;
  /** The index of the lit column. */
  hovered: number | null;
  onHover: (index: number) => void;
}

/** One stacked column per bucket. */
export function TimelineChart({ buckets, unit, hovered, onHover }: TimelineChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const { W, H, padL, dates } = geometry(useWidth(svgRef, WIDE.W));
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxVal = Math.max(0.01, ...buckets.map((b) => b.total));
  const band = plotW / buckets.length;
  const colW = Math.max(3, Math.min(34, band * 0.68));
  const xStep = Math.max(1, Math.ceil(buckets.length / dates));

  const last = buckets.length - 1;
  const hasDate = (idx: number) =>
    idx === 0 || idx === last || (idx % xStep === 0 && (last - idx) * band >= DATE_ROOM);

  return (
    <svg ref={svgRef} className="columns" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Spend by ${unit}`}>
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
        const dimmed = hovered !== null && hovered !== idx;
        return (
          <g
            key={b.key}
            className={`plot-col${dimmed ? " dim" : ""}${hovered === idx ? " on" : ""}`}
            onPointerEnter={() => onHover(idx)}
            onClick={() => onHover(idx)}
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
            {hasDate(idx) && (
              <text
                className="plot-tick"
                x={idx === 0 ? cx : idx === last ? cx + colW : cx + colW / 2}
                y={H - 6}
                textAnchor={idx === 0 ? "start" : idx === last ? "end" : "middle"}
              >
                {b.tick}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
