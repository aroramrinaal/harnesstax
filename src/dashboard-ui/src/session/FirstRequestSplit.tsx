import { PART_LABELS, partGroup } from "../lib/costs";
import { percent } from "../lib/format";
import type { FirstRequest } from "../types";

/** What the first call sent, in tokens: a card per part, and where the instructions and tools came from. */
export function FirstRequestSplit({ request }: { request: FirstRequest }) {
  const parts = largestFirst(request.by_part).filter(([, tokens]) => tokens > 0);
  return (
    <div className="dual-col">
      <div className="sec-head">
        <h2 className="sec-title">
          Call 1 blueprint
          <span className="sec-sub">{request.tokens.toLocaleString("en-US")} tok</span>
          {request.mid_conversation && <span className="part-tag">mid-conversation</span>}
        </h2>
      </div>

      <div className="parts-grid compact">
        {parts.map(([part, tokens]) => (
          <PartCard key={part} request={request} part={part} tokens={tokens} />
        ))}
      </div>
    </div>
  );
}

function PartCard({ request, part, tokens }: { request: FirstRequest; part: string; tokens: number }) {
  const group = partGroup(part);
  const sources = sourcesOf(request, part);
  const shareOf = (n: number) => (request.tokens > 0 ? n / request.tokens : 0);
  const label =
    part === "tool_defs" && request.tools_declared > 0
      ? `Tool defs (${request.tools_declared})`
      : (PART_LABELS[part] ?? part.replace(/_/g, " "));

  return (
    <div className="part-card">
      <div className="part-head">
        <span className="part-title">
          <span className={`sw ${group}`} aria-hidden="true" />
          <span>{label}</span>
        </span>
        <span className="part-bar" aria-hidden="true">
          <span className={`part-fill ${group}`} style={{ width: `${Math.max(1.5, shareOf(tokens) * 100)}%` }} />
        </span>
        <span className="part-cost">{Math.round(tokens).toLocaleString("en-US")}</span>
        <span className="part-share">{percent(shareOf(tokens))}</span>
      </div>

      {sources.length > 0 && (
        <div className="part-subs">
          {sources.map(([source, n]) => (
            <div key={source} className="part-sub">
              <span className="sub-name">
                <span className="truncate">{source}</span>
              </span>
              <span className="sub-bar" aria-hidden="true">
                <span
                  className={`sub-fill ${group}`}
                  style={{ width: `${Math.max(1, (n / Math.max(1, tokens)) * 100)}%` }}
                />
              </span>
              <span className="sub-cost">{Math.round(n).toLocaleString("en-US")}</span>
              <span className="sub-share">{percent(shareOf(n))}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function sourcesOf(request: FirstRequest, part: string): [string, number][] {
  if (part === "instructions") return largestFirst(request.instructions_by_source);
  // With one source, the card already says it all.
  if (part === "tool_defs" && Object.keys(request.tool_tokens_by_source).length > 1) {
    return largestFirst(request.tool_tokens_by_source);
  }
  return [];
}

function largestFirst(tokens: Record<string, number>): [string, number][] {
  return Object.entries(tokens).sort((a, b) => b[1] - a[1]);
}
