import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { dateRange, dollars, heroDollars, percent, plural, textOn } from "../format";
import { GROUPS, type GroupKey, type HarnessChoice } from "../types";
import { Dropdown } from "./Dropdown";
import { SegmentedSwitch } from "./SegmentedSwitch";

const NAME_MIN = 128;
const RAIL_MIN = 860;
const GAP = 3;
const RAIL_LINES = 44;
const SLOT_MAX = 176;
const CARD_PAD = 12;

interface SegmentItem {
  key: GroupKey;
  label: string;
  shortLabel: string;
  cost: number;
  share: number;
  color: string;
}

interface CalloutGeom {
  key: GroupKey;
  from: number;
  to: number;
}

function buildCallouts(segments: SegmentItem[], total: number, width: number) {
  if (width < RAIL_MIN || total <= 0) return { slot: 0, items: [] as CalloutGeom[] };
  const usable = width - GAP * Math.max(0, segments.length - 1);
  let x = 0;
  const narrow: { key: GroupKey; centre: number }[] = [];
  for (const seg of segments) {
    const w = (seg.cost / total) * usable;
    if (w < NAME_MIN) narrow.push({ key: seg.key, centre: x + w / 2 });
    x += w + GAP;
  }
  const m = narrow.length;
  const slot = Math.min(SLOT_MAX, width / Math.max(m, 1));
  const items = narrow.map((n, j) => ({
    key: n.key,
    from: n.centre,
    to: width - (m - j - 0.5) * slot,
  }));
  return { slot, items };
}

const curvePath = (c: CalloutGeom) =>
  `M${c.from} 0C${c.from} ${RAIL_LINES * 0.6} ${c.to} ${RAIL_LINES * 0.4} ${c.to} ${RAIL_LINES}V${RAIL_LINES + CARD_PAD}`;

function GroupGlyph({ group, color }: { group: GroupKey; color: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {group === "prefix" && (
        <>
          <rect x="2.5" y="2.5" width="11" height="4" rx="1" />
          <path d="M2.5 10h11M2.5 13.5h7" />
        </>
      )}
      {group === "user" && (
        <>
          <path d="M3 4.5 7 8l-4 3.5" />
          <path d="M8.5 11.5H13" />
        </>
      )}
      {group === "context" && (
        <>
          <path d="M2.5 5 8 2.5 13.5 5 8 7.5 2.5 5Z" />
          <path d="M2.5 8.5 8 11l5.5-2.5" />
          <path d="M2.5 12 8 14.5 13.5 12" />
        </>
      )}
      {group === "other" && (
        <>
          <path d="M3 13 13 3" />
          <path d="M3 7.5 7.5 3" />
          <path d="M8.5 13 13 8.5" />
        </>
      )}
      {group === "output" && (
        <>
          <path d="M4 12 12 4" />
          <path d="M6 4h6v6" />
        </>
      )}
    </svg>
  );
}

interface HeroBandProps {
  active: HarnessChoice;
  choices: HarnessChoice[];
  harnesses: HarnessChoice[];
  onSelectHarness: (key: string) => void;
}

