import { useEffect, useMemo, useState } from "react";
import type { DropdownOption } from "../components/Dropdown";
import { ModelName, modelKey, modelTitle } from "../components/ModelName";
import { modelShort } from "../lib/format";
import { providerInfo } from "../lib/logos";
import { endingLabel } from "../lib/stops";
import type { ModelUse, SessionListRow } from "../types";

export type SessionSort = "cost" | "date";

/** Every model the sessions ran on, by how many ran it. */
function modelChoices(rows: SessionListRow[]): DropdownOption<string>[] {
  const found = new Map<string, { use: ModelUse; sessions: number }>();
  for (const row of rows) {
    for (const use of row.model_uses) {
      const entry = found.get(modelKey(use)) ?? { use, sessions: 0 };
      entry.sessions += 1;
      found.set(modelKey(use), entry);
    }
  }
  const sorted = [...found.entries()].sort(
    ([, a], [, b]) => b.sessions - a.sessions || modelShort(a.use.model).localeCompare(modelShort(b.use.model)),
  );
  return [
    { value: "all", label: "All models", meta: `${rows.length}` },
    ...sorted.map(([key, { use, sessions }]) => ({
      value: key,
      label: use.provider ? `${modelShort(use.model)} via ${providerInfo(use.provider).name}` : modelShort(use.model),
      content: <ModelName use={use} />,
      meta: `${sessions}`,
    })),
  ];
}

/** The sessions that match the search and the model picked, in order, and the page of them shown. */
export function useSessionFilters(rows: SessionListRow[], pageSize: number) {
  const [sortBy, setSortBy] = useState<SessionSort>("date");
  const [model, setModel] = useState("all");
  const [query, setQuery] = useState("");
  const [pageNo, setPage] = useState(0);

  const modelOptions = useMemo(() => modelChoices(rows), [rows]);

  // Another harness's sessions start at the first page, and drop a model that none of them ran.
  useEffect(() => {
    if (model !== "all" && !modelOptions.some((o) => o.value === model)) setModel("all");
    setPage(0);
  }, [rows, model, modelOptions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (model !== "all" && !r.model_uses.some((use) => modelKey(use) === model)) return false;
      if (!q) return true;
      return (
        [r.mca?.category, r.mca?.status, r.mca?.finish, r.mca?.parent_session, r.mca?.forked_from, r.mca?.excluded,
          endingLabel(r.mca), r.mca?.stops?.length ? "stopped" : null]
          .some((field) => field?.toLowerCase().includes(q)) ||
        r.mca?.simulation_markers?.some((marker) => marker.toLowerCase().includes(q)) ||
        (!!r.mca?.simulated_calls && "simulated".includes(q)) ||
        r.cwd.toLowerCase().includes(q) ||
        r.session.toLowerCase().includes(q) ||
        r.harness.toLowerCase().includes(q) ||
        r.model_uses.some((use) => modelTitle(use).toLowerCase().includes(q))
      );
    });
    return list.sort((a, b) => (sortBy === "cost" ? b.total - a.total : b.started.localeCompare(a.started)));
  }, [rows, model, sortBy, query]);

  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize)) - 1;
  const page = Math.min(pageNo, lastPage);

  /** Every change of what is listed goes back to the first page. */
  const fromFirstPage =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(0);
    };

  return {
    filtered,
    page,
    pageRows: filtered.slice(page * pageSize, (page + 1) * pageSize),
    setPage,
    query,
    setQuery: fromFirstPage(setQuery),
    model,
    setModel: fromFirstPage(setModel),
    modelOptions,
    sortBy,
    setSortBy: fromFirstPage(setSortBy),
  };
}
