import { dateRange, dollars, plural } from "../format";
import type { HarnessSum } from "../types";

interface HeroSectionProps {
  where: string;
  all: HarnessSum;
  notes: string[];
}

export function HeroSection({ where, all, notes }: HeroSectionProps) {
  return (
    <section aria-label="Overview">
      <p className="kicker">
        Sessions {where} · {dateRange(all.first, all.last)}
      </p>
      <p className="hero">{dollars(all.total)}</p>
      <p className="sub">
        at API prices, across {plural(all.sessions, "session")} and {plural(all.calls, "model call")}
      </p>
      {notes.length > 0 && (
        <div className="notes">
          {notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </div>
      )}
    </section>
  );
}
