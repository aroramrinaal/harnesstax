import { useMemo, useState, type MouseEvent } from "react";
import { dollars, shortDate } from "../format";
import { GROUPS, type GroupKey, type HarnessChoice } from "../types";
import { SectionHead } from "./SectionHead";

interface TimelineChartProps {
  choices: HarnessChoice[];
  allDays: Record<string, Record<string, number>>;
}

interface Bucket {
  label: string;
  key: string;
  groups: Record<GroupKey, number>;
  total: number;
}

function buildBuckets(days: Record<string, Record<string, number>>, allKeys: string[]): Bucket[] {
  if (!allKeys.length) return [];
  const first = new Date(`${allKeys[0]}T00:00:00Z`);
  const last = new Date(`${allKeys[allKeys.length - 1]}T00:00:00Z`);
  const spanDays = Math.round((last.getTime() - first.getTime()) / 86_400_000) + 1;
  const weekly = spanDays > 60;

  const map = new Map<string, Bucket>();
  const cursor = new Date(first);
  while (cursor <= last) {
    const iso = cursor.toISOString().slice(0, 10);
    let bKey = iso;
    if (weekly) {
      const dow = (cursor.getUTCDay() + 6) % 7; // Monday start
      const mon = new Date(cursor.getTime() - dow * 86_400_000);
      bKey = mon.toISOString().slice(0, 10);
    }
    if (!map.has(bKey)) {
      map.set(bKey, {
        key: bKey,
        label: weekly ? `Week of ${shortDate(bKey)}` : shortDate(bKey),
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
  return [...map.values()];
}

export function TimelineChart({ choices, allDays }: TimelineChartProps) {
  const [picked, setPicked] = useState(choices[0]?.key ?? "all");
  const [showTable, setShowTable] = useState(false);
  const [tip, setTip] = useState<{ x: number; y: number; bucket: Bucket } | null>(null);

  const allKeys = useMemo(() => Object.keys(allDays).sort(), [allDays]);
  const active = choices.find((c) => c.key === picked) ?? choices[0];
  const buckets = useMemo(() => (active ? buildBuckets(active.sum.days, allKeys) : []), [active, allKeys]);

  if (!active || buckets.length === 0) return null;

  const W = 880, H = 224, padL = 64, padR = 12, padT = 16, padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxVal = Math.max(0.01, ...buckets.map((b) => b.total));
  const band = plotW / buckets.length;
  const colW = Math.max(4, Math.min(36, band * 0.68));
  const yTicks = [0, maxVal * 0.5, maxVal];
  const xStep = Math.max(1, Math.ceil(buckets.length / 6));

  const onMove = (e: MouseEvent, bucket: Bucket) => {
    setTip({ x: Math.min(window.innerWidth - 260, e.clientX + 12), y: e.clientY + 12, bucket });
  };

  return (
    <section id="time" aria-labelledby="time-title">
      <SectionHead
        id="time"
        title={buckets.length > 60 ? "Cost by week" : "Cost by day"}
        choices={choices}
        selected={active.key}
        onSelect={setPicked}
      />

      <svg className="columns" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cost over time">
        {yTicks.map((v, i) => {
          const y = padT + plotH - (v / maxVal) * plotH;
          return (
            <g key={i}>
              <line className={i === 0 ? "axis" : "grid"} x1={padL} y1={y} x2={W - padR} y2={y} />
              <text className="tick" x={padL - 8} y={y + 4} textAnchor="end">{dollars(v)}</text>
            </g>
          );
        })}

        {buckets.map((b, idx) => {
          const cx = padL + idx * band + (band - colW) / 2;
          let yCursor = padT + plotH;
          return (
            <g
              key={b.key}
              className="col"
              onMouseMove={(e) => onMove(e, b)}
              onMouseLeave={() => setTip(null)}
            >
              <rect className="hit" x={padL + idx * band} y={padT} width={band} height={plotH} />
              {GROUPS.map((g) => {
                const val = b.groups[g.key];
                if (val <= 0) return null;
                const h = (val / maxVal) * plotH;
                yCursor -= h;
                if (h < 1.5) return null;
                return <rect key={g.key} className={g.key} x={cx} y={yCursor} width={colW} height={h} rx={1.5} />;
              })}
              {(idx === 0 || idx === buckets.length - 1 || idx % xStep === 0) && (
                <text
                  className="tick x"
                  x={idx === 0 ? cx : idx === buckets.length - 1 ? cx + colW : cx + colW / 2}
                  y={H - 8}
                  textAnchor={idx === 0 ? "start" : idx === buckets.length - 1 ? "end" : "middle"}
                >
                  {b.key.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {tip && (
        <div className="tooltip" style={{ left: tip.x, top: tip.y }} role="tooltip">
          <div className="tip-head">{tip.bucket.label} · {dollars(tip.bucket.total)}</div>
          {[...GROUPS].reverse().map((g) => {
            const v = tip.bucket.groups[g.key];
            if (v <= 0) return null;
            return (
              <div key={g.key} className="tip-row">
                <i className={`key ${g.key}`} />
                <b>{dollars(v)}</b>
                <span>{g.label}</span>
              </div>
            );
          })}
        </div>
      )}

      <button className="more-button" type="button" onClick={() => setShowTable((s) => !s)}>
        {showTable ? "Hide table" : "Show as a table"}
      </button>

      {showTable && (
        <div className="scroll" style={{ marginTop: 10 }}>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                {GROUPS.map((g) => <th key={g.key}>{g.label}</th>)}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {buckets.filter((b) => b.total > 0).map((b) => (
                <tr key={b.key}>
                  <td>{b.label}</td>
                  {GROUPS.map((g) => <td key={g.key}>{b.groups[g.key] > 0 ? dollars(b.groups[g.key]) : "–"}</td>)}
                  <td><b>{dollars(b.total)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
