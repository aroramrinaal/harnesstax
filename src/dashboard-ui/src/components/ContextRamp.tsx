import { useId, useLayoutEffect, useRef, useState } from "react";
import { dollars, shortNumber } from "../format";
import type { SessionReportData } from "../types";

interface ContextRampProps {
  growth: NonNullable<SessionReportData["growth"]>;
  title?: string;
}

/**
 * Minimal architectural SVG showing Call 1 -> Peak -> Last Call prompt token growth,
 * pinning the exact call where accumulated context overtook the fixed prefix (RQ3).
 */
export function ContextRamp({ growth, title = "Context growth" }: ContextRampProps) {
  const gradId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(440);

  // Drawn at the card's own width, so that the labels keep one size in every layout.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => setW(Math.max(240, Math.round(svg.getBoundingClientRect().width)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  const first = Math.max(1, growth.first_input);
  const last = Math.max(1, growth.last_input);
  const peak = Math.max(first, last, growth.max_input);
  const ratio = last / first;
  const hasPeak = peak > last * 1.05;

  const H = 132;
  const padX = 16;
  const padT = 22;
  const padB = 26;
  const plotW = W - padX * 2;
  const plotH = H - padT - padB;
  const yOf = (v: number) => padT + plotH - (v / peak) * plotH;

  const yFirst = yOf(first);
  const yLast = yOf(last);
  const yPeak = yOf(peak);
  const xStart = padX;
  const xEnd = W - padX;
  const xPeak = hasPeak ? xStart + plotW * 0.66 : xEnd;

  const linePath = hasPeak
    ? `M${xStart},${yFirst.toFixed(1)} C${(xStart + plotW * 0.35).toFixed(1)},${yFirst.toFixed(1)} ${(xPeak - plotW * 0.16).toFixed(1)},${yPeak.toFixed(1)} ${xPeak.toFixed(1)},${yPeak.toFixed(1)} C${(xPeak + plotW * 0.12).toFixed(1)},${yPeak.toFixed(1)} ${(xEnd - plotW * 0.12).toFixed(1)},${yLast.toFixed(1)} ${xEnd},${yLast.toFixed(1)}`
    : `M${xStart},${yFirst.toFixed(1)} C${(xStart + plotW * 0.45).toFixed(1)},${yFirst.toFixed(1)} ${(xStart + plotW * 0.55).toFixed(1)},${yLast.toFixed(1)} ${xEnd},${yLast.toFixed(1)}`;
  const areaPath = `${linePath} L${xEnd},${padT + plotH} L${xStart},${padT + plotH} Z`;

  const crossFrac =
    growth.crossover_call && growth.calls > 1
      ? Math.max(0.12, Math.min(0.88, (growth.crossover_call - 1) / (growth.calls - 1)))
      : null;
  const xCross = crossFrac !== null ? xStart + plotW * crossFrac : null;

  return (
    <div className="ramp-card">
      <div className="ramp-head">
        <span className="ramp-title">{title}</span>
        <span className="ramp-mult">{ratio.toFixed(1)}×</span>
      </div>

      <svg
        ref={svgRef}
        className="ramp-svg"
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Context grew ${ratio.toFixed(1)}x from ${shortNumber(first)} to ${shortNumber(last)} tokens`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d97757" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#d97757" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Fixed prefix baseline */}
        <line className="ramp-base" x1={xStart} y1={yFirst} x2={xEnd} y2={yFirst} strokeDasharray="3 4" />
        <line className="plot-axis" x1={xStart} y1={padT + plotH} x2={xEnd} y2={padT + plotH} />

        {/* Growth curve */}
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path d={linePath} fill="none" stroke="#d97757" strokeWidth="2" strokeLinecap="round" />

        {/* Crossover vertical marker */}
        {xCross !== null && (
          <g>
            <line x1={xCross} y1={padT - 6} x2={xCross} y2={padT + plotH} stroke="#4d6bfe" strokeWidth="1.2" strokeDasharray="2 3" />
            <text className="ramp-pin" x={xCross} y={12} textAnchor="middle">
              crossover #{growth.crossover_call}
            </text>
          </g>
        )}

        {/* Endpoints */}
        <circle cx={xStart} cy={yFirst} r="3.5" fill="#4d6bfe" />
        {hasPeak && <circle cx={xPeak} cy={yPeak} r="3.5" fill="#e6edf3" />}
        <circle cx={xEnd} cy={yLast} r="3.5" fill="#d97757" />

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
    </div>
  );
}
