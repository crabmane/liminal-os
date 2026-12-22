"""Export this commit on a second machine and compare its archives with the first machine's.

The arguments are the editor and the folder holding the four archives the export job made,
already checked against its checksum manifest. The committed project files are copied to an
empty place, imported from nothing, exported for every preset and packed with the same
packers. Each archive must then have exactly the checksum the first machine published.

When an archive differs, the two are compared member by member, to say whether the files
inside differ or only the compressed bytes do: the packers compress with this machine's own
compression library, and another version of it may compress the same file differently.

With --pinned and pairs of a download and its SHA-512, the script only checks those downloads,
on systems that have no sha512sum.

FIRST_MACHINE holds what the export job reported about itself with --describe. This machine
must report another system release, or the run shows nothing about a second machine.

For the macOS archive the run also prints, as SECOND_MACHINE_MAC_ORDER, the order in which the
editor here listed the app's files into its own archive, the order of the files in the signed
list (_CodeSignature/CodeResources) as the editor here wrote it, and the order in each
machine's packed archive. SECOND_MACHINE_MAC_PACKED is what the macOS packer said here,
including whether it had to put the signed list in name order. A member that is short text
and differs is printed line by line after SECOND_MACHINE_DIFF. These are for a person reading
a run; the test compares checksums only.

The same script runs on a hosted Mac and a hosted Windows machine, each with the official editor
for that system and the same export templates. There it also prints, as SECOND_MACHINE_CHECKOUT,
how many project files this machine's checkout holds with other line endings than the commit:
a checkout may rewrite line endings, so the export is always made from the committed bytes.

These are hosted machines, on the same day, with the same templates. They say nothing about a
machine outside the hosted runners, signing or notarization.
"""
import difflib
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import plistlib
import subprocess
import sys
import tarfile
import tempfile
import zlib
from zipfile import ZipFile

PROJECT = Path(__file__).resolve().parents[1]
REPO = PROJECT.parents[1]
FLAT = [("Linux x64", "linux", "LiminalOS.x86_64", "LIMINAL-OS-Godot-linux-x64.zip"),
        ("Linux ARM64", "linux-arm64", "LiminalOS.arm64", "LIMINAL-OS-Godot-linux-arm64.zip"),
        ("Windows x64", "windows", "LiminalOS.exe", "LIMINAL-OS-Godot-windows-x64.zip")]
MAC = "LIMINAL-OS-Godot-macos.zip"
ARCHIVES = [row[3] for row in FLAT] + [MAC]


def system_name(release=Path("/etc/os-release")):
    """This system's name and release, as a person would say it."""
    if release.is_file():
        for line in release.read_text(encoding="utf-8").splitlines():
            if line.startswith("PRETTY_NAME="):
                return line.split("=", 1)[1].strip().strip('"')
    if platform.system() == "Darwin" and platform.mac_ver()[0]:
        return "macOS " + platform.mac_ver()[0]
    if platform.system() == "Windows":
        return " ".join(part for part in ("Windows", platform.release(), platform.version()) if part)
    return platform.platform()


def describe():
    system = system_name()
    return {"system": system, "processor": platform.machine(), "python": platform.python_version(), "compression library": zlib.ZLIB_RUNTIME_VERSION,
            "temporary folder": temporary()}


def temporary():
    # Where temporary files go here, and the kind of filesystem that holds them.
    folder = Path(tempfile.gettempdir()).resolve()
    kind, best = "unknown", -1
    mounts = Path("/proc/mounts")
    if mounts.is_file():
        for line in mounts.read_text(encoding="utf-8", errors="replace").splitlines():
            parts = line.split()
            if len(parts) >= 3 and (folder == Path(parts[1]) or Path(parts[1]) in folder.parents) and len(parts[1]) > best:
                kind, best = parts[2], len(parts[1])
    return f"{folder} on {kind}"


