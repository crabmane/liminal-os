"""Validate and start an exact, trusted 3D distribution ZIP on its native host.

The caller supplies a digest obtained independently from the trusted builder.
This is a disposable-profile headless startup test, not a signature check of
the publisher, interactive acceptance test, or installer.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from zipfile import ZipFile

from package_distribution import PLATFORMS, name, notices, verify_preview, version

MAX_ARCHIVE = 512 * 1024 * 1024
MAX_EXTRACTED = 1024 * 1024 * 1024
ENGINE_MARK = "Godot Engine v4.8.stable.official.6b1d9928d"


def native_target(system=None, machine=None):
    system = platform.system() if system is None else system
    machine = platform.machine() if machine is None else machine
    machine = machine.lower()
    if system == "Darwin" and machine in {"arm64", "x86_64"}:
        return "macos-universal"
    if machine not in {"x86_64", "amd64"}:
        raise ValueError("Unsupported native host architecture")
    if system == "Linux":
        return "linux-x64"
    if system == "Windows":
        return "windows-x64"
    raise ValueError("Unsupported native host")


def copy_exact(source, destination, expected):
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise ValueError("Specify the independently obtained SHA-256")
    if not stat.S_ISREG(source.lstat().st_mode) or not 0 < source.stat().st_size <= MAX_ARCHIVE:
        raise ValueError("Expected a bounded regular archive")
    digest = hashlib.sha256()
    count = 0
    # Run only the verified private snapshot, never reopen the original.
    with source.open("rb") as src, destination.open("xb") as dst:
        while chunk := src.read(1024 * 1024):
            count += len(chunk)
            if count > MAX_ARCHIVE:
                raise ValueError("Archive exceeds size limit")
            digest.update(chunk)
            dst.write(chunk)
    if digest.hexdigest() != expected:
        raise ValueError("Archive SHA-256 does not match")
    return count


def bounded_members(archive):
    infos = archive.infolist()
    if not 0 < len(infos) <= 100 or sum(i.file_size for i in infos) > MAX_EXTRACTED:
        raise ValueError("Archive member or expanded-size limit exceeded")
    normalized = {}
    files = set()
    for info in infos:
        parts = info.filename.split("/")
        for part in parts:
            if (not re.fullmatch(r"[A-Za-z0-9_ .-]+", part) or part.endswith((".", " "))
                    or part.split(".")[0].upper() in
                    {"CON", "PRN", "AUX", "NUL", *("COM" + str(n) for n in range(1, 10)),
                     *("LPT" + str(n) for n in range(1, 10))}):
                raise ValueError("Unsafe cross-platform member name")
        if (not stat.S_ISREG(info.external_attr >> 16)
                or stat.S_IMODE(info.external_attr >> 16) not in {0o644, 0o755}):
            raise ValueError("Unsafe member type or mode")
        for depth in range(1, len(parts) + 1):
            original = "/".join(parts[:depth])
            key = original.casefold()
            if key in normalized and normalized[key] != original:
                raise ValueError("Case-insensitive path collision")
            normalized[key] = original
        key = info.filename.casefold()
        if key in files:
            raise ValueError("Duplicate member")
        files.add(key)
    if any(path.startswith(file + "/") for file in files for path in normalized):
        raise ValueError("File-directory path collision")
    return infos


def extract_verified(snapshot, target, root, expected_version):
    # Bound archive metadata before the existing CRC/data verification reads it.
    with ZipFile(snapshot) as archive:
        bounded_members(archive)
    verify_preview(snapshot, target, expected_version)
    root.mkdir()
    with ZipFile(snapshot) as archive:
        for info in bounded_members(archive):
            path = root.joinpath(*info.filename.split("/"))
            path.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(info) as src, path.open("xb") as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)
            if os.name != "nt":
                path.chmod(stat.S_IMODE(info.external_attr >> 16))
        if target == "macos-universal":
            roots = {i.filename.split("/")[0] for i in archive.infolist()
                     if i.filename not in notices()}
            app = root / next(iter(roots))
            facts = plistlib.loads((app / "Contents/Info.plist").read_bytes())
            binary = app / "Contents/MacOS" / facts["CFBundleExecutable"]
            return binary, app
        return root / PLATFORMS[target][1], None


def run_checked(args, env, cwd):
    result = subprocess.run(args, env=env, cwd=cwd, capture_output=True, timeout=70)
    output = (result.stdout + b"\n" + result.stderr).decode("utf-8", errors="replace")
    if result.returncode or "ERROR:" in output:
        raise ValueError("Native command failed: " + output[-3000:])
    return output


def require_native_execution(target):
    if native_target() != target:
        raise ValueError("Not the requested native platform")
    if target != "linux-x64" and os.environ.get("LIMINAL_DISPOSABLE_DESKTOP") != "1":
        raise ValueError("Use a disposable OS account or hosted runner; do not test a regular profile")
    if target == "windows-x64":
        import ctypes
        from ctypes import wintypes
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.GetCurrentProcess.restype = wintypes.HANDLE
        kernel.IsWow64Process2.argtypes = [wintypes.HANDLE,
                                          ctypes.POINTER(wintypes.USHORT),
                                          ctypes.POINTER(wintypes.USHORT)]
        kernel.IsWow64Process2.restype = wintypes.BOOL
        process, host = wintypes.USHORT(), wintypes.USHORT()
        if (not kernel.IsWow64Process2(kernel.GetCurrentProcess(), ctypes.byref(process),
                                      ctypes.byref(host)) or process.value != 0 or host.value != 0x8664):
            raise ValueError("Windows process/host must both be native x64")
    if target == "macos-universal":
        result = subprocess.run(["/usr/sbin/sysctl", "-in", "sysctl.proc_translated"],
                                capture_output=True, timeout=5)
        if result.returncode == 0 and result.stdout.strip() == b"1":
            raise ValueError("Rosetta translation is not native launch evidence")


def validate(source, expected, target):
    require_native_execution(target)
    expected_version = version()
    if source.name != name(target, expected_version):
        raise ValueError("Wrong versioned archive filename")
    with tempfile.TemporaryDirectory(prefix="liminal-3d-native-") as tmp:
        root = Path(tmp)
        snapshot = root / source.name
        size = copy_exact(source, snapshot, expected)
        binary, app = extract_verified(snapshot, target, root / "archive", expected_version)
        # Isolate all relevant user directories rather than existing user data.
        env = dict(os.environ)
        for key in ("HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
                    "XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"):
            path = root / "profile" / key.lower()
            path.mkdir(parents=True)
            env[key] = str(path)
        if app is not None:
            env["CFFIXED_USER_HOME"] = env["HOME"]
            run_checked(["/usr/bin/codesign", "--verify", "--deep", "--strict", str(app)], env, root)
            command = ["/usr/bin/arch", "-" + platform.machine(), str(binary)]
        else:
            command = [str(binary)]
        for attempt in (1, 2):
            log = root / f"startup-{attempt}.log"
            output = run_checked([*command, "--headless", "--quit-after", "12",
                                  "--log-file", str(log)], env, binary.parent)
            if not log.is_file() or log.stat().st_size > 1024 * 1024:
                raise ValueError("Missing or oversized engine startup record")
            logged = log.read_text(encoding="utf-8", errors="replace")
            if ENGINE_MARK not in logged + output or "ERROR:" in logged:
                raise ValueError("Engine startup evidence missing or contains errors")
        if any((root / "profile").rglob("archive-preview-v1.txt")):
            raise ValueError("Startup unexpectedly wrote the notebook")
        return {"archive": source.name, "sha256": expected, "bytes": size,
                "nativeSystem": platform.system(), "nativeMachine": platform.machine(),
                "headlessStarts": 2, "notebookWritten": False,
                "macOSSealVerified": app is not None, "publisherTrustVerified": False,
                "interactiveValidated": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--sha256", required=True)
    parser.add_argument("--platform", required=True, choices=PLATFORMS)
    args = parser.parse_args()
    try:
        print(json.dumps(validate(args.archive.absolute(), args.sha256, args.platform), indent=2))
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        print(f"Native distribution verification failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
