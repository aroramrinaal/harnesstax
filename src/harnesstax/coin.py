"""The coin `harnesstax all` shows on a terminal while it finds and reads the logs, and then beside the overview's first
lines: its art, its colors, and how it is drawn and erased."""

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
    bold, gray, drawn = _inks(theme)

    coin = width > len(COIN[1]) + 2 + len(WORKING)
    if coin:  # a clear line above it, off the command just typed, and one below, off the window's edge; the cursor then
        # goes back up to the coin's last line, which is the line of progress
        name = "HarnessTax"
        sys.stderr.write(f"\n{drawn(COIN[0])}\n{drawn(COIN[1])}  {bold[0]}{name}{bold[1]}{WORKING[len(name):]}\n"
                         f"{drawn(COIN[2])}\n\x1b[A")
        sys.stderr.flush()

    def show(n: int, total: int) -> None:
        """Rewrite the line of progress: how many of the `total` logs to read have been read."""
        lead = f"{COIN[2]}  " if coin else "HarnessTax: "
        text = f"reading {n:,} of {plural(total, 'session log')}…"[: width - 1 - len(lead)]  # cut to fit the line
        sys.stderr.write(f"\r{drawn(lead) if coin else lead}{gray[0]}{text}{gray[1]}\x1b[K")
        sys.stderr.flush()

    try:
        yield show
    finally:  # the line of progress, then the coin above it and its clear line (erasing the screen to its end instead
        # would, in tmux, keep the coin in the scrollback)
        sys.stderr.write("\r\x1b[2K" + "\x1b[A\x1b[2K" * (len(COIN) if coin else 0))
        sys.stderr.flush()


def beside(text: str, theme: str | None, width: int) -> str:
    """The overview with the coin left of its first lines, where the coin of `working` was, so that it stays on the
    screen: a clear line, then the lines above the overview's first blank one beside the coin's last ones. `width` is
    the terminal's, 0 for none. The text as it is without a terminal, or where the coin has no room."""
    head, blank, rest = text.partition("\n\n")
    lines = head.split("\n")
    longest = max(len(re.sub(r"\x1b\[[0-9;]*m", "", line)) for line in lines)
    if not blank or len(lines) > len(COIN) or len(COIN[1]) + 2 + longest > width:
        return text
    drawn = _inks(theme)[2]
    lines = [""] * (len(COIN) - len(lines)) + lines
    return "\n" + "\n".join(f"{drawn(rim)}  {line}".rstrip() for rim, line in zip(COIN, lines)) + blank + rest


def _inks(theme: str | None) -> tuple[tuple[str, str], tuple[str, str], Callable[[str], str]]:
    """What starts and ends bold and gray in a theme, and the function that colors a line of the coin with them."""
    styles = terminal_styles(PALETTES[theme], False) if theme else {}
    bold, gray = styles.get("title", ("", "")), styles.get("muted", ("", ""))

    def drawn(line: str) -> str:
        """A line of the coin: a gray rim (silver, and calm) around a bold $."""
        rim = re.sub(r"[^ $]+", lambda run: f"{gray[0]}{run[0]}{gray[1]}", line)  # each run of blocks, gray
        return rim.replace("$", f"{bold[0]}${bold[1]}")

    return bold, gray, drawn


def live(stream) -> int:
    """The width of the terminal `stream` writes to, if it is one whose cursor can move; else 0: a pipe or a file (a
    hook's output, Pi's panel), or a terminal that says it is dumb, as the one Codex gives a command."""
    try:
        if not stream.isatty() or os.environ.get("TERM") == "dumb":
            return 0
        return os.get_terminal_size(stream.fileno()).columns
    except (AttributeError, OSError, ValueError):  # no file behind the stream (under a test, say)
        return 0
