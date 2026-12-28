import { useEffect, type ReactNode } from "react";

export interface InspectorNav {
  /** Where the item shown stands in its list. */
  index: number;
  totalCount: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}

interface InspectorProps extends InspectorNav {
  titleId: string;
  /** What the list holds, for the arrow buttons' names. */
  item: string;
  /** What the item is, at the start of the bar. */
  heading: ReactNode;
  children: ReactNode;
}

/** The slide-over that shows one item of a list. Escape or a click outside closes it; the arrow keys step. */
export function Inspector({
  titleId,
  item,
  heading,
  index,
  totalCount,
  onClose,
  onPrev,
  onNext,
  children,
}: InspectorProps) {
  const isFirst = index <= 0;
  const isLast = index >= totalCount - 1;

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && !isFirst) onPrev();
      else if (e.key === "ArrowRight" && !isLast) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [isFirst, isLast, onClose, onPrev, onNext]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-bar">
          <div className="modal-id">{heading}</div>
          <div className="modal-nav">
            <span className="modal-count">
              {index + 1} / {totalCount}
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Previous ${item}`}
              title={`Previous ${item} (←)`}
              disabled={isFirst}
              onClick={onPrev}
            >
              ←
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Next ${item}`}
              title={`Next ${item} (→)`}
              disabled={isLast}
              onClick={onNext}
            >
              →
            </button>
            <button type="button" className="icon-btn close" aria-label="Close inspector" title="Close (Esc)" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** One titled part of the inspector's body. */
export function Block({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="modal-block">
      <h4 className="modal-h4">
        {title}
        {note && <span className="sec-sub">{note}</span>}
      </h4>
      {children}
    </div>
  );
}
