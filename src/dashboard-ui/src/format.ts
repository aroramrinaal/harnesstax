/** Formatting helpers for the HarnessTax dashboard. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dollars(value: number): string {
  if (value === 0) return "$0";
  if (value > 0 && value < 0.005) return "<$0.01";
  if (value >= 1000) return `$${Math.round(value).toLocaleString("en-US")}`;
  if (value >= 100) return `$${value.toFixed(0)}`;
  return `$${value.toFixed(2)}`;
}

/** Exact hero spend with cents up to $10K, rounded past $10K. */
export function heroDollars(value: number): string {
  if (value > 0 && value < 0.005) return "<$0.01";
  if (value >= 10_000) return `$${Math.round(value).toLocaleString("en-US")}`;
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function percent(share: number): string {
  if (share <= 0) return "0%";
  if (share < 0.005) return "<1%";
  return `${Math.round(share * 100)}%`;
}

export function plural(count: number, word: string): string {
  return `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
}

export function shortNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString("en-US");
}

export function harnessId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function parseIsoDate(iso: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
}

export function dateRange(first: string, last: string): string {
  if (!first) return "no dates";
  const a = parseIsoDate(first);
  const b = parseIsoDate(last || first);
  if (!a || !b) return first;
  const end = `${MONTHS[b.m]} ${b.d}, ${b.y}`;
  if (a.y === b.y && a.m === b.m && a.d === b.d) return end;
  const start = `${MONTHS[a.m]} ${a.d}${a.y !== b.y ? `, ${a.y}` : ""}`;
  return `${start} – ${end}`;
}

export function shortDate(iso: string): string {
  const d = parseIsoDate(iso.slice(0, 10));
  if (!d) return "";
  return `${MONTHS[d.m]} ${d.d}`;
}

export function fullDate(iso: string): string {
  const d = parseIsoDate(iso.slice(0, 10));
  if (!d) return "";
  return `${MONTHS[d.m]} ${d.d}, ${d.y}`;
}

export function monthLabel(iso: string): string {
  const d = parseIsoDate(iso.slice(0, 10));
  if (!d) return iso;
  return `${MONTHS[d.m]} ${d.y}`;
}

export function projectShort(cwd: string, maxLen = 30): string {
  if (!cwd) return "";
  if (cwd.length <= maxLen) return cwd;
  const parts = cwd.split("/").filter(Boolean);
  let tail = parts.at(-1) ?? cwd;
  for (let i = parts.length - 2; i >= 0; i--) {
    const candidate = `${parts[i]}/${tail}`;
    if (candidate.length + 2 > maxLen) break;
    tail = candidate;
  }
  return `…/${tail}`;
}

export function shortId(session: string): string {
  if (/^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$/.test(session)) return session.slice(0, 20);
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session)) return session.slice(0, 18);
  return session.slice(0, 8);
}

export function toolLabel(name: string): string {
  if (name.startsWith("mcp__")) {
    const parts = name.split("__");
    if (parts.length >= 3) return `${parts.slice(2).join("__")} (${parts[1]})`;
  }
  return name;
}

/** High-contrast foreground text on a hex segment fill. */
export function textOn(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#000000" : "#ffffff";
}
