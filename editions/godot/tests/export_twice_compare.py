"""Export every preset again, twice, and compare each result with the first export.

The arguments are the editor and the folder the first export was written to. One more export
is made from the same project folder. Another is made from a fresh copy of the committed
project files, imported from nothing, as a second checkout would be. Every exported file is
compared byte for byte with the first export; the macOS archive is also compared member by
member, so a difference in the archive alone can be told from a difference in the app.

This runs in one job on one runner with one editor and one set of templates. It says nothing
about another machine, another day, signing or notarization.
"""
import hashlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
from zipfile import ZipFile

PROJECT = Path(__file__).resolve().parents[1]
REPO = PROJECT.parents[1]
FLAT = [("Linux x64", "linux", "LiminalOS.x86_64"), ("Linux ARM64", "linux-arm64", "LiminalOS.arm64"),
        ("Windows x64", "windows", "LiminalOS.exe")]
MAC = "LIMINAL-OS-Godot-macos.zip"


def main():
    if len(sys.argv) != 3 or not Path(sys.argv[1]).is_file() or not Path(sys.argv[2]).is_dir():
        raise SystemExit("Give the editor and the folder of the first export.")
    editor = [str(Path(sys.argv[1]).resolve()), "--headless", "--path"]

    def run(args):
        result = subprocess.run(args, capture_output=True, encoding="utf-8", errors="replace", timeout=600)
        assert result.returncode == 0, f"{args} exited with {result.returncode}\n{result.stdout[-4000:]}{result.stderr[-4000:]}"

    def export(project, out):
        for preset, folder, launcher in FLAT:
            (out / folder).mkdir(parents=True)
            run(editor + [str(project), "--export-release", preset, str(out / folder / launcher)])
        run(editor + [str(project), "--export-release", "macOS", str(out / MAC)])

    def digest(data):
        return hashlib.sha256(data).hexdigest()

    def contents(out):
        found = {}
        for _, folder, _ in FLAT:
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

    def differing(first, other):
        return sorted(name for name in first.keys() | other.keys() if first.get(name) != other.get(name))

    def copied(target):
        packed = subprocess.run(["git", "-C", str(REPO), "archive", "--format=tar", "HEAD", "editions/godot"],
                                capture_output=True, timeout=120, check=True).stdout
        with tarfile.open(fileobj=io.BytesIO(packed)) as archive:
            archive.extractall(target, filter="data")
        return target / "editions" / "godot"

    # What the editor wrote beside the committed files when it imported this folder.
    listed = subprocess.run(["git", "-C", str(REPO), "status", "--porcelain", "--untracked-files=all", "--", "editions/godot"],
                            capture_output=True, encoding="utf-8", timeout=120, check=True).stdout.splitlines()
    written = sorted(line[3:] for line in listed if line.startswith("?? "))
    ids = {name: (REPO / name).read_text(encoding="utf-8").strip() for name in written if name.endswith(".uid")}

    first = contents(Path(sys.argv[2]))
    assert len(first) > 8, sorted(first)
    with tempfile.TemporaryDirectory(prefix="liminal-export-twice-") as tmp:
        tmp = Path(tmp)
        export(PROJECT, tmp / "again")
        same_folder = differing(first, contents(tmp / "again"))

        # The same folder as it stands, at another place.
        shutil.copytree(PROJECT, tmp / "moved" / "godot")
        export(tmp / "moved" / "godot", tmp / "moved-out")
        moved = differing(first, contents(tmp / "moved-out"))

        # A fresh copy holds only the committed files: no import cache and nothing an earlier run left.
        copy = copied(tmp / "copy")
        run(editor + [str(copy), "--editor", "--import"])
        export(copy, tmp / "fresh")
        fresh_copy = differing(first, contents(tmp / "fresh"))

        def pack(project, target):
            # The project's files alone, as an archive that can be read member by member.
            run(editor + [str(project), "--export-pack", "Linux x64", str(target)])
            with ZipFile(target) as archive:
                return {member.filename: digest(archive.read(member)) for member in archive.infolist() if not member.is_dir()}

        # The one project file that differed is the main scene as the export rewrites it. Try the
        # scene as committed, with an id of its own, and with an id for its node as well.
        scene = (PROJECT / "Main.tscn").read_text(encoding="utf-8")
        head = "[gd_scene load_steps=2 format=3]"
        node = '[node name="Station" type="Control"]'
        assert scene.count(head) == 1 and scene.count(node) == 1
        with_id = scene.replace(head, '[gd_scene load_steps=2 format=3 uid="uid://bma1nscene0x"]')
        tried = {"as committed": scene, "with a scene id": with_id,
                 "with a scene id and a node id": with_id.replace(node, '[node name="Station" type="Control" unique_id=1048576001]')}
        found = {}
        for label, text in tried.items():
            packs = []
            try:
                for turn in ("one", "two"):
                    name = label.replace(" ", "-") + "-" + turn
                    copy = copied(tmp / name)
                    (copy / "Main.tscn").write_text(text, encoding="utf-8")
                    run(editor + [str(copy), "--editor", "--import"])
                    packs.append(pack(copy, tmp / (name + ".zip")))
                    if turn == "two":
                        found[label + ", scene after import"] = (copy / "Main.tscn").read_text(encoding="utf-8").splitlines()[:6]
                found[label] = differing(packs[0], packs[1])
            except AssertionError as failed:
                found[label] = ["could not be exported: " + str(failed)[-600:]]

    print("EXPORT_TWICE_SEEN:" + json.dumps(found, sort_keys=True))
    assert not any(found[label] for label in tried), "Two fresh copies do not export the same project files."
    print("GODOT_EXPORT_TWICE_OK")

if __name__ == "__main__":
    main()
