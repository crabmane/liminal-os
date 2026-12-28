"""Read-only diagnostics for the reviewed 157-member standalone resource packs.

Not a general verifier, source/authentication proof, native packer or release gate.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import stat
import struct
import sys

import verify_pack as p

COUNT = 157
SHA = re.compile(r"[0-9a-f]{64}", re.ASCII)
SCHEMA = "liminal-pck-member-comparison/1"


def _identity(st: os.stat_result) -> tuple[int, ...]:
    return (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns)


def read_input(path: Path) -> bytes:
    """Walk anchored directories without following symlinks; bounded regular file only.

    Local POSIX diagnostic, not a sandbox against other processes of the same user.
    """
    if not all(hasattr(os, name) for name in ("O_NOFOLLOW", "O_NONBLOCK", "O_DIRECTORY")):
        raise ValueError("Unsupported platform")
    absolute = path.absolute()
    p.refuse(absolute.anchor == "/" and 2 <= len(absolute.parts) <= 64
             and ".." not in absolute.parts and len(os.fsencode(absolute)) <= 4096,
             "Unsupported input path")
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_NONBLOCK
    parent = os.open("/", flags)
    try:
        for component in absolute.parts[1:-1]:
            child = os.open(component, flags, dir_fd=parent)
            os.close(parent)
            parent = child
        name = absolute.name
        initial = os.stat(name, dir_fd=parent, follow_symlinks=False)
        p.refuse(stat.S_ISREG(initial.st_mode) and p.BASE + 4 <= initial.st_size <= p.MAX_PACK,
                 "Expected bounded regular file")
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
        try:
            before = os.fstat(fd)
            p.refuse(stat.S_ISREG(before.st_mode) and p.BASE + 4 <= before.st_size <= p.MAX_PACK
                     and _identity(initial) == _identity(before),
                     "Expected bounded regular file")
            data = bytearray()
            while len(data) <= p.MAX_PACK:
                chunk = os.read(fd, min(65536, p.MAX_PACK + 1 - len(data)))
                if not chunk:
                    break
                data.extend(chunk)
            after = os.fstat(fd)
            named = os.stat(name, dir_fd=parent, follow_symlinks=False)
            p.refuse(len(data) == before.st_size and _identity(before) == _identity(after) == _identity(named)
                     and stat.S_ISREG(named.st_mode), "Input changed")
            return bytes(data)
        finally:
            os.close(fd)
    finally:
        os.close(parent)


def _digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _member_set_digest(members: dict[str, bytes]) -> str:
    # Length-delimited names and lengths; no payload/name is emitted.
    h = hashlib.sha256(b"liminal-pck-member-set/1\0")
    for name, payload in sorted(members.items()):
        raw_name = name.encode("ascii")
        h.update(struct.pack("<IQ", len(raw_name), len(payload)))
        h.update(raw_name)
        h.update(hashlib.sha256(payload).digest())
    return h.hexdigest()


def compare(first: bytes, first_sha: str, second: bytes, second_sha: str) -> tuple[int, dict]:
    p.refuse(type(first_sha) is str and SHA.fullmatch(first_sha) is not None
             and type(second_sha) is str and SHA.fullmatch(second_sha) is not None,
             "Expected exact lowercase SHA-256")
    p.refuse(type(first) is bytes and type(second) is bytes
             and len(first) <= p.MAX_PACK and len(second) <= p.MAX_PACK, "Unsupported inputs")
    p.refuse(_digest(first) == first_sha and _digest(second) == second_sha, "Whole digest mismatch")
    a, offsets_a = p._parse_pack(first, COUNT)
    b, offsets_b = p._parse_pack(second, COUNT)
    shared = a.keys() & b.keys()
    changed = sum(a[name] != b[name] for name in shared)
    moved = sum(offsets_a[name] != offsets_b[name] for name in shared)
    if first == second:
        code, outcome = 0, "identical"
    elif a == b:
        p.refuse(moved > 0, "Unexplained pack difference")
        code, outcome = 2, "member-equal-placement-differs"
    else:
        code, outcome = 3, "member-different"
    return code, {
        "schema": SCHEMA, "outcome": outcome,
        "firstBytes": len(first), "secondBytes": len(second),
        "firstSha256": first_sha, "secondSha256": second_sha,
        "firstMembers": len(a), "secondMembers": len(b),
        "firstMemberSetSha256": _member_set_digest(a), "secondMemberSetSha256": _member_set_digest(b),
        "commonMembers": len(shared), "changedCommonMembers": changed,
        "firstOnlyMembers": len(a.keys() - b.keys()), "secondOnlyMembers": len(b.keys() - a.keys()),
        "movedCommonMembers": moved,
    }


def main(argv: list[str]) -> int:
    try:
        p.refuse(len(argv) == 4 and all(SHA.fullmatch(argv[i]) is not None for i in (1, 3)),
                 "Expected FIRST SHA256 SECOND SHA256")
        code, result = compare(read_input(Path(argv[0])), argv[1], read_input(Path(argv[2])), argv[3])
    except (OSError, ValueError, TypeError, OverflowError, UnicodeError):
        # Do not include caller paths, exception text, member names or contents.
        code, result = 1, {"schema": SCHEMA, "outcome": "refused"}
    print(json.dumps(result, sort_keys=True, separators=(",", ":")))
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
