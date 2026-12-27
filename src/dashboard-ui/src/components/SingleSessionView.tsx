import { useCallback, useEffect, useMemo, useState } from "react";
import { dollars, fullDate, heroDollars, percent, plural, shortId, shortNumber, toolLabel } from "../format";
import {
  GROUPS,
  PART_LABELS,
  harnessColor,
  partGroup,
  type GroupKey,
  type SessionReportData,
  type SingleSessionPayload,
} from "../types";
import { ContextRamp } from "./ContextRamp";
import { CostBreakdown } from "./CostBreakdown";
import { Notes } from "./Notes";
import { SectionDock, type DockSection } from "./SectionDock";
import { SegmentedSwitch } from "./SegmentedSwitch";
import { SubagentModal } from "./SubagentModal";

interface SingleSessionViewProps {
  report: SessionReportData;
  made: string;
  live?: boolean;
}

type SessionToolFilter = "all" | "called" | "unused";

const TOOLS_LIMIT = 12;

export function SingleSessionView({ report: initialReport, made: initialMade, live = false }: SingleSessionViewProps) {
  const [report, setReport] = useState<SessionReportData>(initialReport);
  const [made, setMade] = useState<string>(initialMade);
  const [refreshing, setRefreshing] = useState(false);
  const [activeGroup, setActiveGroup] = useState<GroupKey | null>(null);
  const [toolFilter, setToolFilter] = useState<SessionToolFilter>("all");
  const [showAllTools, setShowAllTools] = useState(false);
  const [openSubagentIdx, setOpenSubagentIdx] = useState<number | null>(null);
  const [hoveredTool, setHoveredTool] = useState<{
    name: string;
    definition_cost: number;
    calls_cost: number;
    outputs_cost: number;
    calls: number;
  } | null>(null);

  const refreshLive = useCallback(async () => {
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
      if (e.key === "r" || e.key === "R") void refreshLive();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live, refreshLive]);

  const { groups, partsMap, reasoning } = useMemo(() => {
    const g: Record<string, number> = {};
    const p: Record<string, number> = {};
    let r = 0;
    for (const row of report.parts) {
      p[row.part] = (p[row.part] ?? 0) + row.cost;
      g[row.group] = (g[row.group] ?? 0) + row.cost;
      if (row.reasoning) r += row.reasoning;
    }
    return { groups: g, partsMap: p, reasoning: r };
  }, [report.parts]);

  const total = report.total || 0;
  const unusedCost = report.tools.never_called_cost ?? 0;
  const totalCalls = Object.values(report.roles).reduce((s, r) => s + r.calls, 0);
  const roleParts = Object.entries(report.roles)
    .sort(([a], [b]) => (a === "main" ? -1 : b === "main" ? 1 : a.localeCompare(b)))
    .map(([k, v]) => `${v.calls.toLocaleString("en-US")} ${k === "auxiliary" ? "compaction" : k}`);

  const calledToolCount = report.tools.by_tool.filter((t) => t.calls > 0).length;
  const neverCalled = report.tools.never_called;
  const defsKnown = neverCalled !== null;

  const allToolRows = useMemo(() => {
    const called = report.tools.by_tool.map((t) => ({
      name: t.name,
      calls: t.calls,
      definition_cost: defsKnown ? t.definition_cost : 0,
      calls_cost: t.calls_cost,
      outputs_cost: t.outputs_cost,
      cost: t.cost,
      unused: t.calls === 0,
    }));
    const unused = (neverCalled ?? []).map((n) => ({
      name: n.name,
      calls: 0,
      definition_cost: n.cost,
      calls_cost: 0,
      outputs_cost: 0,
      cost: n.cost,
      unused: true,
    }));
    return [...called, ...unused].sort((a, b) => b.cost - a.cost);
  }, [report.tools.by_tool, neverCalled, defsKnown]);

  const filteredTools = useMemo(() => {
    if (toolFilter === "called") return allToolRows.filter((t) => !t.unused);
    if (toolFilter === "unused") return allToolRows.filter((t) => t.unused);
    return allToolRows;
  }, [allToolRows, toolFilter]);

  const visibleTools = showAllTools ? filteredTools : filteredTools.slice(0, TOOLS_LIMIT);
  const maxToolCost = Math.max(0.0001, filteredTools[0]?.cost ?? 0.0001);
  const collapsibleTools = filteredTools.length > TOOLS_LIMIT + 2;

  const firstParts = useMemo(() => {
    if (!report.first_request) return [];
    return Object.entries(report.first_request.by_part)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [report.first_request]);

  const costliestOutputs = useMemo(
    () => report.tools.costliest_outputs.filter((o) => o.cost > 0),
    [report.tools.costliest_outputs],
  );

  const subagentEntries = useMemo(
    () => Object.entries(report.subagents.by_type).sort((a, b) => b[1].cost - a[1].cost),
    [report.subagents.by_type],
  );

  const agentBreakdownRows = useMemo(() => {
    if (report.subagents.started <= 0) return [];
    const main = report.roles.main ?? { calls: 0, cost: 0 };
    const aux = report.roles.auxiliary;
    const rows: {
      key: string;
      label: string;
      sub?: boolean;
      runs?: number;
      calls: number;
      cost: number;
      unpriced?: boolean;
    }[] = [
      { key: "main", label: "Main agent", calls: main.calls, cost: main.cost },
      {
        key: "subagents",
        label: "Subagents",
        runs: report.subagents.started,
        calls: report.subagents.calls,
        cost: report.subagents.cost,
        unpriced: report.subagents.unpriced > 0 && report.subagents.cost === 0,
      },
      ...subagentEntries.map(([name, r]) => ({
        key: `type-${name}`,
        label: name,
        sub: true,
        runs: r.started,
        calls: r.calls,
        cost: r.cost,
        unpriced: r.calls > 0 && r.unpriced === r.calls,
      })),
    ];
    if (aux && aux.calls > 0) {
      rows.push({ key: "aux", label: "Compaction requests", calls: aux.calls, cost: aux.cost });
    }
    return rows;
  }, [report.roles, report.subagents, subagentEntries]);

  const hColor = harnessColor(report.harness);
  const activeSeg = activeGroup ? GROUPS.find((g) => g.key === activeGroup) ?? null : null;

  const dockSections = useMemo<DockSection[]>(() => {
    return [
      { id: "overview", label: "Autopsy" },
      { id: "anatomy", label: "Split" },
      ...(allToolRows.length > 0 ? [{ id: "tools", label: "Tools" }] : []),
      ...(costliestOutputs.length > 0 ? [{ id: "outputs", label: "Outputs" }] : []),
      ...(report.subagents.started > 0 ? [{ id: "subagents", label: "Agents" }] : []),
    ];
  }, [allToolRows.length, costliestOutputs.length, report.subagents.started]);

  return (
    <div className="page">
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
        <defs>
          <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect className="hatch-bg" width="5" height="5" />
            <rect className="hatch-line" width="1.5" height="5" />
          </pattern>
        </defs>
      </svg>

      <header className="topbar">
        <h1>HarnessTax</h1>
        <div className="session-top-meta">
          <span className="single-tag">
            <span className="dot-brand" style={{ background: hColor }} aria-hidden="true" />
            <span>{report.harness}</span>
          </span>
          <span className="single-tag">{shortId(report.session)}</span>
          {report.started && <span className="single-tag dim">{fullDate(report.started)}</span>}
          {live && (
            <button
              type="button"
              className="live-refresh-btn"
              onClick={() => void refreshLive()}
              disabled={refreshing}
              title="Re-read active session log (R)"
            >
              <span className="dot-live" aria-hidden="true" />
              <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
            </button>
          )}
        </div>
      </header>

      <SectionDock sections={dockSections} revealAfter="hero-total" />

      <main className="wrap">
        {/* Session Autopsy Masthead + Context Snowball Ramp */}
        <section id="overview" aria-labelledby="hero-total">
          <div className={`autopsy-hero${report.growth ? "" : " solo"}`}>
            <div className="autopsy-lead">
              <div className="hero-figure">
                <h2 id="hero-total" className="hero-total">
                  {report.unit === "$" ? heroDollars(total) : `${shortNumber(total)} tok`}
                </h2>

                <div className="hero-meta">
                  <span className="hero-stat">
                    <strong>{totalCalls.toLocaleString("en-US")}</strong>
                    <span>{totalCalls === 1 ? "call" : "calls"}</span>
                  </span>
                  <span className="hero-stat">
                    <strong>
                      {calledToolCount}
                      {report.tools.count != null ? `/${report.tools.count}` : ""}
                    </strong>
                    <span>tools</span>
                  </span>
                  {report.subagents.started > 0 && (
                    <span className="hero-stat">
                      <strong>{report.subagents.started.toLocaleString("en-US")}</strong>
                      <span>{report.subagents.started === 1 ? "subagent" : "subagents"}</span>
                    </span>
                  )}
                  {report.compactions > 0 && (
                    <span className="hero-stat">
                      <strong>{report.compactions.toLocaleString("en-US")}</strong>
                      <span>{report.compactions === 1 ? "compaction" : "compactions"}</span>
                    </span>
                  )}
                </div>
              </div>

              {(report.cwd || report.models.length > 0 || roleParts.length > 1) && (
                <div className="session-identity">
                  {report.cwd && (
                    <span className="session-cwd" title={report.cwd}>
                      {report.cwd}
                    </span>
                  )}
                  {report.models.length > 0 && (
                    <div className="model-tags">
                      {report.models.map((m) => (
                        <span key={m} className="tag-mono">{m}</span>
                      ))}
                    </div>
                  )}
                  {roleParts.length > 1 && (
                    <div className="role-pills">
                      {roleParts.map((rp) => (
                        <span key={rp} className="part-tag">{rp}</span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {report.growth && <ContextRamp growth={report.growth} />}
          </div>

          {/* Surgical full-width cost ribbon with live hover readout */}
          <div className="ribbon-wrap" onPointerLeave={() => setActiveGroup(null)}>
            <div className={`ribbon-bar${activeGroup ? " dim" : ""}`} role="img" aria-label="Session cost distribution">
              {GROUPS.map((g) => {
                const v = groups[g.key] ?? 0;
                if (v <= 0 || total <= 0) return null;
                const share = v / total;
                return (
                  <div
                    key={g.key}
                    className={`ribbon-seg ${g.key}${activeGroup === g.key ? " on" : ""}`}
                    style={{ flexGrow: share * 100, flexBasis: 0 }}
                    onPointerEnter={() => setActiveGroup(g.key)}
                  >
                    {share >= 0.09 ? percent(share) : ""}
                  </div>
                );
              })}
            </div>

            <div className="readout compact" aria-live="polite">
              {activeSeg ? (
                <span className="readout-parts">
                  <span className="readout-item">
                    <i className={`sw ${activeSeg.key}`} />
                    <strong>{activeSeg.label}</strong>
                    <b>{dollars(groups[activeSeg.key] ?? 0)}</b>
                    <span className="muted">({percent(total > 0 ? (groups[activeSeg.key] ?? 0) / total : 0)})</span>
                  </span>
                </span>
              ) : (
                <span className="readout-key">
                  {GROUPS.filter((g) => (groups[g.key] ?? 0) > 0).map((g) => (
                    <span
                      key={g.key}
                      className="readout-item interactive"
                      onPointerEnter={() => setActiveGroup(g.key)}
                    >
                      <i className={`sw ${g.key}`} />
                      <span>{g.shortLabel}</span>
                      <b>{percent(total > 0 ? (groups[g.key] ?? 0) / total : 0)}</b>
                    </span>
                  ))}
                  {unusedCost > 0 && (
                    <span className="readout-item waste-ink">
                      <span className="dot-waste" style={{ marginRight: 0 }} aria-hidden="true" />
                      <span>Unused</span>
                      <b className="waste-ink">{dollars(unusedCost)}</b>
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Side-by-Side Blueprint: Final Cost Split vs Call #1 Token Blueprint */}
        <section id="anatomy" className="section" aria-label="Session cost and first request">
          <div className={`dual-grid${firstParts.length === 0 ? " single" : ""}`}>
            <div className="dual-col">
              <div className="sec-head">
                <h2 className="sec-title">Where the cost goes</h2>
              </div>
              <CostBreakdown
                parts={partsMap}
                reasoning={reasoning}
                total={total}
                neverCalledCost={unusedCost}
                compact
                activeGroup={activeGroup}
                onHoverGroup={setActiveGroup}
              />
            </div>

            {report.first_request && firstParts.length > 0 && (
              <div className="dual-col">
                <div className="sec-head">
                  <h2 className="sec-title">
                    Call 1 blueprint
                    <span className="sec-sub">{report.first_request.tokens.toLocaleString("en-US")} tok</span>
                    {report.first_request.mid_conversation && (
                      <span className="part-tag">mid-conversation</span>
                    )}
                  </h2>
                </div>

                <div className="parts-grid compact">
                  {firstParts.map(([part, tok]) => {
                    const g = partGroup(part);
                    const share = report.first_request!.tokens > 0 ? tok / report.first_request!.tokens : 0;
                    const label =
                      part === "tool_defs" && report.first_request!.tools_declared > 0
                        ? `Tool defs (${report.first_request!.tools_declared})`
                        : (PART_LABELS[part] ?? part.replace(/_/g, " "));
                    const sources =
                      part === "instructions"
                        ? Object.entries(report.first_request!.instructions_by_source).sort((a, b) => b[1] - a[1])
                        : part === "tool_defs" && Object.keys(report.first_request!.tool_tokens_by_source).length > 1
                          ? Object.entries(report.first_request!.tool_tokens_by_source).sort((a, b) => b[1] - a[1])
                          : [];
                    return (
                      <div key={part} className="part-card">
                        <div className="part-head">
                          <span className="part-title">
                            <span className={`sw ${g}`} aria-hidden="true" />
                            <span>{label}</span>
                          </span>
                          <span className="part-bar" aria-hidden="true">
                            <span className={`part-fill ${g}`} style={{ width: `${Math.max(1.5, share * 100)}%` }} />
                          </span>
                          <span className="part-cost">{Math.round(tok).toLocaleString("en-US")}</span>
                          <span className="part-share">{percent(share)}</span>
                        </div>
                        {sources.length > 0 && (
                          <div className="part-subs">
                            {sources.map(([src, n]) => (
                              <div key={src} className="part-sub">
                                <span className="sub-name">{src}</span>
                                <span className="sub-bar" aria-hidden="true">
                                  <span
                                    className={`sub-fill ${g}`}
                                    style={{ width: `${Math.max(1, (n / Math.max(1, tok)) * 100)}%` }}
                                  />
                                </span>
                                <span className="sub-cost">{Math.round(n).toLocaleString("en-US")}</span>
                                <span className="sub-share">{percent(report.first_request!.tokens > 0 ? n / report.first_request!.tokens : 0)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Session Tools */}
        {allToolRows.length > 0 && (
          <section id="tools" className="section" aria-labelledby="tools-title">
            <div className="sec-head">
              <h2 id="tools-title" className="sec-title">
                Tools
                {neverCalled && neverCalled.length > 0 && (
                  <span className="waste-badge">
                    <span className="dot-waste" aria-hidden="true" />
                    <span>{neverCalled.length} never called</span>
                    <strong>{dollars(unusedCost)}</strong>
                  </span>
                )}
              </h2>

              {neverCalled && neverCalled.length > 0 && (
                <SegmentedSwitch
                  label="Filter tools"
                  value={toolFilter}
                  onChange={(next) => {
                    setToolFilter(next);
                    setShowAllTools(false);
                  }}
                  options={[
                    { value: "all", label: `All (${allToolRows.length})` },
                    { value: "called", label: `Called (${calledToolCount})` },
                    { value: "unused", label: `Never called (${neverCalled.length})` },
                  ]}
                />
              )}
            </div>

            <div className="tk-table session-tools-table">
              <div className="tk-thead">
                <span>#</span>
                <span>Tool</span>
                <span>Def / Calls / Output</span>
                <span className="right">Calls</span>
                <span className="right">Total</span>
              </div>

              <ol className="tk-rows" onPointerLeave={() => setHoveredTool(null)}>
                {visibleTools.map((t, i) => {
                  const relWidth = Math.max(1.2, (t.cost / maxToolCost) * 100);
                  return (
                    <li
                      key={t.name}
                      className={`mrow session-tools-row${t.unused ? " is-waste" : ""}`}
                      onPointerEnter={() => setHoveredTool(t)}
                    >
                      <span className="rank">{String(i + 1).padStart(2, "0")}</span>
                      <span className="tool-name" title={t.name}>
                        {t.unused && <span className="dot-waste" aria-hidden="true" />}
                        {toolLabel(t.name)}
                      </span>
                      <span className="bar-track" aria-hidden="true">
                        <span className="bar-stack" style={{ width: `${relWidth}%` }}>
                          {t.definition_cost > 0 && (
                            <i className={t.unused ? "waste" : "prefix"} style={{ flexGrow: (t.definition_cost / Math.max(1e-9, t.cost)) * 100, flexBasis: 0 }} />
                          )}
                          {t.calls_cost > 0 && (
                            <i className="output" style={{ flexGrow: (t.calls_cost / Math.max(1e-9, t.cost)) * 100, flexBasis: 0 }} />
                          )}
                          {t.outputs_cost > 0 && (
                            <i className="context" style={{ flexGrow: (t.outputs_cost / Math.max(1e-9, t.cost)) * 100, flexBasis: 0 }} />
                          )}
                        </span>
                      </span>
                      <span className="mono-dim right">{t.calls.toLocaleString("en-US")}</span>
                      <span className="mono-strong right">{dollars(t.cost)}</span>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="sec-foot">
              <div className="readout compact" aria-live="polite">
                {hoveredTool ? (
                  <span className="readout-parts">
                    <strong>{toolLabel(hoveredTool.name)}</strong>
                    <span className="readout-item">
                      <i className={`sw ${hoveredTool.calls === 0 ? "waste" : "prefix"}`} />
                      Def <b>{defsKnown ? dollars(hoveredTool.definition_cost) : "—"}</b>
                    </span>
                    <span className="readout-item">
                      <i className="sw output" />
                      Calls <b>{dollars(hoveredTool.calls_cost)}</b>
                    </span>
                    <span className="readout-item">
                      <i className="sw context" />
                      Outputs <b>{dollars(hoveredTool.outputs_cost)}</b>
                    </span>
                  </span>
                ) : (
                  <span className="readout-key">
                    <span className="readout-item"><i className="sw prefix" />Definition</span>
                    <span className="readout-item"><i className="sw output" />Calls</span>
                    <span className="readout-item"><i className="sw context" />Outputs</span>
                  </span>
                )}
              </div>

              {collapsibleTools && (
                <button type="button" className="btn-ghost" onClick={() => setShowAllTools((v) => !v)}>
                  {showAllTools ? `Show top ${TOOLS_LIMIT}` : `Show all ${filteredTools.length}`}
                </button>
              )}
            </div>

            {!defsKnown && (
              <p className="mono-dim" style={{ marginTop: 10, fontSize: 12 }}>
                Tools never called: not known for this session.
              </p>
            )}
          </section>
        )}

        {/* Costliest tool outputs with context-multiplication badge */}
        {costliestOutputs.length > 0 && (
          <section id="outputs" className="section" aria-labelledby="outputs-title">
            <div className="sec-head">
              <h2 id="outputs-title" className="sec-title">
                Costliest outputs
                {report.tools.outputs > 0 && (
                  <span className="sec-sub stat-strip">
                    <span>{plural(report.tools.outputs, "output")}</span>
                    <span>{report.tools.mean_sends.toFixed(1)}× avg re-sends</span>
                  </span>
                )}
              </h2>
            </div>

            <div className="tk-table outputs-table">
              <div className="tk-thead">
                <span>Tool &amp; output</span>
                <span className="right">Size</span>
                <span className="right">Re-sent</span>
                <span className="right">Cost</span>
              </div>

              <ol className="tk-rows">
                {costliestOutputs.map((o, i) => (
                  <li key={i} className="mrow outputs-row">
                    <span className="output-label" title={o.label}>
                      <b>{toolLabel(o.tool)}</b>
                      {o.label}
                    </span>
                    <span className="mono-dim right">{shortNumber(o.tokens)} tok</span>
                    <span className="right">
                      <span className="sends-pill">{Math.round(o.sends)}×</span>
                    </span>
                    <span className="mono-strong right">{dollars(o.cost)}</span>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        {/* Subagents & role split */}
        {agentBreakdownRows.length > 0 && (
          <section id="subagents" className="section" aria-labelledby="subagents-title">
            <div className="sec-head">
              <h2 id="subagents-title" className="sec-title">
                Agents
                <span className="sec-sub stat-strip">
                  <span>{plural(report.subagents.started, "subagent")}</span>
                  <span>{dollars(report.subagents.cost)} ({percent(report.subagents.share)})</span>
                </span>
              </h2>
            </div>

            <div className="tk-table subagents-table">
              <div className="tk-thead">
                <span>Agent</span>
                <span>Share</span>
                <span className="right">Runs</span>
                <span className="right">Calls</span>
                <span className="right">Cost</span>
              </div>

              <ol className="tk-rows">
                {agentBreakdownRows.map((row) => (
                  <li key={row.key} className={`mrow subagents-row${row.sub ? " sub-indent" : ""}`}>
                    <span className={row.sub ? "mono-main" : "mono-strong"}>{row.label}</span>
                    <span className="bar-track" aria-hidden="true">
                      {!row.unpriced && row.cost > 0 && total > 0 && (
                        <span
                          className={`bar-fill ${row.sub ? "strong" : "neutral"}`}
                          style={{ width: `${Math.max(1.5, (row.cost / total) * 100)}%` }}
                        />
                      )}
                    </span>
                    <span className="mono-dim right">{row.runs != null ? row.runs.toLocaleString("en-US") : "—"}</span>
                    <span className="mono-dim right">{row.calls.toLocaleString("en-US")}</span>
                    <span className={`${row.unpriced ? "mono-dim" : "mono-strong"} right`}>
                      {row.unpriced ? "no price" : dollars(row.cost)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {report.subagents.runs && report.subagents.runs.length > 0 && (
              <div className="tk-table subruns-table">
                <div className="tk-thead">
                  <span>Subagent run</span>
                  <span>Model</span>
                  <span>Split</span>
                  <span className="right">Growth</span>
                  <span className="right">Calls</span>
                  <span className="right">Cost</span>
                  <span aria-hidden="true" />
                </div>

                <ol className="tk-rows">
                  {report.subagents.runs.map((run, idx) => {
                    const allUnpriced = run.calls > 0 && run.unpriced === run.calls;
                    const mult =
                      run.growth && run.growth.first_input > 0
                        ? `${(run.growth.last_input / run.growth.first_input).toFixed(1)}×`
                        : "—";
                    return (
                      <li key={run.id}>
                        <button
                          type="button"
                          className="mrow subrun-row"
                          onClick={() => setOpenSubagentIdx(idx)}
                        >
                          <span className="subrun-who" title={run.description || run.id}>
                            <span className="micro-tag">{run.type}</span>
                            <span className="subrun-desc">
                              {run.description || shortId(run.id)}
                            </span>
                          </span>
                          <span className="mono-dim truncate" title={run.models.join(", ")}>
                            {run.models.length > 0 ? run.models.join(", ") : "—"}
                          </span>
                          <span className="s-split" aria-hidden="true">
                            {run.cost > 0 &&
                              GROUPS.map((g) => {
                                const v = run.groups[g.key] ?? 0;
                                if (v <= 0) return null;
                                return (
                                  <i
                                    key={g.key}
                                    className={g.key}
                                    style={{ flexGrow: (v / run.cost) * 100, flexBasis: 0 }}
                                  />
                                );
                              })}
                          </span>
                          <span className="right">
                            {mult !== "—" ? (
                              <span className="sends-pill">{mult}</span>
                            ) : (
                              <span className="mono-dim">—</span>
                            )}
                          </span>
                          <span className="mono-dim right">{run.calls.toLocaleString("en-US")}</span>
                          <span className={`${allUnpriced ? "mono-dim" : "mono-strong"} right`}>
                            {allUnpriced ? "no price" : dollars(run.cost)}
                          </span>
                          <span className="s-arrow" aria-hidden="true">→</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {report.subagents.repeated_tool_calls > 0 && (
              <div className="modal-callout" style={{ marginTop: 12 }}>
                <span className="dot-waste" aria-hidden="true" />
                <span>
                  {plural(report.subagents.repeated_tool_calls, "repeated subagent call")} ({dollars(report.subagents.repeated_output_cost)})
                  {report.subagents.repeat_examples.length > 0 ? ` — ${report.subagents.repeat_examples.join(", ")}` : ""}
                </span>
              </div>
            )}
          </section>
        )}

        <Notes made={made} notes={report.notes} notesTerm="This session" inDollars={report.unit !== "tokens"} />
      </main>

      {openSubagentIdx !== null && report.subagents.runs && report.subagents.runs[openSubagentIdx] && (
        <SubagentModal
          run={report.subagents.runs[openSubagentIdx]!}
          index={openSubagentIdx}
          totalCount={report.subagents.runs.length}
          sessionTotal={total}
          unit={report.unit}
          onClose={() => setOpenSubagentIdx(null)}
          onPrev={() => setOpenSubagentIdx((i) => (i !== null && i > 0 ? i - 1 : i))}
          onNext={() =>
            setOpenSubagentIdx((i) =>
              i !== null && report.subagents.runs && i < report.subagents.runs.length - 1 ? i + 1 : i,
            )
          }
        />
      )}
    </div>
  );
}
