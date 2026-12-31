"""4-tier price resolution for MCA providers (user overrides, provider catalog, bundled prices, logged-cost fallback)."""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from functools import cache
from pathlib import Path
from typing import Protocol

from ... import prices
from ...session import Price, Usage

_PRICES_FILE = Path(__file__).with_name("prices.json")


class PriceNotes(Protocol):
    """Subset of session notes mutated while resolving call prices."""

    opencode_go: bool
    sarvam_inr: bool
    calibrated_models: set[str]


@cache
def _catalog() -> dict:
    return json.loads(_PRICES_FILE.read_text(encoding="utf-8"))


INR_PER_USD: float = float(_catalog()["inr_per_usd"])


def _is_peak(sent_at: str) -> bool:
    """Whether an ISO time falls in DeepSeek's peak hours (MCA's `src/providers/shared/peak.ts`)."""
    try:
        at = datetime.fromisoformat(sent_at.replace("Z", "+00:00"))
    except ValueError:
        return False
    if at.tzinfo is not None:
        at = at.astimezone(timezone.utc)
    return at.weekday() < 5 and (1 <= at.hour < 4 or 6 <= at.hour < 10)


def _to_price(entry: dict, prompt_tokens: int, sent_at: str = "") -> Price:
    """Turn a catalog entry into a USD `Price`, applying long-context tiers, peak hours and INR conversion."""
    currency = str(entry.get("currency") or "USD").upper()
    peak = float(entry.get("peak", 1)) if _is_peak(sent_at) else 1.0
    long_tier = entry.get("long")
    if long_tier and prompt_tokens > long_tier["above"]:
        entry = long_tier
    scale = peak / INR_PER_USD if currency == "INR" else peak
    inp = float(entry["input"]) * scale
    read = float(entry["cache_read"]) * scale
    write = float(entry.get("cache_write", entry["input"])) * scale
    write_long = float(entry.get("cache_write_long", write / scale)) * scale
    out = float(entry["output"]) * scale
    return Price(inp, read, write, write_long, out)


def lookup_provider_table(provider: str, model: str, prompt_tokens: int, service_tier: str | None,
                          sent_at: str = "") -> Price | None:
    """Look up `(provider, model)` in `mca/prices.json`, applying service tiers and long-context pricing."""
    table = _catalog()["providers"].get(provider)
    if not table:
        return None
    bare = model.lower().strip().rsplit("/", 1)[-1]
    norm = prices.normalize(model)
    keys = []
    if service_tier:
        keys += [f"{bare}:{service_tier.lower()}", f"{norm}:{service_tier.lower()}"]
    keys += [model.lower().strip(), bare, norm]
    entry = next((table[k] for k in keys if k in table), None)
    return _to_price(entry, prompt_tokens, sent_at) if entry is not None else None


def resolve_price(provider: str, model: str, usage: Usage, logged_cost, currency: str,
                  service_tier: str | None, unbilled: bool, notes: PriceNotes, sent_at: str = "") -> Price | None:
    """Resolve a call's `Price` across 4 tiers:
    1. User override in `~/.harnesstax/prices.json` (always wins).
    2. Provider-specific catalog rates (`openrouter`, `opencode-go` API-equivalent list prices, `opencode`,
       `fireworks`, `tinker`, `sarvam`) or HarnessTax's bundled `prices.json` (for Claude, GPT, Kimi K3).
    3. Remaining MCA provider tables (`deepseek`, `minimax`, `stepfun`, `gemini`, newer `anthropic`/`openai`).
    4. Logged-cost calibration fallback for unknown/unlisted models (exact total spend).

    In tiers 2 and 3 the table gives the ratios between the rates, and a positive logged cost their level: it knows
    peak hours, price changes and what an OpenRouter host really billed.
    """
    if unbilled:
        return Price(0.0, 0.0, 0.0, 0.0, 0.0)

    prov = provider.lower().strip()
    if prov == "opencode-go":
        notes.opencode_go = True
    if prov == "sarvam" or currency.upper() == "INR":
        notes.sarvam_inr = True

    # Tier 1: explicit user override in ~/.harnesstax/prices.json
    override = ((prices.user_price(f"{prov}/{model}", usage.input) if prov else None)
                or prices.user_price(model, usage.input))
    if override is not None:
        return override

    cost_usd = None
    if isinstance(logged_cost, (int, float)) and logged_cost > 0:
        cost_usd = float(logged_cost) / INR_PER_USD if currency.upper() == "INR" else float(logged_cost)

    # Tier 2a: provider-specific catalog rates
    if prov in _catalog()["provider_specific"]:
        found = lookup_provider_table(prov, model, usage.input, service_tier, sent_at)
        if found is not None:
            return _match_bill(found, usage, cost_usd)

    # Tier 2b: HarnessTax's bundled prices.json (exact match with paper prices for Claude/GPT/Kimi K3)
    shared = prices.price(model, usage.input)
    if shared is not None:
        billed = _match_bill(shared, usage, cost_usd)
        return None if billed is shared else billed  # None: let split.py resolve from prices.json

    # Tier 3: remaining MCA provider tables
    found = lookup_provider_table(prov, model, usage.input, service_tier, sent_at)
    if found is not None:
        return _match_bill(found, usage, cost_usd)

    # Tier 4: logged-cost calibration fallback for unknown/unlisted models not in any table
    if cost_usd is not None:
        weighted = usage.fresh * 1.0 + usage.cache_read * 0.10 + usage.cache_write * 1.0 + usage.output * 4.0
        if weighted > 0:
            base = 1e6 * cost_usd / weighted
            if model:
                notes.calibrated_models.add(model)
            return Price(base, base * 0.10, base, base, base * 4.0)

    return None


def _match_bill(p: Price, u: Usage, cost_usd: float | None) -> Price:
    """Scale `p` uniformly so its total on `u` equals the billed `cost_usd`, preserving the ratios between its rates.
    `p` itself when there is no bill, or it already agrees."""
    est = (u.fresh * p.input + u.cache_read * p.cache_read + u.cache_write * p.cache_write
           + u.cache_write_long * p.cache_write_long + u.output * p.output) / 1e6
    if cost_usd is None or est <= 0 or math.isclose(est, cost_usd, rel_tol=1e-9):
        return p
    factor = cost_usd / est
    return Price(p.input * factor, p.cache_read * factor, p.cache_write * factor,
                 p.cache_write_long * factor, p.output * factor)
