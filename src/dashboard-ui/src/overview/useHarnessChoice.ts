import { useMemo, useState } from "react";
import { harnessId } from "../lib/format";
import { harnessColor } from "../lib/harnesses";
import type { DashboardSummary, HarnessChoice } from "../types";

/** The harnesses the page can show, "All harnesses" first unless there is only one, and the one picked. */
export function useHarnessChoice(summary: DashboardSummary) {
  const harnesses = useMemo<HarnessChoice[]>(
    () =>
      Object.entries(summary.harnesses).map(([name, sum]) => ({
        key: harnessId(name),
        name,
        color: harnessColor(name),
        sum,
      })),
    [summary.harnesses],
  );

  const choices = useMemo<HarnessChoice[]>(
    () =>
      harnesses.length === 1
        ? harnesses
        : [{ key: "all", name: "All harnesses", color: "#e6edf3", sum: summary.all }, ...harnesses],
    [summary.all, harnesses],
  );

  const [selectedKey, select] = useState(choices[0]!.key);
  const active = choices.find((c) => c.key === selectedKey) ?? choices[0]!;
  return { harnesses, choices, active, select };
}
