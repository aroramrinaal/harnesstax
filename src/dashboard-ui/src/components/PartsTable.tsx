import { dollars, percent } from "../format";
import { GROUPS, PART_LABELS, PART_ORDER, partGroup, type GroupKey } from "../types";

interface PartsTableProps {
  parts: Record<string, number>;
  reasoning: number;
  total: number;
  neverCalledCost?: number;
}

interface Row {
  group: GroupKey;
  depth: 0 | 1 | 2;
  label: string;
  cost: number;
  waste?: boolean;
}

export function PartsTable({ parts, reasoning, total, neverCalledCost = 0 }: PartsTableProps) {
  const rows: Row[] = [];
  let maxGroup: GroupKey | null = null;
  let maxGroupCost = -1;

  for (const g of GROUPS) {
    const shown = PART_ORDER.filter((p) => partGroup(p) === g.key && (parts[p] ?? 0) > 0);
    if (!shown.length) continue;
    const gCost = shown.reduce((acc, p) => acc + (parts[p] ?? 0), 0);
    if (gCost > maxGroupCost) {
      maxGroupCost = gCost;
      maxGroup = g.key;
    }
    let label = g.label;
    if (g.key === "output" && reasoning > 0 && (parts.output ?? 0) > 0) {
      label += ` (${Math.round((reasoning / (parts.output ?? 1)) * 100)}% reasoning)`;
    }
    rows.push({ group: g.key, depth: 0, label, cost: gCost });
    for (const p of shown) {
      const pLabel = PART_LABELS[p] ?? p;
      if (pLabel !== g.label) {
        rows.push({ group: g.key, depth: 1, label: pLabel, cost: parts[p] ?? 0 });
      }
      if (p === "tool_defs" && neverCalledCost > 0) {
        rows.push({ group: g.key, depth: 2, label: "never called", cost: neverCalledCost, waste: true });
      }
    }
  }

  return (
    <div className="scroll">
      <table className="parts">
        <thead>
          <tr>
            <th>Part</th>
            <th>Cost</th>
            <th>Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const cls = r.waste ? "source waste" : r.depth === 0 ? "group" : r.depth === 1 ? "sub" : "source";
            const share = total > 0 ? r.cost / total : 0;
            const highlight = r.depth === 0 && r.group === maxGroup;
            return (
              <tr key={`${r.group}-${r.label}-${i}`} className={cls}>
                <td className={r.depth === 0 ? "lead" : undefined}>
                  {r.depth === 0 && <i className={`sw ${r.group}`} aria-hidden="true" />}
                  {r.waste && <i className="dot waste" aria-hidden="true" />}
                  {r.label}
                </td>
                <td>{dollars(r.cost)}</td>
                <td>
                  {highlight ? (
                    <span className={`pill ${r.group}`}>{percent(share)}</span>
                  ) : (
                    percent(share)
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
