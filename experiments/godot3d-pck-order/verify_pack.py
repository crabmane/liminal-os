"""Offline standalone Godot 4.8 format-4 experiment, not a general PCK reader."""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import struct

MAX_PACK = 4 * 1024 * 1024
MAX_MEMBER = 1024 * 1024
COUNT = 109
BASE = 112
ALIGN = 16
HEADER = (0x43504447, 4, 4, 8, 0, 2)
SOURCE = "d576d2ac2995f8d0eefce4ab5c09a777a7abbc80"
MANIFEST_SHA256 = "156b3748aca221d90018421e8e5edece9a82610c2714b68ec3343b70d4796324"
NAME = re.compile(r"[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*", re.ASCII)


def refuse(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def align(value: int, alignment: int) -> int:
    return (value + alignment - 1) // alignment * alignment


def read_regular(path: Path, limit: int) -> bytes:
    """No arbitrary special files, symbolic links or unbounded reads."""
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        before = os.fstat(fd)
        refuse(stat.S_ISREG(before.st_mode) and before.st_size <= limit, "Expected bounded regular file")
        data = bytearray()
        while len(data) <= limit:
            chunk = os.read(fd, min(65536, limit + 1 - len(data)))
            if not chunk: break
            data.extend(chunk)
        after = os.fstat(fd)
        refuse(len(data) == before.st_size and (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) == (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), "Input changed or is oversized")
        return bytes(data)
    finally:
        os.close(fd)


def path_valid(name: str) -> bool:
    reserved = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
    return len(name) <= 200 and NAME.fullmatch(name) is not None and all(part not in (".", "..") and not part.endswith(".") and part.split(".", 1)[0].upper() not in reserved for part in name.split("/"))


def _parse_pack(data: bytes, expected_count: int) -> tuple[dict[str, bytes], dict[str, int]]:
    """Internal seam for the two explicitly reviewed standalone layouts."""
    refuse(type(expected_count) is int and expected_count in (COUNT, 157), "Unsupported expected member count")
    refuse(type(data) is bytes and BASE + 4 <= len(data) <= MAX_PACK, "Unsupported pack size/type")
    header = struct.unpack_from("<6I2Q", data)
    refuse(header[:6] == HEADER and header[6] == BASE, "Unsupported PCK format, version, flags or file base")
    directory = header[7]
    refuse(BASE <= directory <= len(data) - 4 and directory % ALIGN == 0 and not any(data[40:BASE]), "Bad directory offset or reserved header")
    count, = struct.unpack_from("<I", data, directory)
    refuse(count == expected_count, "Unexpected member count")
    pos = directory + 4
    result: dict[str, bytes] = {}
    intervals: list[tuple[int, int, str]] = []
    folded: set[str] = set()
    previous = ""
    for _ in range(count):
        refuse(pos + 4 <= len(data), "Truncated path length")
        length, = struct.unpack_from("<I", data, pos)
        pos += 4
        refuse(4 <= length <= 200 and length % 4 == 0 and pos + length + 36 <= len(data), "Bad path length or truncated entry")
        raw = data[pos:pos+length]
        pos += length
        clean = raw.rstrip(b"\0")
        refuse(length == align(len(clean), 4) and b"\0" not in clean, "Noncanonical path padding")
        try:
            name = clean.decode("ascii", errors="strict")
        except UnicodeDecodeError as error:
            raise ValueError("Non-ASCII path") from error
        refuse(path_valid(name) and name > previous and name.casefold() not in folded, "Unsafe, duplicate or unsorted path")
        previous = name
        folded.add(name.casefold())
        rel, size, digest, flags = struct.unpack_from("<QQ16sI", data, pos)
        pos += 36
        refuse(flags == 0 and 0 < size <= MAX_MEMBER and rel % ALIGN == 0 and rel <= directory - BASE and size <= directory - BASE - rel, "Unsupported member flags, size or offset")
        start, end = BASE + rel, BASE + rel + size
        payload = data[start:end]
        refuse(hashlib.md5(payload, usedforsecurity=False).digest() == digest, "Payload MD5 mismatch")
        result[name] = payload
        intervals.append((start, end, name))
    refuse(pos == len(data), "Trailing data or embedded pack")
    cursor = BASE
    for start, end, _ in sorted(intervals):
        refuse(start == cursor, "Overlapping members or unexpected gap")
        cursor = align(end, ALIGN)
        refuse(cursor <= directory and not any(data[end:cursor]), "Nonzero member padding")
    refuse(cursor == directory, "Unexpected data before directory")
    return result, {name: start - BASE for start, _, name in intervals}


def parse_pack(data: bytes) -> dict[str, bytes]:
    """Validate the legacy exact 109-member layout; never mount input."""
    return _parse_pack(data, COUNT)[0]


def manifest_of(members: dict[str, bytes]) -> dict:
    return {"source": SOURCE, "members": [{"path": name, "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest()} for name, payload in sorted(members.items())]}


def verify_known(data: bytes) -> dict[str, bytes]:
    """Deny any changed/missing/extra payload even if its MD5 was recomputed."""
    raw = read_regular(Path(__file__).with_name("known_members.json"), 65536)
    refuse(hashlib.sha256(raw).hexdigest() == MANIFEST_SHA256, "Known manifest was changed")
    members = parse_pack(data)
    refuse(manifest_of(members) == json.loads(raw), "Not the known exact reviewed source payload set")
    return members
