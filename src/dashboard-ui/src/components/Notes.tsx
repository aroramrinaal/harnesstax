import type { ReactNode } from "react";

const REFS = [
  {
    href: "https://arxiv.org/abs/2612.05657",
    name: "HarnessTax: How Much Does the Harness Matter for Coding Agents?",
    what: (
      <>
        Melissa Z. Pan, Shuo Yang, Negar Arabzadeh, <span className="nw">Wei-Lin</span> Chiang, Ion Stoica and Matei
        Zaharia, arXiv 2026
      </>
    ),
  },
  {
    href: "https://github.com/HarnessTax/harnesstax",
    name: "HarnessTax on GitHub",
    what: "the original tool, © 2026 HarnessTax authors",
  },
];

/** One topic: its mark and name, opening to its text. A native disclosure, so find-in-page opens it. */
function Note({ mark, term, children }: { mark: ReactNode; term: string; children: ReactNode }) {
  return (
    <details className="note">
      <summary className="note-head">
        <span className="note-icon" aria-hidden="true">{mark}</span>
        {term}
        <svg className="note-chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" />
        </svg>
      </summary>
      <div className="note-body">{children}</div>
    </details>
  );
}

interface NotesProps {
  made: string;
  /** What the page's own numbers leave out, from the data. */
  notes: string[];
  notesTerm: string;
  /** False when no model has a price and the page counts tokens instead. */
  inDollars?: boolean;
}

/** The end of the page: what its numbers mean, then the numbered references that credit the paper and its authors. */
export function Notes({ made, notes, notesTerm, inDollars = true }: NotesProps) {
  return (
    <footer className="section notes" aria-labelledby="notes-title">
      <h2 id="notes-title" className="notes-title">Notes</h2>
      <div className="notes-text">
        <Note term="The split" mark={<span className="note-lanes" />}>
          <p>
            Each call’s cost is divided among everything it sent and received, following the paper’s method
            <sup>[1]</sup> as adapted to session logs<sup>[2]</sup>.
          </p>
        </Note>
        {inDollars && (
          <Note term="Dollars" mark={<span className="note-dollar">$</span>}>
            <p>What the tokens cost at API prices, not what a subscription charged.</p>
          </Note>
        )}
        {notes.length > 0 && (
          <Note term={notesTerm} mark={<span className="note-alert">!</span>}>
            {notes.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
          </Note>
        )}
      </div>
      {/* Safari drops a list's semantics along with its markers; the role keeps them. */}
      <ol role="list" className="refs" aria-label="References">
        {REFS.map((r, i) => (
          <li key={r.href}>
            <span className="ref-num">[{i + 1}]</span>
            <span>
              <a href={r.href} target="_blank" rel="noreferrer">{r.name}</a>{" "}
              <span className="ref-what">{r.what}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="notes-made">Updated {made}</p>
    </footer>
  );
}
