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

/** What one tool cost: its definition in every request, the calls the model wrote, and their outputs. */
export interface ToolCosts {
  name: string;
  calls: number;
  definition_cost: number;
  calls_cost: number;
  outputs_cost: number;
  cost: number;
}

export interface ToolSummaryRow extends ToolCosts {
  /** Sessions that declared it, and sessions that called it. */
  declared: number;
  called: number;
}

export interface SessionToolRow extends ToolCosts {
  source: string;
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

/** One task that was stopped: what it cut off, and how long until a later prompt (null when unknown). */
export interface McaStop {
  task: number;
  at: string;
  during: "reply" | "tool" | "subagent" | "between steps" | "start";
  tools: string[];
  /** Replies cut off before the provider said what they used. */
  unmetered: number;
  continued: boolean;
  continued_after: number | null;
}

/** One of the two models that check a call in MCA's Auto mode. */
export interface AutoModeStage {
  stage: number;
  model: string;
  checks: number;
  allowed: number;
  blocked: number;
  passed_on: number;
  cost: number;
  ms: number | null;
}

/** A call Auto mode stopped, or asked the person about. */
export interface AutoModeDecision {
  time: string;
  tool: string;
  what: string;
  outcome: "blocked" | "asked";
  by: string;
  reason: string;
  answer: string | null;
}

/** What checking one subagent's calls came to. Its own cost in the list of subagents leaves this out. */
export interface AutoModeAgent {
  id: string;
  type: string;
  description: string;
  checks: number;
  allowed: number;
  blocked: number;
  cost: number;
}

/** What MCA's Auto mode decided, and what its checks cost. */
export interface AutoMode {
  mode: string;
  checks: number;
  sandboxed: number;
  allowed: number;
  blocked: number;
  stages: AutoModeStage[];
  asked: { questions: number; allowed: number; declined: number; unanswered: number };
  cost: number;
  unpriced: number;
  /** Left out of a page of many sessions. */
  decisions?: AutoModeDecision[];
  by_subagents?: { checks: number; cost: number; agents: AutoModeAgent[] };
}

/** How a session's tasks ended. */
export interface McaEndings {
  auto_mode?: AutoMode;
  ending?: "done" | "stopped" | "limit" | "failed" | "unfinished" | null;
  tasks?: number;
  stops?: McaStop[];
}

export interface SessionListRow {
  mca?: McaEndings & {
    category: string;
    forked_from?: string;
    parent_session?: string;
    status?: string;
    attempts?: number;
    excluded?: string;
    simulated_calls?: number;
    simulation_markers?: string[];
    finish?: string;
    nested?: boolean;
  };
  project_unavailable?: boolean;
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
  mca_extra?: SessionListRow[];
}

export interface FirstRequest {
  tokens: number;
  by_part: Record<string, number>;
  tools_declared: number;
  tool_tokens_by_source: Record<string, number>;
  instructions_by_source: Record<string, number>;
  mid_conversation: boolean;
}

export interface SessionTools {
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
}

export interface ContextSeries {
  per: number;
  prefix: number[];
  context: number[];
  rest: number[];
}

export interface ContextGrowth {
  calls: number;
  crossover_call: number | null;
  prefix_cost: number;
  context_cost: number;
  first_input: number;
  last_input: number;
  max_input: number;
  series?: ContextSeries;
}

export interface CompactionEvent {
  stage: "mask" | "summary" | string;
  before_call: number;
  after_call: number | null;
  before: number;
  after: number | null;
  freed: number;
  masked: number;
  kept: number | null;
  replaced: number | null;
  manual: boolean;
  cost: number;
}

export interface SessionSubagents {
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
}

export interface SessionReportData {
  mca?: McaEndings & {
    simulated_only?: boolean;
    simulated_calls?: number;
    children?: Record<string, McaEndings>;
  };
  project_unavailable?: boolean;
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
  first_request: FirstRequest | null;
  tools: SessionTools;
  growth: ContextGrowth | null;
  subagents: SessionSubagents;
  compactions: number;
  mask_compactions?: number;
  compaction_events?: CompactionEvent[];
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
  growth: ContextGrowth | null;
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
  sum: HarnessSum;
}
