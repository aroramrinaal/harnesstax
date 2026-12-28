import { ModelCell } from "../components/ModelName";
import { SplitBar } from "../components/SplitBar";
import { dollars, shortId } from "../lib/format";
import type { SubagentRunRow } from "../types";

interface SubagentRunsProps {
  runs: SubagentRunRow[];
  onOpen: (index: number) => void;
}

/** Every subagent the session started: a row opens its inspector. */
export function SubagentRuns({ runs, onOpen }: SubagentRunsProps) {
  return (
    <div className="tk-table subruns-table">
      <div className="tk-thead">
        <span>Subagent run</span>
        <span>Model</span>
        <span>Split</span>
        <span className="right">Growth</span>
        <span className="right">Calls</span>
        <span className="right">Cost</span>
        <span aria-hidden="true" />
      </div>

      <ol className="tk-rows">
        {runs.map((run, index) => (
          <li key={run.id}>
            <SubagentRun run={run} onOpen={() => onOpen(index)} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function SubagentRun({ run, onOpen }: { run: SubagentRunRow; onOpen: () => void }) {
  const unpriced = run.calls > 0 && run.unpriced === run.calls;
  const growth = run.growth && run.growth.first_input > 0 ? run.growth.last_input / run.growth.first_input : null;
  return (
    <button type="button" className="mrow subrun-row" onClick={onOpen}>
      <span className="subrun-who" title={run.description || run.id}>
        <span className="micro-tag">{run.type}</span>
        <span className="subrun-desc">{run.description || shortId(run.id)}</span>
      </span>
      <span className="mono-dim">
        <ModelCell uses={run.model_uses} />
      </span>
      <span className="s-split" aria-hidden="true">
        <SplitBar groups={run.groups} total={run.cost} />
      </span>
      <span className="right">
        {growth !== null ? (
          <span className="sends-pill">{growth.toFixed(1)}×</span>
        ) : (
          <span className="mono-dim">—</span>
        )}
      </span>
      <span className="mono-dim right">{run.calls.toLocaleString("en-US")}</span>
      <span className={`${unpriced ? "mono-dim" : "mono-strong"} right`}>
        {unpriced ? "no price" : dollars(run.cost)}
      </span>
      <span className="s-arrow" aria-hidden="true">→</span>
    </button>
  );
}
