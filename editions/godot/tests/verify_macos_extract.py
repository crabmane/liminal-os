"""On a Mac, compare an extracted app with the members of the archive it came from.

Every member has to be there as what it is in the archive: a directory, a link with the same
target, or a file with the same bytes that can be run exactly when the archive says so.
Nothing may be there that the archive does not hold. This checks what an extraction kept,
not who made the app: no signature or notarization is checked.
"""
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
from zipfile import ZipFile


def compare(archive_path, extracted):
    extracted = Path(extracted)
    expected = set()
    counted = {"directories": 0, "links": 0, "files": 0, "files that can be run": 0}
    with ZipFile(archive_path) as archive:
        for info in archive.infolist():
            name = info.filename.rstrip("/")
            expected.add(name)
            for depth in range(1, name.count("/") + 1):
                expected.add("/".join(name.split("/")[:depth]))
            path = extracted / name
            mode = info.external_attr >> 16
            found = path.lstat()
            if info.is_dir():
                assert stat.S_ISDIR(found.st_mode), f"{name} is not a directory after extraction"
                counted["directories"] += 1
            elif stat.S_ISLNK(mode):
                assert stat.S_ISLNK(found.st_mode) and os.readlink(path) == archive.read(info).decode("utf-8"), f"{name} is not the same link after extraction"
                counted["links"] += 1
            else:
                assert stat.S_ISREG(found.st_mode), f"{name} is not a file after extraction"
                assert hashlib.sha256(path.read_bytes()).digest() == hashlib.sha256(archive.read(info)).digest(), f"{name} has other bytes after extraction"
                assert bool(found.st_mode & 0o100) == bool(mode & 0o100), f"{name} is {found.st_mode & 0o777:o} after extraction, {mode & 0o777:o} in the archive"
                counted["files"] += 1
                counted["files that can be run"] += bool(mode & 0o100)
    present = {str(path.relative_to(extracted).as_posix()) for path in extracted.rglob("*")}
    assert present == expected, f"Extraction left other entries: {sorted(present ^ expected)}"
    return counted


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Give the archive and the folder it was extracted into.")
    print("MACOS_EXTRACT_OK " + json.dumps(compare(sys.argv[1], sys.argv[2]), sort_keys=True))
