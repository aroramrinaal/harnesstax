/** Exact payload serialized by Python `dashboard.py` into `<script id="harnesstax-data">`. */

export type GroupKey = "prefix" | "user" | "context" | "other" | "output";

/** A model with the provider that served it ("" when the log does not say). The main agent's come first. */
export interface ModelUse {
  model: string;
  provider: string;
  calls: number;
  /** The calls by role: main, subagent, or auxiliary (compaction). */
  roles: Partial<Record<"main" | "subagent" | "auxiliary", number>>;
  /** How many subagents of each type ran on it. */
  subagents: Record<string, number>;
}

export interface PartRow {
  part: string;
  label: string;
  group: GroupKey;
  cost: number;
  share: number;
  reasoning?: number;
}

export interface ToolSummaryRow {
  name: string;
  declared: number;
  called: number;
  calls: number;
  definition_cost: number;
  calls_cost: number;
  outputs_cost: number;
  cost: number;
}

export interface SessionToolRow {
  name: string;
  source: string;
  calls: number;
  definition_cost: number;
  calls_cost: number;
  outputs_cost: number;
  cost: number;
}

export interface NeverCalledTool {
  name: string;
  source: string;
  cost: number;
  tokens: number;
}

export interface CostliestOutput {
  tool: string;
  label: string;
  tokens: number;
  sends: number;
  cost: number;
}

export interface SubagentTypeRow {
  started: number;
  calls: number;
  cost: number;
  unpriced: number;
}

export interface SubagentSummary {
  sessions: number;
  started: number;
  cost: number;
  unpriced: number;
  unpriced_models: string[];
  by_type: Record<string, SubagentTypeRow>;
}

export interface SessionListRow {
  harness: string;
  session: string;
  path: string;
  cwd: string;
  started: string;
  models: string[];
  model_uses: ModelUse[];
  total: number;
  calls: number;
  groups: Record<GroupKey, number>;
}

export interface HarnessSum {
  sessions: number;
  calls: number;
  total: number;
  first: string;
  last: string;
  parts: Record<string, number>;
  groups: Record<string, number>;
  reasoning: number;
  days: Record<string, Record<string, number>>;
  prefix_tokens: Record<string, number>;
  context_led: number;
  tools: ToolSummaryRow[];
  never_called_cost: number;
  tools_unknown: number;
  partly_priced: number;
  no_price: string[];
  subagents: SubagentSummary;
  sessions_list: SessionListRow[];
}

export interface SessionReportData {
  harness: string;
  session: string;
  path: string;
  cwd: string;
  started: string;
  ended: string;
  unit: string;
  models: string[];
  model_uses: ModelUse[];
  total: number;
  parts: PartRow[];
  roles: Record<string, { calls: number; cost: number }>;
  first_request: {
    tokens: number;
    by_part: Record<string, number>;
    tools_declared: number;
    tool_tokens_by_source: Record<string, number>;
    instructions_by_source: Record<string, number>;
    mid_conversation: boolean;
  } | null;
  tools: {
    declared: number | null;
    count: number | null;
    calls: number;
    cost: number;
    share: number;
    by_tool: SessionToolRow[];
    never_called: NeverCalledTool[] | null;
    never_called_cost: number;
    never_called_share: number;
    unused_servers: Record<string, { tools: number; cost: number; called: boolean }>;
    outputs: number;
    mean_sends: number;
    costliest_outputs: CostliestOutput[];
  };
  growth: {
    calls: number;
    crossover_call: number | null;
    prefix_cost: number;
    context_cost: number;
    first_input: number;
    last_input: number;
    max_input: number;
  } | null;
  subagents: {
    started: number;
    calls: number;
    cost: number;
    share: number;
    by_type: Record<string, SubagentTypeRow>;
    runs?: SubagentRunRow[];
    repeated_tool_calls: number;
    repeated_output_cost: number;
    repeat_examples: string[];
    unpriced: number;
    unpriced_models: string[];
  };
  compactions: number;
  days: Record<string, Record<string, number>>;
  unpriced: string[];
  notes: string[];
}

export interface SubagentRunRow {
  id: string;
  type: string;
  parent: string;
  description: string;
  models: string[];
  model_uses: ModelUse[];
  calls: number;
  tool_calls: number;
  cost: number;
  share: number;
  unpriced: number;
  groups: Record<string, number>;
  parts: PartRow[];
  growth: NonNullable<SessionReportData["growth"]> | null;
  top_tools: { name: string; calls: number; cost: number }[];
}

export interface DashboardSummary {
  all: HarnessSum;
  harnesses: Record<string, HarnessSum>;
  unpriced: number;
  unpriced_models: string[];
}

export interface OverviewPayload {
  mode?: "overview";
  summary: DashboardSummary;
  reports: Record<string, SessionReportData>;
  notes: string[];
  where: string;
  made: string;
}

export interface SingleSessionPayload {
  mode: "session";
  report: SessionReportData;
  made: string;
  live?: boolean;
}

export type DashboardPayload = OverviewPayload | SingleSessionPayload;

export interface HarnessChoice {
  key: string;
  name: string;
  color: string;
  sum: HarnessSum;
}

export const GROUPS: { key: GroupKey; label: string; shortLabel: string; color: string }[] = [
  { key: "prefix", label: "Prefix", shortLabel: "Prefix", color: "#4d6bfe" },
  { key: "user", label: "User prompts", shortLabel: "User", color: "#7a9dff" },
  { key: "context", label: "Accumulated context", shortLabel: "Context", color: "#d97757" },
  { key: "other", label: "Other", shortLabel: "Other", color: "#4a4a4a" },
  { key: "output", label: "Output", shortLabel: "Output", color: "#4fd1a5" },
];

export const HARNESS_COLORS: Record<string, string> = {
  "Claude Code": "#d97757",
  Codex: "#7a9dff",
  MCA: "#4fd1a5",
  Antigravity: "#e6c15a",
  Pi: "#a493ff",
};

export function harnessColor(name: string): string {
  return HARNESS_COLORS[name] ?? "#c9d1d9";
}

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
  "output",
] as const;

export function partGroup(part: string): GroupKey {
  if (part === "tool_defs" || part === "system" || part === "harness_prompt" || part === "instructions") return "prefix";
  if (part === "user") return "user";
  if (part === "tool_output" || part === "agent_message" || part === "response" || part === "reasoning" || part === "summary") return "context";
  if (part === "output") return "output";
  return "other";
}
