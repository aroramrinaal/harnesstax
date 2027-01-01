import { fullDate } from "../lib/format";
import { continuedLabel, stoppedDuring } from "../lib/stops";
import type { McaEndings } from "../types";

/** Whether a session has anything for `StopList` to show. */
export function hasStops(mca: McaEndings | undefined): boolean {
  return !!mca?.stops?.length || mca?.ending === "unfinished";
}

/** Every task that was stopped, in order, and a latest task whose ending is missing. */
export function StopList({ mca }: { mca: McaEndings }) {
  return (
    <div className="mini-list">
      {mca.stops?.map((stop) => (
        <div key={stop.task} className="mini-row stop-row">
          <span className="mono-main">Task {stop.task}</span>
          <span className="mono-main">{stoppedDuring(stop)}</span>
          <span className="mono-dim" title={stop.at}>{fullDate(stop.at)}</span>
          <span className="mono-dim">{continuedLabel(stop)}</span>
          {stop.unmetered > 0 && <span className="stop-unknown">cost of the cut-off reply unknown</span>}
        </div>
      ))}
      {mca.ending === "unfinished" && (
        <div className="mini-row stop-row">
          <span className="mono-main">Task {mca.tasks}</span>
          <span className="stop-wide">no ending recorded: still running, or MCA was killed</span>
        </div>
      )}
    </div>
  );
}
