import { useId, useMemo, useRef, useState } from "react";
import { useWidth } from "../hooks/useWidth";
import { dollars, shortNumber } from "../lib/format";
import type { CompactionEvent, ContextGrowth } from "../types";

interface ContextRampProps {
  growth: ContextGrowth;
  compactionEvents?: CompactionEvent[];
  unit?: string;
  title?: string;
}

interface SeriesPoint {
  index: number;
  callFrom: number;
  callTo: number;
  prefix: number;
  context: number;
  rest: number;
  total: number;
}

/**
 * Architectural SVG of call-by-call prompt token growth (`growth.series`) with real compaction sawtooths,
 * fixed-prefix floor, crossover call pin (RQ3), and interactive hover inspection. Falls back to the
 * 3-point curve when a legacy payload omits `series`.
 */
export function ContextRamp({ growth, compactionEvents = [], unit = "$", title = "Context growth" }: ContextRampProps) {
  const gradId = useId();
  const prefGradId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverComp, setHoverComp] = useState<number | null>(null);

  // Drawn at the card's own width, so that the labels keep one size in every layout.
  const W = Math.max(240, useWidth(svgRef, 440));

  const first = Math.max(1, growth.first_input);
  const last = Math.max(1, growth.last_input);
  const ratio = last / first;

  const points = useMemo<SeriesPoint[]>(() => {
    const s = growth.series;
    if (!s || s.prefix.length < 2) return [];
    const per = Math.max(1, s.per || 1);
    return s.prefix.map((p, i) => {
      const c = s.context[i] ?? 0;
      const r = s.rest[i] ?? 0;
      const callFrom = i * per + 1;
      const callTo = Math.min(growth.calls, (i + 1) * per);
      return { index: i, callFrom, callTo, prefix: p, context: c, rest: r, total: p + c + r };
    });
  }, [growth.series, growth.calls]);

  const peak = Math.max(first, last, growth.max_input, ...points.map((p) => p.total));
  const hasPeak = peak > last * 1.05;

  const H = 140;
  const padX = 16;
  const padT = 24;
  const padB = 26;
  const plotW = W - padX * 2;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;
  const yOf = (v: number) => baseY - (Math.max(0, v) / Math.max(1, peak)) * plotH;
  const xStart = padX;
  const xEnd = W - padX;
  const xOfCall = (callNum: number) =>
    growth.calls > 1
      ? xStart + plotW * Math.max(0, Math.min(1, (callNum - 1) / (growth.calls - 1)))
      : xStart;

  const hasSeries = points.length >= 2;
  const xOfPoint = (i: number) =>
    points.length > 1 ? xStart + (plotW * i) / (points.length - 1) : xStart;

  // Build real call-by-call paths when series is present; else keep legacy 3-point curve.
  let linePath: string;
  let areaPath: string;
  let prefixLinePath = "";
  let prefixAreaPath = "";
  let peakX = hasPeak ? xStart + plotW * 0.66 : xEnd;
  let peakY = yOf(peak);

  if (hasSeries) {
    const coords = points.map((p, i) => [xOfPoint(i), yOf(p.total)] as const);
    linePath = coords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    areaPath = `${linePath} L${xEnd.toFixed(1)},${baseY.toFixed(1)} L${xStart.toFixed(1)},${baseY.toFixed(1)} Z`;

    const prefCoords = points.map((p, i) => [xOfPoint(i), yOf(p.prefix)] as const);
    prefixLinePath = prefCoords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    prefixAreaPath = `${prefixLinePath} L${xEnd.toFixed(1)},${baseY.toFixed(1)} L${xStart.toFixed(1)},${baseY.toFixed(1)} Z`;

    let peakIdx = 0;
    for (let i = 1; i < points.length; i++) {
      if (points[i]!.total > points[peakIdx]!.total) peakIdx = i;
    }
    peakX = coords[peakIdx]![0];
    peakY = coords[peakIdx]![1];
  } else {
    const yFirst = yOf(first);
    const yLast = yOf(last);
    linePath = hasPeak
      ? `M${xStart},${yFirst.toFixed(1)} C${(xStart + plotW * 0.35).toFixed(1)},${yFirst.toFixed(1)} ${(peakX - plotW * 0.16).toFixed(1)},${peakY.toFixed(1)} ${peakX.toFixed(1)},${peakY.toFixed(1)} C${(peakX + plotW * 0.12).toFixed(1)},${peakY.toFixed(1)} ${(xEnd - plotW * 0.12).toFixed(1)},${yLast.toFixed(1)} ${xEnd},${yLast.toFixed(1)}`
      : `M${xStart},${yFirst.toFixed(1)} C${(xStart + plotW * 0.45).toFixed(1)},${yFirst.toFixed(1)} ${(xStart + plotW * 0.55).toFixed(1)},${yLast.toFixed(1)} ${xEnd},${yLast.toFixed(1)}`;
    areaPath = `${linePath} L${xEnd},${baseY} L${xStart},${baseY} Z`;
  }

  const yFirst = yOf(first);
  const yLast = yOf(last);
  const xCross =
    growth.crossover_call && growth.calls > 1
      ? Math.max(xStart + 28, Math.min(xEnd - 28, xOfCall(growth.crossover_call)))
      : null;

  // Map compaction events to chart x positions (placed at the drop boundary between before_call and after_call).
  const plottedCompactions = useMemo(() => {
    if (!compactionEvents.length || growth.calls < 1) return [];
    return compactionEvents.map((ev, idx) => {
      const boundary =
        ev.after_call != null && ev.before_call > 0
          ? (ev.before_call + ev.after_call) / 2
          : ev.after_call ?? Math.max(1, ev.before_call);
      const x = xOfCall(boundary);
      return { ev, idx, x };
    });
  }, [compactionEvents, growth.calls, W]);

  const hoveredPoint = hoverIdx !== null ? points[hoverIdx] : undefined;
  const hoveredCompaction = hoverComp !== null ? compactionEvents[hoverComp] : undefined;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!hasSeries || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const frac = Math.max(0, Math.min(1, (relX - xStart) / Math.max(1, plotW)));
    const idx = Math.round(frac * (points.length - 1));
    setHoverIdx(idx);
    setHoverComp(null);
  };

  const callLabel = (pt: SeriesPoint) =>
    pt.callFrom === pt.callTo ? `call #${pt.callFrom}` : `calls #${pt.callFrom}–${pt.callTo}`;

  return (
    <div className="ramp-card">
      <div className="ramp-head">
        {hoveredCompaction ? (
          <span className="ramp-hover">
            <b>{hoveredCompaction.stage === "mask" ? "Mask" : "Summary"}</b>
            {hoveredCompaction.after_call ? ` before #${hoveredCompaction.after_call}` : " (end)"}
            {hoveredCompaction.before > 0 && hoveredCompaction.after != null && (
              <>
                {"  "}
                <b>{shortNumber(hoveredCompaction.before)}→{shortNumber(hoveredCompaction.after)}</b>
                {hoveredCompaction.freed > 0 && ` (−${shortNumber(hoveredCompaction.freed)})`}
              </>
            )}
            {hoveredCompaction.stage === "mask" && hoveredCompaction.masked > 0 && (
              `  ${hoveredCompaction.masked} cleared`
            )}
            {hoveredCompaction.stage === "summary" && hoveredCompaction.replaced != null && (
              `  ${hoveredCompaction.replaced} replaced${hoveredCompaction.kept ? `, ${hoveredCompaction.kept} kept` : ""}`
            )}
          </span>
        ) : hoveredPoint ? (
          <span className="ramp-hover">
            <b>{callLabel(hoveredPoint)}</b>
            {"  "}
            <b>{shortNumber(hoveredPoint.total)}</b> tok
            {"  "}
            {shortNumber(hoveredPoint.prefix)} prefix, {shortNumber(hoveredPoint.context)} context
          </span>
        ) : (
          <span className="ramp-title">{title}</span>
        )}
        <span className="ramp-mult">{ratio.toFixed(1)}×</span>
      </div>

      <svg
        ref={svgRef}
        className="ramp-svg"
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Context grew ${ratio.toFixed(1)}x from ${shortNumber(first)} to ${shortNumber(last)} tokens`}
        onPointerMove={onMove}
        onPointerLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d97757" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#d97757" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={prefGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4d6bfe" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#4d6bfe" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {/* Baseline & axis */}
        {!hasSeries && (
          <line className="ramp-base" x1={xStart} y1={yFirst} x2={xEnd} y2={yFirst} strokeDasharray="3 4" />
        )}
        <line className="plot-axis" x1={xStart} y1={baseY} x2={xEnd} y2={baseY} />

        {/* Total context curve */}
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path d={linePath} fill="none" stroke="#d97757" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />

        {/* Fixed prefix layer underneath when real series is available */}
        {hasSeries && (
          <>
            <path d={prefixAreaPath} fill={`url(#${prefGradId})`} />
            <path d={prefixLinePath} fill="none" stroke="rgba(77, 107, 254, 0.55)" strokeWidth="1" strokeDasharray="2 3" />
          </>
        )}

        {/* Compaction drop markers (Stage-1 mask & Stage-2 summary) */}
        {plottedCompactions.map(({ ev, idx, x }) => {
          const isSummary = ev.stage === "summary";
          const isLit = hoverComp === idx;
          const tooCloseToCross = xCross !== null && Math.abs(x - xCross) < 34;
          return (
            <g key={idx} className={`ramp-comp${isSummary ? " is-summary" : " is-mask"}${isLit ? " is-lit" : ""}`}>
              <line
                x1={x}
                y1={padT - 4}
                x2={x}
                y2={baseY}
                stroke={isSummary ? (isLit ? "#fafafa" : "rgba(250, 250, 250, 0.6)") : (isLit ? "#e6edf3" : "rgba(230, 237, 243, 0.28)")}
                strokeWidth={isLit ? 1.6 : 1}
                strokeDasharray={isSummary ? "3 2" : "2 3"}
              />
              {!tooCloseToCross && (
                <text
                  className={`ramp-comp-tag${isSummary ? " is-summary" : ""}`}
                  x={x}
                  y={12}
                  textAnchor="middle"
                >
                  {isSummary ? "S" : "M"}
                </text>
              )}
            </g>
          );
        })}

        {/* Crossover vertical marker */}
        {xCross !== null && (
          <g>
            <line x1={xCross} y1={padT - 6} x2={xCross} y2={baseY} stroke="#4d6bfe" strokeWidth="1.2" strokeDasharray="2 3" />
            <text className="ramp-pin" x={xCross} y={12} textAnchor="middle">
              crossover #{growth.crossover_call}
            </text>
          </g>
        )}

        {/* Hover crosshair */}
        {hoveredPoint && (
          <g pointerEvents="none">
            <line
              x1={xOfPoint(hoveredPoint.index)}
              y1={padT - 4}
              x2={xOfPoint(hoveredPoint.index)}
              y2={baseY}
              stroke="rgba(255, 255, 255, 0.35)"
              strokeWidth="1"
            />
            <circle
              cx={xOfPoint(hoveredPoint.index)}
              cy={yOf(hoveredPoint.total)}
              r="4"
              fill="#d97757"
              stroke="#080808"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* Endpoints & true peak */}
        <circle cx={xStart} cy={yFirst} r="3.2" fill="#4d6bfe" />
        {hasPeak && <circle cx={peakX} cy={peakY} r="3.2" fill="#e6edf3" />}
        <circle cx={xEnd} cy={yLast} r="3.2" fill="#d97757" />

        <text className="plot-tick" x={xStart} y={H - 6} textAnchor="start">
          call 1 ({shortNumber(first)})
        </text>
        <text className="plot-tick" x={xEnd} y={H - 6} textAnchor="end">
          call {growth.calls} ({shortNumber(last)})
        </text>
      </svg>

      <div className="ramp-foot">
        <span>
          <i className="sw prefix" aria-hidden="true" />
          Prefix <b>{dollars(growth.prefix_cost)}</b>
        </span>
        <span>
          <i className="sw context" aria-hidden="true" />
          Context <b>{dollars(growth.context_cost)}</b>
        </span>
        {hasPeak && (
          <span>
            <i className="dot-peak" aria-hidden="true" />
            Peak <b>{shortNumber(peak)}</b>
          </span>
        )}
        <span className="muted">
          {growth.crossover_call ? `overtook at #${growth.crossover_call}` : "prefix led"}
        </span>
      </div>

      {compactionEvents.length > 0 && (
        <div className="ramp-compactions" onPointerLeave={() => setHoverComp(null)}>
          {compactionEvents.map((ev, idx) => {
            const isSummary = ev.stage === "summary";
            const range = ev.before > 0 && ev.after != null ? `${shortNumber(ev.before)}→${shortNumber(ev.after)}` : "";
            const at = ev.after_call != null ? `#${ev.after_call}` : ev.manual ? "manual" : "";
            return (
              <span
                key={idx}
                className={`ramp-chip${isSummary ? " is-summary" : ""}${hoverComp === idx ? " is-lit" : ""}`}
                onPointerEnter={() => {
                  setHoverComp(idx);
                  setHoverIdx(null);
                }}
              >
                <span className="ramp-chip-stage">{isSummary ? "S" : "M"}</span>
                {at && <span className="ramp-chip-at">{at}</span>}
                {range && <b>{range}</b>}
                {isSummary && ev.cost > 0 && unit === "$" && (
                  <span title="Summary request cost including output">{ev.cost < 0.01 ? `$${ev.cost.toFixed(6)}` : dollars(ev.cost)}</span>
                )}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
