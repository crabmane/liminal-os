"""Check staged Electron + Godot 2D and 3D archives against independent SHA-256 records.

Never extracts, executes, publishes or tags. This is one gate, not a stable-release
decision. The separate 3D preview contract still requires native validation.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys

HEX = re.compile(r"[a-f0-9]{64}")
VERSION = re.compile(r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)")
COMMIT = re.compile(r"[a-f0-9]{40}")
ROOT = Path(__file__).resolve().parents[1]
MAX_ARCHIVE_BYTES = 4 * 1024 * 1024 * 1024


def expected(version):
    return {
        *(f"LIMINAL-OS-Closing-Shift-{version}-linux-{a}.tar.gz" for a in ("x64", "arm64")),
        f"LIMINAL-OS-Closing-Shift-{version}-win-x64.zip",
        *(f"LIMINAL-OS-{version}-macos-{a}.zip" for a in ("x64", "arm64")),
        *(f"LIMINAL-OS-Godot-{a}.zip" for a in ("linux-x64", "linux-arm64", "windows-x64", "macos")),
        *(f"LIMINAL-OS-Godot-3D-{version}-{a}.zip" for a in ("linux-x64", "windows-x64", "macos-universal")),
    }


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON key")
        result[key] = value
    return result


def regular(path, consumer):
    before = path.lstat()
    if not stat.S_ISREG(before.st_mode):
        raise ValueError(f"Not a regular file: {path.name}")
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    fd = os.open(path, flags)
    with os.fdopen(fd, "rb") as stream:
        initial = os.fstat(stream.fileno())
        def signature(info):
            return (info.st_dev, info.st_ino, info.st_mode, info.st_size, info.st_mtime_ns, info.st_ctime_ns)
        if signature(before) != signature(initial):
            raise ValueError("File changed before read")
        result = consumer(stream)
        if signature(initial) != signature(os.fstat(stream.fileno())) or signature(initial) != signature(path.lstat()):
            raise ValueError("File changed during read")
        return result


def digest(path, expected_bytes):
    def consume(stream):
        if os.fstat(stream.fileno()).st_size != expected_bytes:
            raise ValueError("Staged archive size mismatch")
        h = hashlib.sha256()
        count = 0
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
            count += len(block)
            if count > expected_bytes:
                raise ValueError("Archive exceeded expected size during read")
        if not count:
            raise ValueError("Empty archive")
        return {"sha256": h.hexdigest(), "bytes": count}
    return regular(path, consume)


def verify(directory, manifest, pin, commit, version):
    if not COMMIT.fullmatch(commit) or not VERSION.fullmatch(version) or not HEX.fullmatch(pin):
        raise ValueError("Supply exact commit, stable numeric version and independently obtained manifest digest")
    raw = regular(manifest, lambda stream: stream.read(16385))
    if len(raw) > 16384 or hashlib.sha256(raw).hexdigest() != pin:
        raise ValueError("Manifest too large or independent digest mismatch")
    data = json.loads(raw.decode("utf-8"), object_pairs_hook=unique)
    if not isinstance(data, dict) or set(data) != {"format", "commit", "version", "archives"} or data["format"] != "liminal-staged-release/1" or data["commit"] != commit or data["version"] != version:
        raise ValueError("Manifest format, version or commit mismatch")
    names = expected(version)
    records = data["archives"]
    if not isinstance(records, dict) or set(records) != names:
        raise ValueError("Manifest must name exactly all twelve expected Electron and Godot 2D/3D archives")
    if not stat.S_ISDIR(directory.lstat().st_mode):
        raise ValueError("Stage must be a real directory")
    if set(p.name for p in directory.iterdir()) != names:
        raise ValueError("Stage must contain exactly twelve archive files, no extras")
    for name in sorted(names):
        entry = records[name]
        if not isinstance(entry, dict) or set(entry) != {"sha256", "bytes", "repeatSha256"} or not isinstance(entry["sha256"], str) or not HEX.fullmatch(entry["sha256"]) or type(entry["bytes"]) is not int or not 0 < entry["bytes"] <= MAX_ARCHIVE_BYTES:
            raise ValueError(f"Invalid digest record: {name}")
        if entry["repeatSha256"] != entry["sha256"]:
            raise ValueError(f"Independent rebuilt digest differs or is missing: {name}")
        if digest(directory / name, entry["bytes"]) != {"sha256": entry["sha256"], "bytes": entry["bytes"]}:
            raise ValueError(f"Staged archive mismatch: {name}")
    return {"format": "liminal-staged-release/1", "commit": commit, "version": version,
            "archives": records, "status": "archive-bytes-match-pinned-records",
            "stableReleaseReady": False}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--manifest", required=True, type=Path)
    p.add_argument("--manifest-sha256", required=True)
    p.add_argument("--commit", required=True)
    p.add_argument("--version", required=True)
    args = p.parse_args()
    try:
        actual = json.loads((ROOT / "package.json").read_text())["version"]
        observed = subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "HEAD"], text=True).strip()
        if args.commit != observed:
            raise ValueError("Commit differs from current checkout")
        if subprocess.run(["git", "-C", str(ROOT), "diff", "--quiet", "HEAD", "--"], check=False).returncode != 0:
            raise ValueError("Tracked checkout changes are not allowed for release verification")
        if args.version != actual:
            raise ValueError("Version differs from current checkout")
        result = verify(args.directory, args.manifest, args.manifest_sha256, args.commit, args.version)
        print(json.dumps(result, indent=2, sort_keys=True))
    except (ValueError, OSError, UnicodeError, subprocess.CalledProcessError) as exc:
        print(f"Stage verification failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
