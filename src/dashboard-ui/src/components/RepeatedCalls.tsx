import type { CSSProperties } from "react";
import { dollars, plural } from "../lib/format";
import type { SessionSubagents } from "../types";

/** What subagents spent repeating calls that had already been made. Nothing when they repeated none. */
export function RepeatedCalls({ subagents, style }: { subagents: SessionSubagents; style?: CSSProperties }) {
  if (subagents.repeated_tool_calls <= 0) return null;
  const examples = subagents.repeat_examples;
  return (
    <div className="modal-callout" style={style}>
      <span className="dot-waste" aria-hidden="true" />
      <span>
        {plural(subagents.repeated_tool_calls, "repeated subagent call")} ({dollars(subagents.repeated_output_cost)})
        {examples.length > 0 ? ` — ${examples.join(", ")}` : ""}
      </span>
    </div>
  );
}
