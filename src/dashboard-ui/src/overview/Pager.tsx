import { useState } from "react";

interface PagerProps {
  /** The page shown, counted from 0. */
  page: number;
  pageSize: number;
  count: number;
  onPage: (page: number) => void;
}

/** The page numbers to offer: the first, the last and those around the current one, with null for a gap. */
function pageWindow(current: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i);
  if (current < 4) return [0, 1, 2, 3, 4, null, total - 1];
  if (current > total - 5) return [0, null, total - 5, total - 4, total - 3, total - 2, total - 1];
  return [0, null, current - 1, current, current + 1, null, total - 1];
}

/** Nothing when everything fits on one page. */
export function Pager({ page, pageSize, count, onPage }: PagerProps) {
  const [lastCount, setLastCount] = useState(count);
  if (count > pageSize && count !== lastCount) setLastCount(count);
  return (
    <div className="fold" inert={count <= pageSize}>
      <div>
        {lastCount > pageSize && <PageControls page={page} pageSize={pageSize} count={lastCount} onPage={onPage} />}
      </div>
    </div>
  );
}

function PageControls({ page, pageSize, count, onPage }: PagerProps) {
  const pages = Math.ceil(count / pageSize);
  return (
    <nav className="pager" aria-label="Session pages">
      <span className="mono-dim">
        {page * pageSize + 1}–{Math.min((page + 1) * pageSize, count)} of {count.toLocaleString("en-US")}
      </span>
      <div className="pages">
        <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)}>
          ←
        </button>
        {pageWindow(page, pages).map((p, i) =>
          p === null ? (
            <span key={`gap-${i}`} className="page-gap" aria-hidden="true">…</span>
          ) : (
            <button key={p} type="button" aria-current={p === page ? "page" : undefined} onClick={() => onPage(p)}>
              {p + 1}
            </button>
          ),
        )}
        <button type="button" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
          →
        </button>
      </div>
    </nav>
  );
}
