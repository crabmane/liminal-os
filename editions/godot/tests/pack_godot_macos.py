"""Write the editor's macOS archive with sorted names, fixed member times and a sorted signed list.

Members keep their names, permissions, links and compression. The entries are sorted by name,
timestamps are fixed, and extra data and comments, which can carry times, are left out.

Members keep their bytes too, with one exception. The editor writes the app's signed list of
files in the order the machine lists a folder, which differs between machines. When the app
is sealed ad hoc and that list is not in name order, the list is put in name order and the
executable's record of the list is updated to match (macos_signed_list.py). No other member
changes, nothing is signed with an identity, and nothing is notarized. Signed lists of code
nested inside the app are left as they came.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import posixpath
import stat
import tempfile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

from macos_signed_list import in_name_order
from pack_godot_preview import STAMP
from verify_godot_release import open_regular
from distribution_notices import attach_notices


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


def _signed_list(members):
    """The members with the app's signed list in name order, what was done, and the names that changed."""
    app = members[0][0].filename.split("/")[0]
    where = {info.filename: index for index, (info, _) in enumerate(members)}
    listing = f"{app}/Contents/_CodeSignature/CodeResources"
    if listing not in where:
        return members, "none", set()
    facts = f"{app}/Contents/Info.plist"
    try:
        name = plistlib.loads(members[where[facts]][1])["CFBundleExecutable"]
    except Exception as error:
        raise ValueError("The macOS app has a signed list but its Info.plist does not name the executable.") from error
    executable = f"{app}/Contents/MacOS/{name}"
    if not isinstance(name, str) or "/" in name or executable not in where or any(_kind(members[where[each]][0]) != "file" for each in (listing, executable)):
        raise ValueError("The macOS app has a signed list but no plain executable to match it.")
    new_listing, new_executable, done = in_name_order(members[where[listing]][1], members[where[executable]][1])
    if done != "put in name order":
        return members, done, set()
    members = list(members)
    members[where[listing]] = (members[where[listing]][0], new_listing)
    members[where[executable]] = (members[where[executable]][0], new_executable)
    return members, done, {listing, executable}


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
    members, done, changed = _signed_list(_read(source))
    members = sorted(members, key=lambda row: row[0].filename)
    holds = {info.filename: hashlib.sha256(data).hexdigest() for info, data in members}
    with tempfile.TemporaryDirectory(prefix=".godot-macos-zip-", dir=target.parent) as root:
        first, second = Path(root) / "first.zip", Path(root) / "second.zip"
        _write(members, first)
        _write(members, second)
        digest = _digest(first)
        if digest != _digest(second):
            raise ValueError("Repeated writes of the macOS archive differ.")
        # Every member must hold what the editor's archive holds, with its name, permissions and
        # file type. The signed list and the executable, when the list was put in name order,
        # must hold exactly what that step returned.
        _, before = _described(source)
        comment, after = _described(first)
        expected = sorted(row[:4] + (holds[row[0]] if row[0] in changed else row[4],) for row in before)
        if comment or [row[:5] for row in after] != expected or any(row[5:] != (STAMP, b"", b"") for row in after):
            raise ValueError("The rewritten macOS archive does not hold what the editor's archive holds.")
        os.replace(first, target)
    kinds = [_kind(info) for info, _ in members]
    return digest, {"members": len(members), "directories": kinds.count("directory"), "links": kinds.count("link"),
                    "executable files": sum(1 for info, _ in members if _kind(info) == "file" and (info.external_attr >> 16) & 0o111),
                    "members that had extra data": sum(1 for info, _ in members if info.extra), "signed list": done}


def release_package(source, target):
    source, target = Path(source), Path(target)
    if source.resolve() == target.resolve():
        raise ValueError("Write the result to a separate file.")
    with tempfile.TemporaryDirectory(prefix=".godot-macos-release-", dir=target.parent) as folder:
        base = Path(folder) / "base.zip"
        _, counted = package(source, base)
        digest = attach_notices(base, target)
        return digest, counted


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result, counted = release_package(args.source, args.output)
    print(f"Sorted members, fixed times and repeated archive digest: {result}  {args.output.name}  {json.dumps(counted, sort_keys=True)}")
