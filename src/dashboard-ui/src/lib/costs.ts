/** The cost groups and the parts inside them, matching `session.py#group`, and the sums the views share. */
import type { GroupKey, PartRow } from "../types";

export const GROUPS: { key: GroupKey; label: string; shortLabel: string }[] = [
  { key: "prefix", label: "Prefix", shortLabel: "Prefix" },
  { key: "user", label: "User prompts", shortLabel: "User" },
  { key: "context", label: "Accumulated context", shortLabel: "Context" },
  { key: "other", label: "Other", shortLabel: "Other" },
  { key: "output", label: "Output", shortLabel: "Output" },
];

export const PART_LABELS: Record<string, string> = {
  tool_defs: "Tool definitions",
  system: "System prompt",
  harness_prompt: "System prompt & tools",
  instructions: "Instructions",
  user: "User prompts",
  tool_output: "Tool outputs",
  agent_message: "Agent messages",
  response: "Earlier responses",
  reasoning: "Earlier reasoning",
  summary: "Compaction summaries",
  compaction: "Compaction requests",
  unlogged: "Input not in log",
  auto_mode: "Auto mode checks",
  titles: "Session titles",
  output: "Output",
};

export const PART_ORDER = [
  "tool_defs",
  "system",
  "harness_prompt",
  "instructions",
  "user",
  "tool_output",
  "agent_message",
  "response",
  "reasoning",
  "summary",
  "compaction",
  "unlogged",
  "auto_mode",
  "titles",
  "output",
] as const;

export function partGroup(part: string): GroupKey {
  if (part === "tool_defs" || part === "system" || part === "harness_prompt" || part === "instructions") return "prefix";
  if (part === "user") return "user";
  if (part === "tool_output" || part === "agent_message" || part === "response" || part === "reasoning" || part === "summary") return "context";
  if (part === "output") return "output";
  return "other";
}

export interface CostSums {
  parts: Record<string, number>;
  groups: Record<string, number>;
  /** The part of output that was reasoning. */
  reasoning: number;
}

/** A report's part rows, summed by part and by group. */
export function sumParts(rows: PartRow[]): CostSums {
  const sums: CostSums = { parts: {}, groups: {}, reasoning: 0 };
  for (const row of rows) {
    sums.parts[row.part] = (sums.parts[row.part] ?? 0) + row.cost;
    sums.groups[row.group] = (sums.groups[row.group] ?? 0) + row.cost;
    if (row.reasoning) sums.reasoning += row.reasoning;
  }
  return sums;
}
