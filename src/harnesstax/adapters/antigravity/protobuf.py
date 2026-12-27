"""Reading protobuf messages without their schema, which Antigravity does not publish."""

from __future__ import annotations

from collections.abc import Iterator

VARINT, FIXED64, BYTES, FIXED32 = 0, 1, 2, 5  # wire types


def fields(message: bytes) -> Iterator[tuple[int, int | bytes]]:
    """Every (field number, value) of a message: an int, or the bytes of a string or an inner message. Raises
    ValueError where the bytes are not a message."""
    at = 0
    while at < len(message):
        key, at = _varint(message, at)
        number, wire = key >> 3, key & 7
        if wire == VARINT:
            value, at = _varint(message, at)
        else:
            if wire == BYTES:
                size, at = _varint(message, at)
            elif wire in (FIXED64, FIXED32):
                size = 8 if wire == FIXED64 else 4
            else:
                raise ValueError(f"wire type {wire}")
            if at + size > len(message):
                raise ValueError("the message is cut short")
            value, at = message[at : at + size], at + size
        yield number, value


def every(message: bytes, *path: int) -> list[int | bytes]:
    """Every value at a path of field numbers. What is not a message on the way there holds none."""
    found: list[int | bytes] = [message]
    for number in path:
        inner = []
        for value in found:
            if isinstance(value, bytes):
                try:
                    inner += [v for n, v in fields(value) if n == number]
                except ValueError:
                    continue
        found = inner
    return found


def number(message: bytes, *path: int) -> int:
    """The first number at a path, or 0: protobuf leaves out the fields that are 0."""
    return next((v for v in every(message, *path) if isinstance(v, int)), 0)


def text(message: bytes, *path: int) -> str:
    """The first string at a path, or ""."""
    return next((v.decode("utf-8", "replace") for v in every(message, *path) if isinstance(v, bytes)), "")


def _varint(message: bytes, at: int) -> tuple[int, int]:
    """The variable-length number at a position, and the position after it."""
    value = shift = 0
    while at < len(message) and shift < 70:
        byte = message[at]
        value |= (byte & 0x7F) << shift
        at, shift = at + 1, shift + 7
        if byte < 0x80:
            return value, at
    raise ValueError("not a varint")