def pinned(pairs):
    """Check each download against the SHA-512 it is pinned to, and stop at the first that is something else."""
    for name, expected in pairs:
        with open(name, "rb") as stream:
            found = hashlib.file_digest(stream, "sha512").hexdigest()
        if found != expected:
            raise SystemExit(f"{Path(name).name} is not the pinned download.")
        print(f"{Path(name).name}: the pinned download")


def committed(repo, folder, into):
    """Copy the committed files of one folder into an empty place, byte for byte.

    git archive rewrites line endings the way a checkout would, so the two settings that do it
    are switched off for this one command: the copy must hold what the commit holds.
    """
    env = {name: value for name, value in os.environ.items() if not name.startswith("GIT_")}
    packed = subprocess.run(["git", "-C", str(repo), "-c", "core.autocrlf=false", "-c", "core.eol=lf", "archive", "--format=tar", "HEAD", folder],
                            capture_output=True, timeout=120, check=True, env=env).stdout
    with tarfile.open(fileobj=io.BytesIO(packed)) as archive:
        archive.extractall(into, filter="data")


def other_endings(listing):
    """From `git ls-files --eol`: how many files there are, and how many the checkout holds with other line endings."""
    files = other = 0
    for line in listing.splitlines():
        parts = line.split()
        if len(parts) < 3 or not parts[0].startswith("i/") or not parts[1].startswith("w/"):
            continue
        files += 1
        if parts[0][2:] in ("lf", "crlf", "mixed") and parts[1][2:] in ("lf", "crlf", "mixed") and parts[0][2:] != parts[1][2:]:
            other += 1
    return {"files": files, "with other line endings in this checkout": other}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def table(path):
    # What each member is, apart from its compressed bytes, and how long those bytes are.
    with ZipFile(path) as archive:
        members = archive.infolist()
        inside = [(m.filename, m.date_time, m.external_attr, m.create_system, m.compress_type, m.file_size, m.CRC, m.extra.hex(), m.flag_bits) for m in members]
        packed = [m.compress_size for m in members]
    return inside, packed


def difference(first, here):
    """One sentence on how two archives with different checksums differ."""
    first_inside, first_packed = table(first)
    here_inside, here_packed = table(here)
    if first_inside != here_inside:
        names = sorted({row[0] for row in set(first_inside) ^ set(here_inside)})
        if not names:
            return "the same members in another order"
        return "the files inside differ: " + ", ".join(names[:12]) + (f" and {len(names) - 12} more" if len(names) > 12 else "")
    shorter = sum(1 for one, other in zip(first_packed, here_packed) if one != other)
    if shorter:
        return f"the files inside are the same; {shorter} of {len(first_packed)} members were compressed to another length"
    return "the files inside are the same and compress to the same lengths; the compressed bytes or the archive's own records differ"


def signed_list(path):
    """The files of the macOS app in the order its signed list names them."""
    with ZipFile(path) as archive:
        names = [name for name in archive.namelist() if name.endswith(".app/Contents/_CodeSignature/CodeResources")]
        if len(names) != 1:
            return [f"{len(names)} signed lists"]
        return list(plistlib.loads(archive.read(names[0])).get("files2", {}))


def text_differences(first, here, limit=80):
    """Lines that differ in members that are short text in both archives."""
    lines = []
    with ZipFile(first) as one, ZipFile(here) as other:
        for name in sorted(set(one.namelist()) & set(other.namelist())):
            if one.getinfo(name).file_size > 65536 or other.getinfo(name).file_size > 65536:
                continue
            before, after = one.read(name), other.read(name)
            if before == after:
                continue
            try:
                before, after = before.decode("utf-8").splitlines(), after.decode("utf-8").splitlines()
            except UnicodeDecodeError:
                continue
            lines += [f"SECOND_MACHINE_DIFF {name}: {line}" for line in difflib.unified_diff(before, after, "first", "second", lineterm="", n=1)]
    return lines[:limit]


