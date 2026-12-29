"""The price of a call: Google's list prices for Gemini, by the day of the call."""

from __future__ import annotations

import json
import re
from functools import cache
from pathlib import Path

from ... import prices
from ...session import Price

EFFORT = re.compile(r"(-tiered)?-(minimal|low|medium|high|xhigh)$")  # Antigravity adds the reasoning level to the model


@cache
def _models() -> dict[str, list[dict]]:
    """Each model's prices, oldest first; each but the first gives the day it starts (`from`)."""
    return json.loads(Path(__file__).with_name("prices.json").read_text(encoding="utf-8"))["models"]


def price(model: str, prompt_tokens: int, time: str) -> Price | None:
    """The price of a call: your own from ~/.harnesstax/prices.json, else Google's on that day, else HarnessTax's
    (Antigravity also runs other providers' models). None when the model is in none of them."""
    name = EFFORT.sub("", model.lower())
    own = prices.user_price(model, prompt_tokens) or prices.user_price(name, prompt_tokens)
    if own:
        return own
    listed = [p for p in _models().get(name, []) if time >= p.get("from", "")]
    if not listed:
        return prices.price(name, prompt_tokens)
    now = listed[-1]
    write = now.get("cache_write", now["input"])
    return Price(now["input"], now["cache_read"], write, write, now["output"])
