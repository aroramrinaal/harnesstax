import { small } from "../components/AutoModeList";
import { ModelCell } from "../components/ModelName";
import { SplitBar } from "../components/SplitBar";
import { dollars, shortId } from "../lib/format";
import { endingLabel } from "../lib/stops";
import type { McaEndings, SubagentRunRow } from "../types";

interface SubagentRunsProps {
  runs: SubagentRunRow[];
  /** How each run ended, by its id, when the harness says. */
  endings?: Record<string, McaEndings>;
  onOpen: (index: number) => void;
}

/** Every subagent the session started: a row opens its inspector. */
export function SubagentRuns({ runs, endings, onOpen }: SubagentRunsProps) {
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
            <SubagentRun run={run} ending={endingLabel(endings?.[run.id])} checks={endings?.[run.id]?.auto_mode?.cost ?? 0} onOpen={() => onOpen(index)} />
          </li>
        ))}
      </ol>
    </div>
  );
}

interface SubagentRunProps {
  run: SubagentRunRow;
  ending: string | null;
  /** What Auto mode's checks of its calls cost, in dollars: no part of the run's own cost. */
  checks: number;
  onOpen: () => void;
}

function SubagentRun({ run, ending, checks, onOpen }: SubagentRunProps) {
  const unpriced = run.calls > 0 && run.unpriced === run.calls;
  const growth = run.growth && run.growth.first_input > 0 ? run.growth.last_input / run.growth.first_input : null;
  return (
    <button type="button" className="mrow subrun-row" onClick={onOpen}>
      <span className="subrun-who" title={run.description || run.id}>
        <span className="micro-tag">{run.type}</span>
        {ending && <span className="micro-tag">{ending}</span>}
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
        {checks > 0 && <span className="subrun-checks" title="Auto mode's checks of its calls, counted beside it">+{small(checks)} auto</span>}
      </span>
      <span className="s-arrow" aria-hidden="true">→</span>
    </button>
  );
}
