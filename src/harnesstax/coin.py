"""The coin `harnesstax all` shows on a terminal while it finds and reads the logs: its art, its colors, and how it is
drawn and erased."""

from __future__ import annotations

import os
import re
import sys
from contextlib import contextmanager
from typing import Callable, Iterator

from .formatting import PALETTES, plural, terminal_styles

# What `harnesstax all` shows on a terminal at once, while it finds and reads the logs, which takes a few seconds even
# when nothing is new: a coin, and beside it how far the reading has got.
COIN = (" ▄▀▀▀▄", " █ $ █", " ▀▄▄▄▀")
WORKING = "HarnessTax accountant is working…"


@contextmanager
def working(theme: str | None) -> Iterator[Callable[[int, int], None] | None]:
    """While `all` finds and reads the logs: a coin on stderr at once, with how far the reading has got beside it,
    then nothing left of either, so that the overview starts where the coin was. Only on a terminal that can move its
    cursor: never for a hook, Pi's panel or Codex, which read the output. Gives the function that shows how far the
    reading has got, or None. On a terminal too narrow for the coin, the line of progress alone."""
    width = live(sys.stderr)
    if not width:
        yield None
        return
    styles = terminal_styles(PALETTES[theme], False) if theme else {}
    bold, gray = styles.get("title", ("", "")), styles.get("muted", ("", ""))

    def drawn(line: str) -> str:
        """A line of the coin: a gray rim (silver, and calm) around a bold $."""
        rim = re.sub(r"[^ $]+", lambda run: f"{gray[0]}{run[0]}{gray[1]}", line)  # each run of blocks, gray
        return rim.replace("$", f"{bold[0]}${bold[1]}")

    coin = width > len(COIN[1]) + 2 + len(WORKING)
    if coin:  # its last line is the line of progress; the cursor stays on it
        name = "HarnessTax"
        sys.stderr.write(f"{drawn(COIN[0])}\n{drawn(COIN[1])}  {bold[0]}{name}{bold[1]}{WORKING[len(name):]}\n"
                         f"{drawn(COIN[2])}")
        sys.stderr.flush()

    def show(n: int, total: int) -> None:
        """Rewrite the line of progress: how many of the `total` logs to read have been read."""
        lead = f"{COIN[2]}  " if coin else "HarnessTax: "
        text = f"reading {n:,} of {plural(total, 'session log')}…"[: width - 1 - len(lead)]  # cut to fit the line
        sys.stderr.write(f"\r{drawn(lead) if coin else lead}{gray[0]}{text}{gray[1]}\x1b[K")
        sys.stderr.flush()

    try:
        yield show
    finally:  # the line of progress, then each line of the coin above it (erasing the screen to its end instead
        # would, in tmux, keep the coin in the scrollback)
        sys.stderr.write("\r\x1b[2K" + "\x1b[A\x1b[2K" * (len(COIN) - 1 if coin else 0))
        sys.stderr.flush()


def live(stream) -> int:
    """The width of the terminal `stream` writes to, if it is one whose cursor can move; else 0: a pipe or a file (a
    hook's output, Pi's panel), or a terminal that says it is dumb, as the one Codex gives a command."""
    try:
        if not stream.isatty() or os.environ.get("TERM") == "dumb":
            return 0
        return os.get_terminal_size(stream.fileno()).columns
    except (AttributeError, OSError, ValueError):  # no file behind the stream (under a test, say)
        return 0
