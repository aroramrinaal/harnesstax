import { percent, dollars, shortNumber } from "../lib/format";
import type { GroupKey, HarnessChoice } from "../types";

interface SignalCardsProps {
  active: HarnessChoice;
  activeGroup: GroupKey | null;
  onHoverGroup: (group: GroupKey | null) => void;
}

interface Signal {
  label: string;
  /** The colour class of its swatch and figure. */
  tone: GroupKey | "waste";
  cost: number;
  note: string;
  /** The group it lights up elsewhere on the page. */
  group: GroupKey;
  lit: boolean;
}

/** The system prompt and tools a harness sends, in tokens: known for one harness, not for a mix. */
function prefixTokens({ key, name, sum }: HarnessChoice): number | undefined {
  if (key !== "all") return sum.prefix_tokens[name];
  const all = Object.values(sum.prefix_tokens);
  return all.length === 1 ? all[0] : undefined;
}

export function SignalCards({ active, activeGroup, onHoverGroup }: SignalCardsProps) {
  const { sum } = active;
  const total = sum.total || 0;
  const shareOf = (cost: number) => (total > 0 ? cost / total : 0);

  const outputCost = sum.groups.output ?? 0;
  const toolOutputs = sum.parts.tool_output ?? 0;
  const unused = sum.never_called_cost ?? 0;
  const reasoning = outputCost > 0 && sum.reasoning > 0 ? sum.reasoning / outputCost : 0;
  const prefix = prefixTokens(active);
  const contextLed = `${sum.context_led}/${sum.sessions} context-led`;

  const signals: Signal[] = [
    {
      label: "Context",
      tone: "context",
      cost: sum.groups.context ?? 0,
      note: toolOutputs > 0 ? `${percent(shareOf(toolOutputs))} tool outputs` : contextLed,
      group: "context",
      lit: activeGroup === "context",
    },
    {
      label: "Prefix",
      tone: "prefix",
      cost: sum.groups.prefix ?? 0,
      note: prefix ? `${shortNumber(prefix)} median tok` : contextLed,
      group: "prefix",
      lit: activeGroup === "prefix",
    },
    {
      label: "Output",
      tone: "output",
      cost: outputCost,
      note: reasoning > 0 ? `${percent(reasoning)} reasoning` : "tokens generated",
      group: "output",
      lit: activeGroup === "output",
    },
    unused > 0
      ? {
          label: "Unused",
          tone: "waste",
          cost: unused,
          note: "declared, 0 calls",
          group: "prefix",
          lit: activeGroup === "prefix",
        }
      : {
          label: "User",
          tone: "user",
          cost: sum.groups.user ?? 0,
          note: "input typed",
          group: "user",
          lit: false,
        },
  ];

  return (
    <div className="signal-grid" onPointerLeave={() => onHoverGroup(null)}>
      {signals.map((s, i) => (
        <button
          key={i}
          type="button"
          className={`sig-card${s.lit ? " lit" : ""}`}
          onPointerEnter={() => onHoverGroup(s.group)}
        >
          <span className="sig-top">
            <span className={`sw ${s.tone}`} aria-hidden="true" />
            <span className="sig-label">{s.label}</span>
            <span className="sig-money">{dollars(s.cost)}</span>
          </span>
          <span className={`sig-val ${s.tone}-ink`}>{percent(shareOf(s.cost))}</span>
          <span className="sig-sub">{s.note}</span>
        </button>
      ))}
    </div>
  );
}
