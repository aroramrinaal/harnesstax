import { useMemo, useState } from "react";
import { dollars, percent } from "../lib/format";
import type { GroupKey } from "../types";
import { placeParts, type TreemapLeaf } from "./treemap-layout";

/** Names for narrow tiles. */
const SHORT_PART_LABELS: Record<string, string> = {
  tool_defs: "Tool defs",
  system: "System",
  harness_prompt: "Prefix",
  instructions: "Instructions",
  user: "User",
  tool_output: "Tool outputs",
  agent_message: "Agent msgs",
  response: "Responses",
  reasoning: "Reasoning",
  summary: "Summaries",
  compaction: "Compaction",
  unlogged: "Unlogged",
  output: "Output",
};

interface CostTreemapProps {
  parts: Record<string, number>;
  total: number;
  neverCalledCost: number;
  activeGroup: GroupKey | null;
  onHoverGroup: (group: GroupKey | null) => void;
}

export function CostTreemap({
  parts,
  total,
  neverCalledCost,
  activeGroup,
  onHoverGroup,
}: CostTreemapProps) {
  const [hoveredLeaf, setHoveredLeaf] = useState<TreemapLeaf | null>(null);

  const placed = useMemo(() => placeParts(parts, total, neverCalledCost), [parts, total, neverCalledCost]);
  if (!placed.length) return null;

  const focusLeaf = hoveredLeaf ?? placed.reduce((best, l) => (l.cost > best.cost ? l : best), placed[0]!);

  return (
    <div
      className="tmap-shell"
      onPointerLeave={() => {
        setHoveredLeaf(null);
        onHoverGroup(null);
      }}
    >
      <div className={`tmap-canvas${activeGroup ? " dim" : ""}`} role="img" aria-label="Proportional cost treemap">
        {placed.map((leaf) => {
          const area = leaf.rect.w * leaf.rect.h;
          const showLabel = leaf.rect.w >= 17 && leaf.rect.h >= 16 && area >= 380;
          const showCost = leaf.rect.w >= 20 && leaf.rect.h >= 24 && area >= 560;
          const tileTitle = leaf.rect.w < 26 ? (SHORT_PART_LABELS[leaf.id] ?? leaf.label) : leaf.label;
          const isLit = activeGroup === leaf.group;
          const isExact = hoveredLeaf?.id === leaf.id;
          const wasteRatio = leaf.wasteCost && leaf.cost > 0 ? Math.min(1, leaf.wasteCost / leaf.cost) : 0;

          return (
            <div
              key={leaf.id}
              className={`tmap-tile ${leaf.group}${isLit ? " lit" : ""}${isExact ? " exact" : ""}`}
              style={{
                left: `${leaf.rect.x}%`,
                top: `${leaf.rect.y}%`,
                width: `${leaf.rect.w}%`,
                height: `${leaf.rect.h}%`,
              }}
              onPointerEnter={() => {
                setHoveredLeaf(leaf);
                onHoverGroup(leaf.group);
              }}
              onClick={() => {
                setHoveredLeaf(leaf);
                onHoverGroup(leaf.group);
              }}
            >
              {wasteRatio > 0 && (
                <span
                  className="tmap-waste-strip"
                  style={{ width: `${Math.max(4, wasteRatio * 100)}%` }}
                  aria-hidden="true"
                />
              )}
              {showLabel && (
                <div className="tmap-copy">
                  <span className="tmap-name">{tileTitle}</span>
                  {showCost && (
                    <span className="tmap-val">
                      <span>{percent(leaf.share)}</span>
                      <span>{dollars(leaf.cost)}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="tmap-foot" aria-live="polite">
        <span className="tmap-read">
          <span className={`sw ${focusLeaf.group}`} aria-hidden="true" />
          <strong>{focusLeaf.label}</strong>
          <span className="muted">({focusLeaf.groupLabel})</span>
          <b>{dollars(focusLeaf.cost)}</b>
          <span className="muted">{percent(focusLeaf.share)}</span>
          {focusLeaf.wasteCost ? (
            <span className="tmap-waste-note">{dollars(focusLeaf.wasteCost)} never called</span>
          ) : null}
        </span>
      </div>
    </div>
  );
}