def main():
    if sys.argv[1:] == ["--describe"]:
        print(json.dumps(describe(), sort_keys=True))
        return
    if len(sys.argv) >= 4 and sys.argv[1] == "--pinned" and len(sys.argv) % 2 == 0:
        pinned(zip(sys.argv[2::2], sys.argv[3::2]))
        return
    if len(sys.argv) != 3 or not Path(sys.argv[1]).is_file() or not Path(sys.argv[2]).is_dir():
        raise SystemExit("Give the editor and the folder of the first machine's archives, --describe, or --pinned with each download and its SHA-512.")
    editor = [str(Path(sys.argv[1]).resolve()), "--headless", "--path"]
    published = Path(sys.argv[2])
    here = describe()
    first = json.loads(os.environ.get("FIRST_MACHINE", "") or "null")
    assert isinstance(first, dict) and first.get("system"), "FIRST_MACHINE does not hold the export job's description of itself."
    print("SECOND_MACHINE_MACHINES:" + json.dumps({"first": first, "second": here}, sort_keys=True))
    assert first["system"] != here["system"], f"Both runs were on {here['system']}; this shows nothing about a second machine."

    def run(args):
        result = subprocess.run(args, capture_output=True, encoding="utf-8", errors="replace", timeout=600)
        assert result.returncode == 0, f"{args} exited with {result.returncode}\n{result.stdout[-4000:]}{result.stderr[-4000:]}"
        return result.stdout

    print("SECOND_MACHINE_CHECKOUT:" + json.dumps(other_endings(run(["git", "-C", str(REPO), "ls-files", "--eol", "editions/godot"])), sort_keys=True))
    # Windows can refuse to remove a folder a moment after a program in it has ended; that must not hide the result.
    with tempfile.TemporaryDirectory(prefix="liminal-second-machine-", ignore_cleanup_errors=True) as tmp:
        tmp = Path(tmp)
        # Only the committed files: no import cache and nothing an earlier step left.
        committed(REPO, "editions/godot", tmp / "copy")
        project = tmp / "copy" / "editions" / "godot"
        out = tmp / "out"
        run(editor + [str(project), "--editor", "--import"])
        for preset, folder, launcher, name in FLAT:
            (out / folder).mkdir(parents=True)
            run(editor + [str(project), "--export-release", preset, str(out / folder / launcher)])
            run([sys.executable, str(PROJECT / "tests" / "pack_godot_preview.py"), str(out / folder), launcher, str(out / name)])
        (out / "macos").mkdir()
        run(editor + [str(project), "--export-release", "macOS", str(out / "macos" / MAC)])
        with ZipFile(out / "macos" / MAC) as exported:
            listed = exported.namelist()
        as_exported = signed_list(out / "macos" / MAC)
        said = run([sys.executable, str(PROJECT / "tests" / "pack_godot_macos.py"), str(out / "macos" / MAC), str(out / MAC)])
        print("SECOND_MACHINE_MAC_ORDER:" + json.dumps({"exported here": listed, "signed list, as exported here": as_exported,
                                                       "signed list, first": signed_list(published / MAC),
                                                       "signed list, second": signed_list(out / MAC)}, sort_keys=True))
        print("SECOND_MACHINE_MAC_PACKED:" + said.strip())

        seen = {}
        for name in ARCHIVES:
            same = digest((published / name).read_bytes()) == digest((out / name).read_bytes())
            seen[name] = "the same checksum" if same else difference(published / name, out / name)
        print("SECOND_MACHINE_SEEN:" + json.dumps(seen, sort_keys=True))
        for name in ARCHIVES:
            if seen[name] != "the same checksum":
                print("\n".join(text_differences(published / name, out / name)))
        differing = [name for name in ARCHIVES if seen[name] != "the same checksum"]
        assert not differing, f"Exported on {here['system']}, these archives do not have the checksums published from {first['system']}: {differing}"
    print("GODOT_SECOND_MACHINE_OK")


if __name__ == "__main__":
    main()
