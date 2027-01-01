import type { McaEndings, McaStop } from "../types";
import { plural } from "./format";

/** How a session ended and how often it was stopped, in a few words; null when there is nothing to say. */
export function endingLabel(mca: McaEndings | undefined): string | null {
  const stops = mca?.stops?.length ?? 0;
  if (mca?.ending === "stopped") return stops > 1 ? `stopped · ${plural(stops, "stop")}` : "stopped";
  if (mca?.ending === "unfinished") {
    return stops > 0 ? `no ending recorded · ${plural(stops, "stop")}` : "no ending recorded";
  }
  return stops > 0 ? plural(stops, "stop") : null;
}

/** What a stop cut off, in the CLI report's words (report.py#stopped_during). */
export function stoppedDuring(stop: McaStop): string {
  switch (stop.during) {
    case "tool": {
      const [first, second, ...rest] = stop.tools;
      const more = rest.length > 0 ? ` and ${rest.length} more` : "";
      return `during ${second ? `${first}${more ? "," : " and"} ${second}` : first}${more}`;
    }
    case "reply":
      return "during a reply";
    case "subagent":
      return "during a subagent";
    case "start":
      return "before a reply";
    default:
      return stop.during;
  }
}

/** When a later prompt continued the session. */
export function continuedLabel(stop: McaStop): string {
  if (!stop.continued) return "not continued";
  if (stop.continued_after === null) return "continued";
  return stop.continued_after < 1 ? "continued at once" : `continued ${duration(stop.continued_after)} later`;
}

/** A length of time in its largest unit, matching `report.py#duration`. */
function duration(seconds: number): string {
  if (seconds < 59.5) return `${Math.round(seconds)} sec`;
  if (seconds < 3570) return `${Math.round(seconds / 60)} min`;
  if (seconds < 47.5 * 3600) return plural(Math.round(seconds / 3600), "hour");
  return plural(Math.round(seconds / 86400), "day");
}
