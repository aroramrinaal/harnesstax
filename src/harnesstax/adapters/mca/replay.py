"""Transcript replay state machine for one MCA agent (`main` or a `subagent`)."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

from ...formatting import dollars, listing
from ...session import Call, CompactionEvent, Item, Session, ToolCall
from .. import Interned
from .discovery import fork_boundary, is_subagent_header, simulation_marker
from .messages import (
    Slot,
    accepted_history,
    complete_history,
    context_items,
    message_slot,
    parse_usage,
    reply_slot,
    response_items,
    stored_message_len,
)
from .pricing import INR_PER_USD, resolve_price


@dataclass
class Notes:
    """Session-level accounting notes accumulated across main + subagent transcripts."""

    opencode_go: bool = False
    sarvam_inr: bool = False
    missing_blobs: int = 0
    mask_compactions: int = 0
    calibrated_models: set[str] = field(default_factory=set)
    unmetered: int = 0
    title_usd: float = 0.0
    title_inr: float = 0.0

    def render(self) -> list[str]:
        out: list[str] = []
        if self.opencode_go:
            out.append("OpenCode Go is subscription-billed (allowance-covered); costs shown are at API-equivalent list prices.")
        if self.sarvam_inr:
            out.append(f"Sarvam bills in INR; costs are converted to USD at {INR_PER_USD:g} INR/USD "
                       "(override in ~/.harnesstax/prices.json).")
        if self.calibrated_models:
            out.append(f"Per-part rates for {listing(sorted(self.calibrated_models), 4)} were estimated from MCA's "
                       "logged per-call USD totals (total spend is exact). Add exact rates in ~/.harnesstax/prices.json.")
        if self.title_usd or self.title_inr:
            extra_usd = self.title_usd + self.title_inr / INR_PER_USD
            if extra_usd > 0:
                out.append(f"Session title requests spent an additional {dollars(extra_usd)} "
                           "(not split by token part).")
        if self.mask_compactions:
            noun = "sweep" if self.mask_compactions == 1 else "sweeps"
            out.append(f"Context masking ran {self.mask_compactions} {noun} (replaced old tool outputs with short placeholders).")
        if self.unmetered:
            some = "1 request was" if self.unmetered == 1 else f"{self.unmetered} requests were"
            out.append(f"{some} cut off before the provider reported usage, so any cost is not counted.")
        if self.missing_blobs:
            out.append("Some referenced blobs were missing on disk; their sizes were estimated from billed tokens.")
        return out


def load_agent(path: Path, rows: list[dict], header: dict, agent_id: str, role: str,
               session: Session, prefixes: Interned, notes: Notes) -> bool:
    """Replay one MCA transcript (`main` or a `subagent`) into `session`. Returns True if tool defs were logged."""
    late_costs: dict[str, float] = {
        r["responseId"]: float(r["cost"])
        for r in rows
        if r.get("type") == "late_cost" and isinstance(r.get("responseId"), str)
        and isinstance(r.get("cost"), (int, float))
    }

    default_provider = str(header.get("provider") or "")
    header_model = header.get("model")
    default_model = str(header_model.get("id") if isinstance(header_model, dict) else (header_model or ""))
    params = header.get("params")
    service_tier = params.get("serviceTier") if isinstance(params, dict) else None

    from_agent = is_subagent_header(header) or role == "subagent"
    contexts: dict[str, list[Item]] = {}
    current_context_hash: str | None = None
    tools_logged = False

    committed_slots: list[Slot] = []
    active_slots: list[Slot] = []
    in_task = False
    declined = False  # a safety check declined the task's last request
    prev_items: list[Item] = []
    open_tools: dict[str, ToolCall] = {}
    agent_input_calls = 0

    def diff_items(cur_items: list[Item]) -> tuple[int, list[Item]]:
        nonlocal prev_items
        keep = 0
        limit = min(len(prev_items), len(cur_items))
        while keep < limit and prev_items[keep] is cur_items[keep]:
            keep += 1
        new = cur_items[keep:]
        prev_items = cur_items
        return keep, new

    boundary = fork_boundary(header)
    # Replay inherited messages and compactions into the context, but discard their accounting.
    history = Session("MCA", str(path), agent_id, [], {}, []) if boundary else None
    history_notes = Notes()
    destination, current_notes = session, notes
    for r in rows:
        inherited = history is not None and r.get("seq", boundary + 1) <= boundary
        session = history if inherited else destination
        notes = history_notes if inherited else current_notes
        kind = r.get("type")
        ts = str(r.get("t") or "")

        if kind == "context":
            chash = str(r.get("hash") or "")
            prefix_items, tlogged = context_items(path, r, prefixes, notes)
            contexts[chash] = prefix_items
            current_context_hash = chash
            tools_logged = tools_logged or tlogged

        elif kind == "prompt":
            active_slots = list(committed_slots)
            in_task = True
            declined = False

        elif kind == "message":
            msg = r.get("message")
            if not isinstance(msg, dict):
                continue
            history_slots = active_slots if in_task else committed_slots
            slot = message_slot(path, msg, open_tools, notes, from_agent=from_agent,
                                before=history_slots[-1] if history_slots else None)
            if slot is not None:
                history_slots.append(slot)

        elif kind == "request":
            partial = bool(r.get("partial"))
            refusal = r.get("refusal") if isinstance(r.get("refusal"), dict) else None
            declined = refusal is not None
            usage = parse_usage(r.get("usage"))
            if partial and usage.input == 0 and usage.output == 0:
                notes.unmetered += not simulation_marker(r)
                continue

            chash = str(r.get("context") or current_context_hash or "")
            prefix = contexts.get(chash) or [Item("harness_prompt", None)]
            target_slots = active_slots if in_task else committed_slots
            if simulation_marker(r):
                # A later real call can still send this reply as context. Don't register fake tools.
                if r.get("joined") is not False and not partial:
                    msg = r.get("message") or {}
                    target_slots.append(reply_slot(msg, response_items(msg, usage, agent_id, open_tools, None)))
                continue
            sent = r.get("sent")
            sent_slots = target_slots[: min(sent, len(target_slots))] if isinstance(sent, int) and sent >= 0 else target_slots

            cur_items = [it for s in sent_slots for it in s.items]
            notice = r.get("notice")
            if isinstance(notice, str) and notice:
                cur_items.append(Item("instructions", len(notice), name="runtime notice"))
            # First new call must carry all inherited context into the token splitter.
            keep, new = (0, []) if inherited else diff_items(cur_items)

            req_provider = str(r.get("provider") or default_provider)
            req_model = str(r.get("model") or default_model)
            req_cost = r.get("cost")
            if req_cost is None and isinstance(r.get("responseId"), str):
                req_cost = late_costs.get(r["responseId"])
            unbilled = bool(refusal and refusal.get("unbilled"))
            timing = r.get("timing")
            call_time = str((timing.get("sentAt") if isinstance(timing, dict) else None) or ts)
            call_price = resolve_price(
                req_provider, req_model, usage, req_cost, str(r.get("currency") or "USD"),
                service_tier=service_tier, unbilled=unbilled, notes=notes, sent_at=call_time,
            )

            call = Call(agent_id, req_model, usage, prefix, keep, new, role=role, time=call_time, price=call_price,
                        provider=req_provider)
            msg = r.get("message") if isinstance(r.get("message"), dict) else {}
            joined = r.get("joined") is not False and not partial
            resp_items = response_items(msg, usage, agent_id, open_tools, session if joined else None)
            call.response = resp_items
            session.calls.append(call)
            if usage.input and not inherited:
                agent_input_calls += 1

            if joined:
                if not _counts_earlier_reasoning(req_provider, req_model):
                    resp_items = [it for it in resp_items if it.part != "reasoning"]
                target_slots.append(reply_slot(msg, resp_items))

        elif kind == "compaction":
            aux_indices = _emit_compaction_requests(r, agent_id, default_provider, default_model, service_tier,
                                                    late_costs, len(prev_items), ts, session, notes)
            if r.get("error") is not None:
                continue
            committed_slots, active_slots = _apply_compaction(r, path, agent_id, agent_input_calls, aux_indices,
                                                              in_task, committed_slots, active_slots, session, notes)

        elif kind == "task_end":
            if in_task:
                if r.get("status") == "done":
                    committed_slots = active_slots
                elif r.get("kept") is True:
                    committed_slots = (accepted_history(active_slots) if declined
                                       else complete_history(path, active_slots, open_tools, notes))
                active_slots = []
                in_task = False

        elif kind in ("title", "title_cost"):
            tcost = r.get("cost")
            if isinstance(tcost, (int, float)) and tcost > 0:
                if str(r.get("currency") or "USD").upper() == "INR":
                    notes.title_inr += float(tcost)
                else:
                    notes.title_usd += float(tcost)

    if history:
        destination.copied += sum(bool(c.usage.input or c.usage.output) for c in history.calls)
    return tools_logged


def _counts_earlier_reasoning(provider: str, model: str) -> bool:
    """Whether a provider bills the reasoning of earlier replies as input again. All we could measure do, but for Gemini
    on OpenCode Console, which translates each request: in 107 recorded calls the input grew by neither the reasoning nor
    the summary MCA sends back. The same models on OpenRouter do count it."""
    return not (provider == "opencode" and model.lower().rsplit("/", 1)[-1].startswith("gemini"))


def _emit_compaction_requests(row: dict, agent_id: str, default_provider: str, default_model: str,
                              service_tier: str | None, late_costs: dict[str, float],
                              keep: int, ts: str, session: Session, notes: Notes) -> list[int]:
    """Emit every summary request in a `compaction` line as an `auxiliary` call (even when compaction errored)."""
    indices: list[int] = []
    for creq in row.get("requests") or []:
        if not isinstance(creq, dict) or not creq.get("usage") or simulation_marker(creq):
            continue
        cu = parse_usage(creq.get("usage"))
        cprov = str(creq.get("provider") or default_provider)
        cmod = str(creq.get("model") or default_model)
        ccost = creq.get("cost")
        if ccost is None and isinstance(creq.get("responseId"), str):
            ccost = late_costs.get(creq["responseId"])
        timing = creq.get("timing")
        ctime = str((timing.get("sentAt") if isinstance(timing, dict) else None) or ts)
        cprice = resolve_price(
            cprov, cmod, cu, ccost, str(creq.get("currency") or "USD"),
            service_tier=service_tier, unbilled=False, notes=notes, sent_at=ctime,
        )
        indices.append(len(session.calls))
        session.calls.append(Call(agent_id, cmod, cu, [], keep, [], role="auxiliary", time=ctime, price=cprice,
                                  provider=cprov))
    return indices


def _apply_compaction(row: dict, path: Path, agent_id: str, calls_before: int, aux_indices: list[int],
                      in_task: bool, committed_slots: list[Slot], active_slots: list[Slot],
                      session: Session, notes: Notes) -> tuple[list[Slot], list[Slot]]:
    """Apply Stage-1 `mask` (in-place tool output replacement) or Stage-2 `summary` checkpoint rewrite."""
    stage = row.get("stage")
    used_raw = row.get("used")
    used = int(used_raw) if isinstance(used_raw, (int, float)) and used_raw > 0 else 0
    after_raw = row.get("afterTokens")
    after_est = int(after_raw) if isinstance(after_raw, (int, float)) and after_raw >= 0 else None
    manual = bool(row.get("manual"))
    if stage == "mask":
        placeholders = row.get("placeholders") or {}
        if isinstance(placeholders, dict) and placeholders:
            notes.mask_compactions += 1
            target = active_slots if in_task else committed_slots
            # Replace oldest unmasked occurrence per tool_call_id so reused IDs (e.g. `call_0`) stay protected.
            remaining = dict(placeholders)
            masked_count = 0
            for idx, slot in enumerate(target):
                if not remaining:
                    break
                if slot.tool_call_id and slot.tool_call_id in remaining:
                    old = slot.items[0] if slot.items else None
                    if old and old.masked:
                        continue
                    replacement = str(remaining.pop(slot.tool_call_id))
                    target[idx] = Slot(
                        [Item("tool_output", len(replacement),
                              name=old.name if old else "", label=old.label if old else "", masked=True)],
                        tool_call_id=slot.tool_call_id,
                    )
                    masked_count += 1
            session.compaction_events.append(CompactionEvent(
                agent=agent_id, stage="mask", calls_before=calls_before, used=used, after_estimate=after_est,
                masked=masked_count or len(placeholders), manual=manual,
            ))
    elif stage == "summary":
        session.compactions += 1
        checkpoint = Slot([Item("summary", stored_message_len(path, row.get("message"), notes))])
        kept_raw = row.get("kept")
        replaced_raw = row.get("replaced")
        kept_val = int(kept_raw) if isinstance(kept_raw, int) and kept_raw >= 0 else None
        replaced_val = int(replaced_raw) if isinstance(replaced_raw, int) and replaced_raw >= 0 else None
        if in_task:
            k = min(kept_val, len(active_slots)) if kept_val and kept_val > 0 else 0
            active_slots = [checkpoint] + (active_slots[-k:] if k else [])
        else:
            if replaced_val is not None:
                rep = min(replaced_val, len(committed_slots))
                committed_slots = [checkpoint] + committed_slots[rep:]
            else:
                k = min(kept_val, len(committed_slots)) if kept_val and kept_val > 0 else 0
                committed_slots = [checkpoint] + (committed_slots[-k:] if k else [])
        session.compaction_events.append(CompactionEvent(
            agent=agent_id, stage="summary", calls_before=calls_before, used=used, after_estimate=after_est,
            kept=kept_val, replaced=replaced_val, manual=manual, aux_calls=aux_indices,
        ))
    return committed_slots, active_slots
