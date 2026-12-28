import type { ReactNode } from "react";
import { dollars, percent } from "../lib/format";
import { GROUPS } from "../lib/costs";
import type { GroupKey } from "../types";

interface CostBandProps {
  groups: Record<string, number>;
  total: number;
  active: GroupKey | null;
  onActive: (group: GroupKey | null) => void;
  /** The session page's ribbon, or the taller band of an inspector. */
  variant: "ribbon" | "inspector";
  /** Added to the end of the key. */
  extraKey?: ReactNode;
}

const VARIANTS = {
  ribbon: { wrap: "ribbon-wrap", bar: "ribbon-bar", segment: "ribbon-seg", labelFrom: 0.09 },
  inspector: { wrap: "modal-band-wrap", bar: "modal-band", segment: "mseg", labelFrom: 0.1 },
};

/** The cost groups as one stacked bar, over a key that turns into the hovered group's figures. */
export function CostBand({ groups, total, active, onActive, variant, extraKey }: CostBandProps) {
  const names = VARIANTS[variant];
  const isRibbon = variant === "ribbon";
  const present = GROUPS.filter((g) => (groups[g.key] ?? 0) > 0);
  const shareOf = (key: GroupKey) => (total > 0 ? (groups[key] ?? 0) / total : 0);
  const activeInfo = active ? GROUPS.find((g) => g.key === active) : undefined;

  const figures = activeInfo && (
    <span className="readout-item">
      <i className={`sw ${activeInfo.key}`} />
      <strong>{activeInfo.label}</strong>
      <b>{dollars(groups[activeInfo.key] ?? 0)}</b>
      <span className="muted">({percent(shareOf(activeInfo.key))})</span>
    </span>
  );

  return (
    <div className={names.wrap} onPointerLeave={() => onActive(null)}>
      <div
        className={`${names.bar}${active ? " dim" : ""}`}
        {...(isRibbon && { role: "img", "aria-label": "Session cost distribution" })}
      >
        {total > 0 &&
          present.map((g) => {
            const share = shareOf(g.key);
            return (
              <div
                key={g.key}
                className={`${names.segment} ${g.key}${active === g.key ? " on" : ""}`}
                style={{ flexGrow: share * 100, flexBasis: 0 }}
                onPointerEnter={() => onActive(g.key)}
              >
                {share >= names.labelFrom ? percent(share) : ""}
              </div>
            );
          })}
      </div>

      <div className="readout compact" aria-live={isRibbon ? "polite" : undefined}>
        {figures ? (
          isRibbon ? <span className="readout-parts">{figures}</span> : figures
        ) : (
          <span className="readout-key">
            {present.map((g) => (
              <span
                key={g.key}
                className={`readout-item${isRibbon ? " interactive" : ""}`}
                onPointerEnter={isRibbon ? () => onActive(g.key) : undefined}
              >
                <i className={`sw ${g.key}`} />
                <span>{g.shortLabel}</span>
                <b>{percent(shareOf(g.key))}</b>
              </span>
            ))}
            {extraKey}
          </span>
        )}
      </div>
    </div>
  );
}
