"""Export two fresh copies of the committed project and compare them with what this job built.

The arguments are the editor and the folder this job exported and packed into. Twice, the
committed project files are copied to an empty place, imported from nothing as a second
checkout would be, and exported for every preset. Every exported file is compared byte for
byte, between the two copies and with the job's own export. The Linux and Windows exports
of one copy are then packed, and the archives must have the checksums this job publishes.

The macOS archive is compared the same way. Each copy's archive from the editor is written
again with sorted names and fixed times, as this job's was, and then every file inside it, the order, names,
times and permissions of its members, and the archive itself have to match.

This runs in one job on one runner with one editor and one set of templates. It says nothing
about another machine, another day, signing or notarization.
"""
import hashlib
import io
import json
from pathlib import Path
import stat
import subprocess
import sys
import tarfile
import tempfile
from zipfile import ZipFile

PROJECT = Path(__file__).resolve().parents[1]
REPO = PROJECT.parents[1]
FLAT = [("Linux x64", "linux", "LiminalOS.x86_64", "LIMINAL-OS-Godot-linux-x64.zip"),
        ("Linux ARM64", "linux-arm64", "LiminalOS.arm64", "LIMINAL-OS-Godot-linux-arm64.zip"),
        ("Windows x64", "windows", "LiminalOS.exe", "LIMINAL-OS-Godot-windows-x64.zip")]
MAC = "LIMINAL-OS-Godot-macos.zip"


def verify_editor_only_boundary(path):
    """The editor hook contributes the empty extension list, not its own code."""
    with ZipFile(path) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise ValueError("Duplicate exported resource names")
        if any(n.casefold() == "addons/sealed_export" or
               n.casefold().startswith("addons/sealed_export/") for n in names):
            raise ValueError("Editor-only sealed_export addon was packaged")
        if ".godot/extension_list.cfg" not in names or archive.read(".godot/extension_list.cfg") != b"\n":
            raise ValueError("Exported empty native extension list is missing or changed")


def main():
    if len(sys.argv) != 3 or not Path(sys.argv[1]).is_file() or not Path(sys.argv[2]).is_dir():
        raise SystemExit("Give the editor and the folder of this job's export.")
    editor = [str(Path(sys.argv[1]).resolve()), "--headless", "--path"]
    built = Path(sys.argv[2])

    def run(args):
        result = subprocess.run(args, capture_output=True, encoding="utf-8", errors="replace", timeout=600)
        assert result.returncode == 0, f"{args} exited with {result.returncode}\n{result.stdout[-4000:]}{result.stderr[-4000:]}"

    def digest(data):
        return hashlib.sha256(data).hexdigest()

    def contents(out):
        found = {}
        for _, folder, _, _ in FLAT:
            for item in sorted((out / folder).iterdir()):
                found[f"{folder}/{item.name}"] = digest(item.read_bytes())
        found[MAC] = digest((out / MAC).read_bytes())
        with ZipFile(out / MAC) as archive:
            members = archive.infolist()
            found[MAC + " member details"] = digest(repr([(m.filename, m.date_time, m.external_attr, m.compress_type) for m in members]).encode())
            for member in members:
                if not member.is_dir():
                    found[MAC + ":" + member.filename] = digest(archive.read(member))
        return found

    def listing(out):
        # Name, time, system, permissions, link or not, compression and extra data of each member.
        with ZipFile(out / MAC) as archive:
            return "\n".join(f"  {m.filename!r} {m.date_time} system {m.create_system} mode {m.external_attr >> 16:o} low {m.external_attr & 0xffff:x} "
                             f"{'link ' if stat.S_ISLNK(m.external_attr >> 16) else ''}compression {m.compress_type} size {m.file_size} "
                             f"extra {m.extra.hex()} flags {m.flag_bits:x} comment {len(m.comment)}" for m in archive.infolist()) + f"\n  archive comment {len(archive.comment)}"

    def differing(first, other):
        return sorted(name for name in first.keys() | other.keys() if first.get(name) != other.get(name))

    with tempfile.TemporaryDirectory(prefix="liminal-export-twice-") as tmp:
        tmp = Path(tmp)

        def fresh(name):
            # Only the committed files: no import cache and nothing an earlier step left.
            packed = subprocess.run(["git", "-C", str(REPO), "archive", "--format=tar", "HEAD", "editions/godot"],
                                    capture_output=True, timeout=120, check=True).stdout
            with tarfile.open(fileobj=io.BytesIO(packed)) as archive:
                archive.extractall(tmp / name, filter="data")
            project = tmp / name / "editions" / "godot"
            run(editor + [str(project), "--editor", "--import"])
            out = tmp / (name + "-out")
            for preset, folder, launcher, _ in FLAT:
                (out / folder).mkdir(parents=True)
                run(editor + [str(project), "--export-release", preset, str(out / folder / launcher)])
            (out / "macos").mkdir()
            run(editor + [str(project), "--export-release", "macOS", str(out / "macos" / MAC)])
            run([sys.executable, str(PROJECT / "tests" / "pack_godot_macos.py"), str(out / "macos" / MAC), str(out / MAC)])
            return project, out

        def members(project, target):
            # The project's files alone, as an archive that can be read member by member.
            run(editor + [str(project), "--export-pack", "Linux x64", str(target)])
            with ZipFile(target) as archive:
                return {member.filename: digest(archive.read(member)) for member in archive.infolist() if not member.is_dir()}

        first = contents(built)
        assert len(first) > 8, sorted(first)
        one_project, one_out = fresh("one")
        two_project, two_out = fresh("two")
        # Actual resource archives from the same clean editor project. Keep
        # the native anti-override fixture and all old packaged journeys;
        # this extra gate specifically proves the editor hook's code is not
        # packaged while its empty extension list remains present.
        for index, preset in enumerate([row[0] for row in FLAT] + ["macOS"]):
            resource = tmp / f"sealed-resource-{index}.zip"
            run(editor + [str(one_project), "--export-pack", preset, str(resource)])
            verify_editor_only_boundary(resource)
        print("GODOT_EDITOR_ONLY_EXPORT_BOUNDARY_OK")
        one, two = contents(one_out), contents(two_out)
        between = differing(one, two)
        with_built = differing(first, one)
        if between or with_built:
            # Name the project files behind it. A scene saved without ids of its own is given new ones on every import.
            named = differing(members(one_project, tmp / "one.zip"), members(two_project, tmp / "two.zip"))
            raise AssertionError(f"Two fresh copies of this commit do not export the same files.\nBetween the copies: {between}\n"
                                 f"With this job's export: {with_built}\nProject files that differ between the copies: {named}\n"
                                 f"The macOS archive of this job and of the first copy, member by member:\n{listing(built)}\n{listing(one_out)}")

        # The Linux and Windows archives packed from a fresh copy have the checksums this job publishes.
        for _, folder, launcher, archive in FLAT:
            run([sys.executable, str(PROJECT / "tests" / "pack_godot_preview.py"), str(one_out / folder), launcher, str(tmp / archive)])
            assert digest((tmp / archive).read_bytes()) == digest((built / archive).read_bytes()), f"{archive} packed from a fresh copy has another checksum."

    print("EXPORT_TWICE_SEEN:" + json.dumps({"files compared": len(first), "archives repacked to the published checksum": [row[3] for row in FLAT] + [MAC],
                                             "the macOS archive itself repeated": True}, sort_keys=True))
    print("GODOT_EXPORT_TWICE_OK")


if __name__ == "__main__":
    main()
