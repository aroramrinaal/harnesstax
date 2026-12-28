/** Each harness's dot colour. */
const HARNESS_COLORS: Record<string, string> = {
  "Claude Code": "#d97757",
  Codex: "#7a9dff",
  MCA: "#4fd1a5",
  Antigravity: "#e6c15a",
  Pi: "#a493ff",
};

export function harnessColor(name: string): string {
  return HARNESS_COLORS[name] ?? "#c9d1d9";
}
