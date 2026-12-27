"""Normalize ZIP metadata for trusted Linux/Windows Godot export directories.

This does not normalize the exported binaries. The macOS archive, which the editor writes
itself, is written again with fixed times by pack_godot_macos.py.
"""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import stat
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from verify_godot_release import open_regular
from distribution_notices import attach_notices

STAMP = (1980, 1, 1, 0, 0, 0)


def _write(source, executable, target):
    with ZipFile(target, "w", compression=ZIP_DEFLATED) as archive:
        paths = sorted(source.iterdir(), key=lambda path: path.name)
        if not paths or executable not in {path.name for path in paths}:
            raise ValueError("Export does not contain its expected launcher.")
        for item in paths:
            # Exports in these three presets are flat; don't traverse or resolve links.
            if not item.name.isascii() or not all(c.isalnum() or c in "._-" for c in item.name):
                raise ValueError("Unexpected export filename.")
            info = ZipInfo(item.name, STAMP)
            info.create_system = 3  # Unix permission metadata for extraction
            mode = 0o755 if item.name == executable else 0o644
            info.external_attr = (stat.S_IFREG | mode) << 16
            info.compress_type = ZIP_DEFLATED
            with open_regular(item) as inp, archive.open(info, "w", force_zip64=True) as out:
                shutil.copyfileobj(inp, out, 1024 * 1024)


def _digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def package(source, executable, target):
    source, target = Path(source), Path(target)
    if not stat.S_ISDIR(source.lstat().st_mode) or target.resolve().is_relative_to(source.resolve()):
        raise ValueError("Use a real input directory and a separate output location.")
    with tempfile.TemporaryDirectory(prefix=".godot-zip-", dir=target.parent) as root:
        first, second = Path(root) / "first.zip", Path(root) / "second.zip"
        _write(source, executable, first)
        _write(source, executable, second)
        digest = _digest(first)
        if digest != _digest(second):
            raise ValueError("Repeated ZIP writes differ for the same exports.")
        os.replace(first, target)
    return digest


def release_package(source, executable, target):
    target = Path(target)
    if target.resolve().is_relative_to(Path(source).resolve()):
        raise ValueError("Use a separate output location.")
    with tempfile.TemporaryDirectory(prefix=".godot-release-", dir=target.parent) as folder:
        base = Path(folder) / "base.zip"
        package(source, executable, base)
        return attach_notices(base, target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source", type=Path)
    parser.add_argument("launcher")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(f"Stable ZIP metadata and repeated archive digest: {release_package(args.source, args.launcher, args.output)}  {args.output.name}")