export function HeroBand({ active, choices, harnesses, onSelectHarness }: HeroBandProps) {
  const [hovered, setHovered] = useState<GroupKey | null>(null);
  const [switched, setSwitched] = useState(false);
  const bandRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = bandRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sum = active.sum;
  const segments: SegmentItem[] = useMemo(() => {
    if (sum.total <= 0) return [];
    return GROUPS.map((g) => {
      const cost = sum.groups[g.key] ?? 0;
      return {
        key: g.key,
        label: g.label,
        shortLabel: g.shortLabel,
        cost,
        share: cost / sum.total,
        color: g.color,
      };
    }).filter((s) => s.cost > 0);
  }, [sum]);

  const rail = useMemo(() => buildCallouts(segments, sum.total, width), [segments, sum.total, width]);
  const byKey = useMemo(() => new Map(segments.map((s) => [s.key, s])), [segments]);

  const handleSelect = (key: string) => {
    setHovered(null);
    setSwitched(true);
    onSelectHarness(key);
  };

  const singleHarness = harnesses.length === 1 ? harnesses[0] : null;
  const showHarnessCompare = active.key === "all" && harnesses.length > 1;
  const maxHarnessCost = Math.max(0.01, ...harnesses.map((h) => h.sum.total));

  return (
    <section id="overview" className={switched ? "switching" : undefined} aria-labelledby="hero-total">
      <div className="hero-row">
        <div className="hero-main">
          <h2 id="hero-total" className="hero-total">
            {heroDollars(sum.total)}
          </h2>
          <p className="hero-note">
            <span>{plural(sum.sessions, "session")}</span>
            <span className="sep">·</span>
            <span>{plural(sum.calls, "call")}</span>
            {sum.first && (
              <>
                <span className="sep">·</span>
                <span>{dateRange(sum.first, sum.last)}</span>
              </>
            )}
          </p>
        </div>

        {choices.length > 1 && choices.length <= 4 && (
          <SegmentedSwitch
            label="Filter by harness"
            value={active.key}
            onChange={handleSelect}
            className="hero-switch"
            options={choices.map((c) => ({
              value: c.key,
              label: c.key === "all" ? "All" : c.name,
              dot: c.key === "all" ? undefined : c.color,
            }))}
          />
        )}

        {choices.length > 4 && (
          <Dropdown
            label="Harness"
            value={active.key}
            onChange={handleSelect}
            options={choices.map((c) => ({
              value: c.key,
              label: c.name,
              dot: c.key === "all" ? undefined : c.color,
              meta: dollars(c.sum.total),
            }))}
          />
        )}

        {singleHarness && (
          <div className="single-tag" aria-label={`Harness: ${singleHarness.name}`}>
            <span className="dot-brand" style={{ background: singleHarness.color }} aria-hidden="true" />
            <span>{singleHarness.name}</span>
          </div>
        )}
      </div>

      {/* Full-bleed proportional cost band */}
      <div
        ref={bandRef}
        className={`band${hovered ? " dim" : ""}`}
        aria-label="Cost distribution"
      >
        {segments.map((seg, i) => {
          const isOther = seg.key === "other";
          const fg = isOther ? "#fafafa" : textOn(seg.color);
          return (
            <div
              key={seg.key}
              className={`seg ${seg.key}${hovered === seg.key ? " on" : ""}`}
              style={{
                flexGrow: seg.cost,
                flexBasis: 0,
                color: fg,
                "--d": `${0.08 + i * 0.08}s`,
              } as CSSProperties}
              onPointerEnter={() => setHovered(seg.key)}
              onPointerLeave={() => setHovered(null)}
            >
              <div className={`seg-inner${switched ? " swap" : ""}`}>
                <span className="seg-tag">
                  <GroupGlyph group={seg.key} color={isOther ? "#aeaeae" : seg.color} />
                </span>
                <div className="seg-body">
                  <span className="seg-name">{seg.label}</span>
                  <span className="seg-pct">
                    {percent(seg.share)}
                    <span className="seg-cost"> · {dollars(seg.cost)}</span>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop curved callout rail for narrow segments */}
      <div className={`rail${hovered ? " rail-dim" : ""}`} aria-hidden="true">
        {rail.items.length > 0 && (
          <>
            <svg className="rail-lines" width={width} height={RAIL_LINES} viewBox={`0 0 ${width} ${RAIL_LINES}`}>
              {rail.items.map((c, j) => (
                <path
                  key={c.key}
                  className={hovered === c.key ? "on" : undefined}
                  d={curvePath(c)}
                  pathLength={1}
                  style={{ "--i": j } as CSSProperties}
                />
              ))}
            </svg>
            <div className="callouts">
              {rail.items.map((c, j) => {
                const seg = byKey.get(c.key);
                if (!seg) return null;
                return (
                  <div
                    key={c.key}
                    className={`callout${hovered === c.key ? " on" : ""}`}
                    style={{ width: rail.slot, "--i": j } as CSSProperties}
                    onPointerEnter={() => setHovered(c.key)}
                    onPointerLeave={() => setHovered(null)}
                  >
                    <div className="callout-card">
                      <span className="callout-tile">
                        <GroupGlyph group={seg.key} color={seg.key === "other" ? "#aeaeae" : seg.color} />
                      </span>
                      <span className="callout-name">{seg.label}</span>
                      <span className="callout-stats">
                        <span>{percent(seg.share)}</span>
                        <span className="callout-cost">{dollars(seg.cost)}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Compact legend for screens narrower than 1024px */}
      <ul className="band-legend" aria-label="Cost categories">
        {segments.map((seg) => (
          <li
            key={seg.key}
            className={`blegend-item${hovered === seg.key ? " on" : ""}`}
            onPointerEnter={() => setHovered(seg.key)}
            onPointerLeave={() => setHovered(null)}
          >
            <span className={`sw ${seg.key}`} aria-hidden="true" />
            <span className="blegend-name">{seg.label}</span>
            <span className="blegend-val">
              {dollars(seg.cost)} <span className="muted">({percent(seg.share)})</span>
            </span>
          </li>
        ))}
      </ul>

      {/* Clickable per-harness comparison strip when viewing All */}
      {showHarnessCompare && (
        <div className="hcompare" aria-label="Spend by harness">
          {harnesses.map((h) => {
            const share = sum.total > 0 ? h.sum.total / sum.total : 0;
            const relWidth = Math.max(4, (h.sum.total / maxHarnessCost) * 100);
            return (
              <button
                key={h.key}
                type="button"
                className="hrow"
                onClick={() => handleSelect(h.key)}
              >
                <span className="hrow-name">
                  <span className="dot-brand" style={{ background: h.color }} aria-hidden="true" />
                  <span>{h.name}</span>
                  <span className="hrow-meta">{h.sum.sessions}</span>
                </span>
                <span className="hrow-track" aria-hidden="true">
                  <span className="hrow-stack" style={{ width: `${relWidth}%` }}>
                    {GROUPS.map((g) => {
                      const v = h.sum.groups[g.key] ?? 0;
                      if (v <= 0) return null;
                      return <i key={g.key} className={g.key} style={{ flexGrow: v, flexBasis: 0 }} />;
                    })}
                  </span>
                </span>
                <span className="hrow-cost">{dollars(h.sum.total)}</span>
                <span className="hrow-share">{percent(share)}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
