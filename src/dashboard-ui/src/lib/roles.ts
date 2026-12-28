import type { SessionReportData } from "../types";

type Roles = SessionReportData["roles"];

export function callCount(roles: Roles): number {
  return Object.values(roles).reduce((sum, role) => sum + role.calls, 0);
}

/** "12 main", "3 compaction", …: the calls of each role, the main agent's first. */
export function roleCounts(roles: Roles): string[] {
  return Object.entries(roles)
    .sort(([a], [b]) => (a === "main" ? -1 : b === "main" ? 1 : a.localeCompare(b)))
    .map(([name, role]) => `${role.calls.toLocaleString("en-US")} ${name === "auxiliary" ? "compaction" : name}`);
}
