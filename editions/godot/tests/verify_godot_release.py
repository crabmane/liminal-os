"""Verify the exact LIMINAL OS Godot preview archive set against SHA256SUMS.

Checks archive bytes and required license notices, not authenticity, extraction safety, or reproducibility.
A trusted checksum source is needed to authenticate downloads.
"""
import argparse
import hashlib
import os
from pathlib import Path
import re
import stat
import sys
from zipfile import BadZipFile, ZipFile

from distribution_notices import verify_notices

EXPECTED = frozenset(
    f"LIMINAL-OS-Godot-{platform}.zip"
    for platform in ("linux-arm64", "linux-x64", "macos", "windows-x64")
)
MANIFEST = "SHA256SUMS.txt"
TEXT_LIMIT = 4096
LINE = re.compile(rb"([0-9a-f]{64})  ([A-Za-z0-9.-]+)")


def open_regular(path):
    expected = path.lstat()
    if not stat.S_ISREG(expected.st_mode):
        raise ValueError(f"Not a regular file: {path.name}")
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0)
    flags |= getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    fd = os.open(path, flags)
    try:
        actual = os.fstat(fd)
        if not stat.S_ISREG(actual.st_mode) or not os.path.samestat(expected, actual):
            raise ValueError(f"File changed before verification: {path.name}")
        return os.fdopen(fd, "rb")
    except BaseException:
        os.close(fd)
        raise


def verify(directory, manifest_sha256=None):
    directory = Path(directory)
    if not stat.S_ISDIR(directory.lstat().st_mode):
        raise ValueError("Expected a real directory, not a symlink")
    archives = set()
    for item in directory.iterdir():
        if item.is_symlink():
            raise ValueError(f"Symlink is not allowed: {item.name}")
        if item.suffix.lower() == ".zip":
            archives.add(item.name)
    if archives != EXPECTED:
        raise ValueError("Export set differs: missing [%s]; extra [%s]" %
                         (", ".join(sorted(EXPECTED - archives)),
                          ", ".join(sorted(archives - EXPECTED))))
    with open_regular(directory / MANIFEST) as stream:
        raw = stream.read(TEXT_LIMIT + 1)
    if len(raw) > TEXT_LIMIT:
        raise ValueError("Checksum file exceeds 4 KiB")
    if manifest_sha256 is not None:
        if re.fullmatch(r"[0-9a-f]{64}", manifest_sha256) is None:
            raise ValueError("Expected manifest SHA-256 is missing or malformed")
        if hashlib.sha256(raw).hexdigest() != manifest_sha256:
            raise ValueError("Checksum manifest SHA-256 mismatch")
    entries = {}
    for line in raw.splitlines():
        match = LINE.fullmatch(line)
        if match is None:
            raise ValueError("Malformed checksum line")
        digest, name = (field.decode("ascii") for field in match.groups())
        if name not in EXPECTED or name in entries:
            raise ValueError("Unexpected or duplicate checksum entry")
        entries[name] = digest
    if entries.keys() != EXPECTED:
        raise ValueError("Checksum file is missing required archive entries")
    for name in sorted(EXPECTED):
        digest = hashlib.sha256()
        with open_regular(directory / name) as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(block)
            if digest.hexdigest() != entries[name]:
                raise ValueError(f"SHA-256 mismatch: {name}")
            stream.seek(0)
            with ZipFile(stream) as archive:
                verify_notices(archive)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("directory", type=Path)
    parser.add_argument("--manifest-sha256", help="Expected manifest digest from a separate trusted source")
    args = parser.parse_args(argv)
    try:
        verify(args.directory, args.manifest_sha256)
    except (ValueError, OSError, BadZipFile) as exc:
        print(f"Godot archive verification failed: {exc}", file=sys.stderr)
        return 1
    print("Verified SHA-256 and license notices for all four Godot preview archives")
    if args.manifest_sha256 is None:
        # The list came with the archives, so whoever replaced them could have replaced it as well.
        print("The checksum list itself was not checked. Pass its digest from the run's summary page with --manifest-sha256.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
