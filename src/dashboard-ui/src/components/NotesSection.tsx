interface NotesSectionProps {
  notes: string[];
}

export function NotesSection({ notes }: NotesSectionProps) {
  if (!notes.length) return null;

  return (
    <aside className="section notes-box" aria-label="Notes">
      <details className="note-item">
        <summary className="note-head">
          <span className="note-mark" aria-hidden="true">!</span>
          <span>Notes ({notes.length})</span>
          <svg className="note-chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <path d="M2.5 4.5 6 8l3.5-3.5" />
          </svg>
        </summary>
        <div className="note-body">
          {notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </div>
      </details>
    </aside>
  );
}
