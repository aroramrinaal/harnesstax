"""The live single-session web UIs running on this computer: which session log each one shows.

`harnesstax report LOG --open --live` notes itself here while it serves, so that whoever asks about the same log
later (MCA's /ht, another terminal) finds the page already up, and can stop it, instead of starting a second one."""

from __future__ import annotations

import hashlib
import json
import os
import signal
import socket
import time
from pathlib import Path
from urllib.parse import urlsplit

from . import prices

WAIT = 2.0  # seconds `stop` waits for the server to go


def _note(path: Path) -> Path:
    """The file that says a live web UI shows `path`: named after the log's full path, one per log."""
    try:
        full = str(Path(path).resolve())
    except OSError:
        full = str(path)
    return prices.home() / "live" / f"{hashlib.sha1(full.encode('utf-8', 'surrogatepass')).hexdigest()[:16]}.json"


def register(path: Path, url: str) -> None:
    """Note that this process serves `path` live at `url`. Never fails: the note is a convenience."""
    try:
        folder = prices.private_home() / "live"
        folder.mkdir(mode=0o700, exist_ok=True)
        note = _note(path)
        part = note.with_name(f"{note.name}.{os.getpid()}.part")
        part.write_text(json.dumps({"pid": os.getpid(), "url": url, "path": str(path), "started": time.time()}))
        os.replace(part, note)
    except OSError:
        pass


def unregister(path: Path) -> None:
    """Drop this process's note for `path`; another server's note, written since, stays."""
    note = _note(path)
    try:
        if json.loads(note.read_text()).get("pid") == os.getpid():
            note.unlink(missing_ok=True)
    except (OSError, ValueError, AttributeError):
        pass


def find(path: Path) -> dict | None:
    """The live web UI showing `path`, as {"url", "pid", "started"}; None when none runs. A note whose server is
    gone (killed before it could drop it) is removed."""
    note = _note(path)
    try:
        state = json.loads(note.read_text())
        pid, url = int(state["pid"]), str(state["url"])
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if _alive(pid) and _answers(url):
        return {"url": url, "pid": pid, "started": state.get("started")}
    try:
        note.unlink(missing_ok=True)
    except OSError:
        pass
    return None


def stop(path: Path) -> dict | None:
    """Stop the live web UI showing `path`; what it was (as `find` gives it), or None when none ran."""
    found = find(path)
    if not found:
        return None
    try:
        os.kill(found["pid"], signal.SIGTERM)
    except OSError:
        pass
    deadline = time.monotonic() + WAIT
    while time.monotonic() < deadline and _alive(found["pid"]):
        time.sleep(0.05)
    try:
        _note(path).unlink(missing_ok=True)
    except OSError:
        pass
    return found


def _alive(pid: int) -> bool:
    """Whether a process with this id runs."""
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except PermissionError:
        return True  # it runs, as someone else
    except OSError:
        return False
    return True


def _answers(url: str) -> bool:
    """Whether something listens where `url` points: a process id alone could be another program's by now."""
    parts = urlsplit(url)
    if not parts.hostname or not parts.port:
        return False
    try:
        with socket.create_connection((parts.hostname, parts.port), timeout=0.5):
            return True
    except OSError:
        return False
