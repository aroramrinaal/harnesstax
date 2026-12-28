import { useCallback, useEffect, useState } from "react";
import type { SessionReportData, SingleSessionPayload } from "../types";

/** The session's report, and on a live page a way to read its log again: `refresh`, or the R key. */
export function useLiveReport(initialReport: SessionReportData, initialMade: string, live: boolean) {
  const [report, setReport] = useState(initialReport);
  const [made, setMade] = useState(initialMade);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    if (!live || refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch("/api/report", { cache: "no-store" });
      if (res.ok) {
        const next = (await res.json()) as SingleSessionPayload;
        if (next.report) setReport(next.report);
        if (next.made) setMade(next.made);
      }
    } catch {
      // ignore transient disconnects
    } finally {
      setRefreshing(false);
    }
  }, [live, refreshing]);

  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "r" || e.key === "R") void refresh();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live, refresh]);

  return { report, made, refreshing, refresh };
}
