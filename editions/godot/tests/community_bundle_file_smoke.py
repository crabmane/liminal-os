"""A community package is installed from a file the person chooses, through the desktop.

The Community Catalog could only take a bundle as pasted text. This rehearsal opens the catalog
from the World Directory in a fresh engine process for every stage, chooses a .json file, and
reads it only after a second press. It checks what is refused before anything is installed
(another extension, a hidden file, a path that is not absolute, a missing file, a folder, a file
one byte over the limit, bytes that are not text, and text the pasted path already refuses), that
the text read at that press is the text reviewed, that approval installs the reviewed text even
when the file changes afterwards, that every way out saves nothing, and that the package and its
room are there after a restart.
The native file chooser cannot be driven in a headless engine process, so the stage answers its
signal with a path. No model, no network, no shell, and no file of the person's.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
LANTERN, ANNEX = "community-lantern", "community-lantern-annex"
LIMIT = 6144
CATALOG, IMPORT = "HYPERNET · Community Catalog", "HYPERNET · Bundle Import"
CONFIRM, REVIEW = "HYPERNET · Bundle File", "HYPERNET · Review Bundle"
NOT_A_CHOICE = "Choose one non-hidden file with a supported text extension."
UNOPENED = "This file could not be opened."
TOO_LARGE = "This file is larger than the 6 KiB bundle limit."
NOT_TEXT = "Choose a small UTF-8 text file."
NOT_UTF8 = "Choose a nonempty UTF-8 text file."
SAVED = "Bundle saved to the local catalog."


def lantern(version, description="A quiet row of cabinets."):
    return {"schema": 1, "id": LANTERN, "title": "Lantern Arcade", "version": version,
            "description": description, "accent": "#88CCEE", "dependencies": {}}


def annex(needs):
    return {"schema": 1, "id": ANNEX, "title": "Lantern Annex", "version": 1,
            "description": "A back room behind the cabinets.", "accent": "#cc88ee", "dependencies": {LANTERN: needs}}


def bundle(manifest, rows):
    return {"schema": 1, "manifest": manifest, "layout": {"id": manifest["id"], "version": manifest["version"], "rows": rows}}


def saved(manifest):
    """A manifest as the catalog keeps it: the colour in lower case."""
    return dict(manifest, accent=manifest["accent"].lower())


def review(manifest, rows, replaces=False):
    """The labels the review screen shows for this bundle, in order."""
    kept = saved(manifest)
    return (["Package %s, version %d. Color: %s\nTitle and description, as its author wrote them:" % (kept["id"], kept["version"], kept["accent"]),
             "%s\n%s" % (kept["title"], kept["description"]),
             "Minimum dependencies: " + json.dumps(kept["dependencies"], separators=(",", ":"))]
            + (["This replaces the existing tile layout."] if replaces else []) + ["\n".join(rows), "No furniture."])


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    godot = shutil.which(sys.argv[1] if len(sys.argv) > 1 else "godot")
    if not godot:
        raise SystemExit("Godot executable not found. Pass it as the first argument.")
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script", "res://tests/community_bundle_file_stage.gd",
                    "--", "--community-bundle-file-stage"]
    with tempfile.TemporaryDirectory(prefix="liminal-community-bundle-file-") as home, \
            tempfile.TemporaryDirectory(prefix="liminal-bundle-files-") as folder:
        home, folder = Path(home), Path(folder)
        env = os.environ.copy()
        env.update({"XDG_DATA_HOME": str(home), "XDG_CONFIG_HOME": str(home), "XDG_CACHE_HOME": str(home)})
        plan_file = home / "plan.json"

        def profile():
            found = list(home.rglob("colony-v1.json"))
            assert len(found) <= 1, found
            return found[0] if found else None

        def run(stage, plan):
            """One engine process. Returns what its screens showed."""
            plan_file.write_text(json.dumps(plan), encoding="utf-8")
            done = subprocess.run(stage_script + [stage, str(plan_file)], env=env, capture_output=True, text=True, timeout=60)
            output = done.stdout + done.stderr
            assert not any(line.startswith("SCRIPT ERROR") for line in output.splitlines()), output
            seen = [line for line in done.stdout.splitlines() if line.startswith("COMMUNITY_BUNDLE_FILE_SEEN:")]
            assert done.returncode == 0 and len(seen) == 1, output
            assert not list(home.rglob("*.writer")) and not list(home.rglob("*.json.tmp")), list(home.rglob("*"))
            return json.loads(seen[0].split(":", 1)[1])

        def catalog():
            path = profile()
            data = json.loads(path.read_text(encoding="utf-8")) if path else {}
            return data.get("world_packages", {}), {key: json.loads(value) for key, value in data.get("world_layouts", {}).items()}

        def files():
            return {path.name: (path.read_bytes() if path.is_file() else None) for path in sorted(folder.iterdir())}

        def write(name, content):
            path = folder / name
            path.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
            return str(path)

        def refusals(cases):
            """Choose each file and ask for it to be read. Every one is named, asked about, and refused."""
            seen = run("refused", [path for path, sentence in cases])
            assert len(seen) == len(cases), seen
            for row, (path, sentence) in zip(seen, cases):
                assert row == {"path": path, "confirm": CONFIRM, "named": True, "pressed": True,
                               "title": CONFIRM, "status": sentence, "approve": []}, (row, sentence)

        rows1, rows2, rows3 = ["#####", "#S.E#", "#####"], ["######", "#S..E#", "######"], ["#######", "#S...E#", "#######"]
        lantern1, lantern2 = lantern(1), lantern(2, "A quiet row of cabinets, with a new back wall.")
        lantern3, annex1 = lantern(3, "A third arrangement nobody reviewed."), annex(1)
        text1 = json.dumps(bundle(lantern1, rows1), indent=2)
        compact = lambda value: json.dumps(value, separators=(",", ":"))

        # 1. Nothing that is not one small .json text file with a valid bundle in it gets as far as a review.
        os.mkdir(folder / "folder.json")
        padded = compact(bundle(annex1, rows1))
        over = text1 + " " * (LIMIT + 1 - len(text1.encode("utf-8")))
        assert len(over.encode("utf-8")) == LIMIT + 1
        scripted = dict(bundle(lantern1, rows1), script="res://anything.gd")
        cases = [
            (write("lantern.txt", text1), NOT_A_CHOICE),
            (write(".lantern.json", text1), NOT_A_CHOICE),
            ("lantern.json", NOT_A_CHOICE),
            (str(folder / "missing.json"), UNOPENED),
            (str(folder / "folder.json"), UNOPENED),
            (write("over.json", over), TOO_LARGE),
            (write("nul.json", text1.encode("utf-8") + b"\x00"), NOT_TEXT),
            (write("latin.json", b"\xff\xfe" + text1.encode("utf-8")), NOT_UTF8),
            (write("marked.json", b"\xef\xbb\xbf" + text1.encode("utf-8")), NOT_UTF8),
            (write("blank.json", " \n\t\n"), NOT_UTF8),
            (write("brace.json", "{"), "Bundle must be a valid JSON object."),
            (write("scripted.json", compact(scripted)), "Bundle must contain schema 1, manifest, and layout only."),
            (write("annex.json", padded), "Requires installed compatible packages and no dependency cycle."),
        ]
        before = files()
        refusals(cases)
        assert files() == before, "the catalog changed a chosen file"
        assert catalog() == ({}, {}), catalog()

        # 2. The file is read when the person asks for it, not when it is chosen: a draft that is on
        #    disk at the choice and replaced before the read is never reviewed.
        chosen = write("lantern.json", compact(bundle(lantern(1, "A draft nobody asked to read."), rows3)))
        seen = run("approve", {"path": chosen, "action": "install", "late": text1})
        assert seen == {"review": REVIEW, "labels": review(lantern1, rows1), "approve": ["Approve bundle install"],
                        "pressed": True, "title": CATALOG, "status": SAVED}, seen
        assert catalog() == ({LANTERN: saved(lantern1)}, {LANTERN: bundle(lantern1, rows1)["layout"]}), catalog()

        # 3. A file of exactly the limit is read, and its requirement is now installed.
        exact = padded + " " * (LIMIT - len(padded.encode("utf-8")))
        assert len(exact.encode("utf-8")) == LIMIT
        seen = run("approve", {"path": write("annex.json", exact), "action": "install"})
        assert seen == {"review": REVIEW, "labels": review(annex1, rows1), "approve": ["Approve bundle install"],
                        "pressed": True, "title": CATALOG, "status": SAVED}, seen
        both = {LANTERN: saved(lantern1), ANNEX: saved(annex1)}
        assert catalog() == (both, {LANTERN: bundle(lantern1, rows1)["layout"], ANNEX: bundle(annex1, rows1)["layout"]}), catalog()

        # 4. Approval installs the text that was reviewed. The file is read once: replacing it
        #    while the review is on screen changes nothing that is saved.
        update = write("lantern-2.json", compact(bundle(lantern2, rows2)))
        seen = run("approve", {"path": update, "action": "update", "swap": compact(bundle(lantern3, rows3))})
        assert seen == {"review": REVIEW, "labels": review(lantern2, rows2, replaces=True), "approve": ["Approve bundle update"],
                        "pressed": True, "title": CATALOG, "status": SAVED}, seen
        both[LANTERN] = saved(lantern2)
        layouts = {LANTERN: bundle(lantern2, rows2)["layout"], ANNEX: bundle(annex1, rows1)["layout"]}
        assert catalog() == (both, layouts), catalog()
        assert json.loads(Path(update).read_text(encoding="utf-8")) == bundle(lantern3, rows3)

        # 5. From here nothing may be saved: an older version from a file, and every way out.
        kept_bytes, kept_time = profile().read_bytes(), profile().stat().st_mtime_ns
        refusals([(write("older.json", text1), "Update needs a higher version.")])
        gone = write("gone.json", compact(bundle(lantern3, rows3)))
        seen = run("backed", {"path": update, "gone": gone})
        assert seen == {
            "closed": {"title": IMPORT, "open": False},
            "unread": {"confirm": CONFIRM, "pressed": True, "title": IMPORT},
            "cancelled": {"review": REVIEW, "approve": ["Approve bundle update"], "pressed": True, "title": CATALOG},
            "gone": {"confirm": CONFIRM, "removed": True, "pressed": True, "title": CONFIRM, "status": UNOPENED, "approve": []},
        }, seen
        assert not Path(gone).exists()
        assert profile().read_bytes() == kept_bytes and profile().stat().st_mtime_ns == kept_time, "a way out saved something"

        # 6. After a restart the catalog lists both packages and offers the room that came from the file.
        seen = run("kept", {})
        assert seen == {"listed": ["Lantern Arcade · version 2\nA quiet row of cabinets, with a new back wall.",
                                   "Lantern Annex · version 1\nA back room behind the cabinets."], "room": True}, seen
        assert profile().read_bytes() == kept_bytes, "reading the catalog saved something"
    print("GODOT_COMMUNITY_BUNDLE_FILE_OK")


if __name__ == "__main__":
    main()
