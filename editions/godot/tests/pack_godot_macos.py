"""Write the editor's macOS archive with sorted names and fixed member times.

Members keep their names, permissions, links, compression and bytes. The entries are sorted
by name, timestamps are fixed, and extra data and comments, which can carry times, are left
out. Nothing is signed, notarized or changed inside the app.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import posixpath
import stat
import tempfile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

from pack_godot_preview import STAMP
from verify_godot_release import open_regular


def _kind(info):
    mode = info.external_attr >> 16
    if info.is_dir():
        return "directory"
    return "link" if stat.S_ISLNK(mode) else "file"


def _read(source):
    """Every member of the editor's archive, in its order, after checking where it would land."""
    with open_regular(source) as stream, ZipFile(stream) as archive:
        members = [(info, archive.read(info)) for info in archive.infolist()]
    if not members:
        raise ValueError("The macOS archive is empty.")
    seen = set()
    roots = set()
    for info, data in members:
        name = info.filename
        parts = name.rstrip("/").split("/")
        if (not name.isprintable() or "\\" in name or ":" in name or name.startswith("/") or name in seen
                or any(part in ("", ".", "..") for part in parts)):
            raise ValueError(f"Unexpected member name in the macOS archive: {name!r}")
        seen.add(name)
        roots.add(parts[0])
        if info.compress_type not in (ZIP_STORED, ZIP_DEFLATED):
            raise ValueError(f"Unexpected compression in the macOS archive: {name!r}")
        kind = _kind(info)
        if kind == "directory" and data:
            raise ValueError(f"A directory in the macOS archive has data: {name!r}")
        if kind == "link":
            # A link may only point at a place inside the app it is in.
            target = data.decode("utf-8")
            landed = posixpath.normpath(posixpath.join(posixpath.dirname(name), target))
            if not target or target.startswith("/") or "\\" in target or not landed.startswith(parts[0] + "/"):
                raise ValueError(f"A link in the macOS archive points outside the app: {name!r}")
    if len(roots) != 1 or not next(iter(roots)).endswith(".app"):
        raise ValueError(f"The macOS archive does not hold exactly one app: {sorted(roots)}")
    return members


def _write(members, target):
    with ZipFile(target, "w") as archive:
        for original, data in members:
            info = ZipInfo(original.filename, STAMP)
            info.create_system = original.create_system
            info.external_attr = original.external_attr
            info.compress_type = ZIP_STORED if original.is_dir() else original.compress_type
            archive.writestr(info, data)


def _described(path):
    with open_regular(path) as stream, ZipFile(stream) as archive:
        return archive.comment, [(info.filename, info.create_system, info.external_attr, _kind(info), hashlib.sha256(archive.read(info)).hexdigest(),
                                  info.date_time, info.extra, info.comment) for info in archive.infolist()]


def _digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def package(source, target):
    source, target = Path(source), Path(target)
    if source.resolve() == target.resolve():
        raise ValueError("Write the result to a separate file.")
    members = sorted(_read(source), key=lambda row: row[0].filename)
    with tempfile.TemporaryDirectory(prefix=".godot-macos-zip-", dir=target.parent) as root:
        first, second = Path(root) / "first.zip", Path(root) / "second.zip"
        _write(members, first)
        _write(members, second)
        digest = _digest(first)
        if digest != _digest(second):
            raise ValueError("Repeated writes of the macOS archive differ.")
        # Compare sorted members without changing their content or file type.
        _, before = _described(source)
        comment, after = _described(first)
        if comment or [row[:5] for row in after] != sorted(row[:5] for row in before) or any(row[5:] != (STAMP, b"", b"") for row in after):
            raise ValueError("The rewritten macOS archive does not hold what the editor's archive holds.")
        os.replace(first, target)
    kinds = [_kind(info) for info, _ in members]
    return digest, {"members": len(members), "directories": kinds.count("directory"), "links": kinds.count("link"),
                    "executable files": sum(1 for info, _ in members if _kind(info) == "file" and (info.external_attr >> 16) & 0o111),
                    "members that had extra data": sum(1 for info, _ in members if info.extra)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result, counted = package(args.source, args.output)
    print(f"Sorted members, fixed times and repeated archive digest: {result}  {args.output.name}  {json.dumps(counted, sort_keys=True)}")
