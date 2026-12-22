"""One community package is installed, checked, updated and removed through the desktop across restarts.

The Community Catalog takes data-only manifests and tile layouts. This rehearsal opens it from
the World Directory in a fresh engine process for every stage. It installs one manifest and one
approved layout, restarts, and has the catalog refuse manifests, a bundle and layouts that are
not plain supported data: an extra script field, a web address, a built-in world's ID, another
schema, the same version again, a missing or too-old dependency, and text that is not a manifest.
A second package that requires the first then installs and blocks the first one's removal. A
higher version updates the first package and drops the layout approved for the old version.
Only the package with an approved layout has a room, and walking it saves nothing. A saved
catalog this build cannot validate is not listed, not loaded and not replaced, and the screen
says so; that includes one whose entries are each fine but whose requirements no longer hold
(a required package missing, too old, or requiring the first one back). A saved room this
build cannot read is not offered and the catalog says so beside its package; replacing it is
said on the approval screen first. Then both packages and the room are removed. Last, the
example bundle is filled in,
reviewed and installed, its furnished room is walked by keys, by its buttons and by real clicks, stands in front of
the mall floor or a train and gives them back when it is left, and only the approved bundle and the
boarded train are saved. A second room is installed behind the example's door, which is shut before
and after, and gone through both ways.
No model, no network, no shell and no user file.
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


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/community_catalog_stage.gd", "--", "--community-catalog-stage"]

    with tempfile.TemporaryDirectory(prefix="liminal-community-catalog-") as tmp:
        home = Path(tmp)
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        located = []

        def run(stage):
            result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
            logs = result.stdout.splitlines() + result.stderr.splitlines()
            assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr
            if not located:
                located.extend(home.rglob("colony-v1.json"))
            profile, = located
            assert not profile.with_name(profile.name + ".writer").exists() and not profile.with_suffix(".json.tmp").exists()
            return result.returncode == 0 and f"COMMUNITY_CATALOG_OK:{stage}" in logs, logs, result.stdout + result.stderr

        def desktop(stage):
            passed, _, output = run(stage)
            assert passed, output
            return json.loads(located[0].read_bytes())

        def unchanged(stage):
            profile, = located
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            desktop(stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage} changed the profile"

        def without(data):
            return {key: value for key, value in data.items() if key not in ("world_packages", "world_layouts")}

        first = desktop("install")
        lantern = {"schema": 1, "id": LANTERN, "title": "Lantern Arcade", "version": 1,
                   "description": "A quiet row of cabinets.", "accent": "#88ccee", "dependencies": {}}
        assert first["world_packages"] == {LANTERN: lantern}, first["world_packages"]
        assert json.loads(first["world_layouts"][LANTERN]) == {"id": LANTERN, "version": 1, "rows": ["#####", "#S.E#", "#####"]}
        assert list(first["world_layouts"]) == [LANTERN]

        unchanged("rejected")

        second = desktop("depend")
        annex = {"schema": 1, "id": ANNEX, "title": "Lantern Annex", "version": 1,
                 "description": "A back room behind the cabinets.", "accent": "#cc88ee", "dependencies": {LANTERN: 1}}
        assert second["world_packages"] == {LANTERN: lantern, ANNEX: annex}, second["world_packages"]
        assert second["world_layouts"] == first["world_layouts"] and without(second) == without(first)

        third = desktop("update")
        newer = {**lantern, "version": 2, "description": "A quiet row of cabinets, with a new back wall."}
        assert third["world_packages"] == {LANTERN: newer, ANNEX: annex}, third["world_packages"]
        assert list(third["world_layouts"]) == [LANTERN]
        assert json.loads(third["world_layouts"][LANTERN]) == {"id": LANTERN, "version": 2, "rows": ["######", "#S..E#", "######"]}
        assert without(third) == without(first)

        unchanged("enter")

        # A saved catalog this build cannot validate, the way another build or a hand edit could leave it.
        profile, = located
        problems = []

        def malformed(packages, what, stage="malformed"):
            profile.write_text(json.dumps({**third, "world_packages": packages}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            passed, logs, output = run(stage)
            seen, = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("COMMUNITY_CATALOG_SEEN:")]
            found = []
            if seen["listed"] or seen["room"]:
                found.append("was listed or loaded")
            if not seen["notice"]:
                found.append("was shown as an empty catalog without saying that it could not be read")
            if profile.read_bytes() != before or profile.stat().st_mtime_ns != stamp:
                found.append("was replaced")
            if found:
                problems.append(f"{what} {' and '.join(found)} {seen}")
            elif not passed:
                problems.append(f"{what}: the desktop stage failed. {output}")

        malformed({LANTERN: {**newer, "script": "res://addons/run.gd"}, ANNEX: annex},
                  "A saved catalog whose entry carries a script field")
        malformed({LANTERN: newer, ANNEX: annex, "community-lantern-copy": newer},
                  "A saved catalog holding the same ID twice")
        crowd = {f"community-stall-{index}": {**lantern, "id": f"community-stall-{index}"} for index in range(1, 20)}
        malformed({LANTERN: newer, ANNEX: annex, **crowd},
                  "A saved catalog with more entries than this build allows")
        # Each entry is fine by itself; what one requires is missing, too old, or requires it back.
        malformed({ANNEX: annex}, "A saved catalog whose package requires one that is not saved", "unresolved")
        malformed({LANTERN: newer, ANNEX: {**annex, "dependencies": {LANTERN: 3}}},
                  "A saved catalog whose package requires a newer version than the one saved", "unresolved")
        malformed({LANTERN: {**newer, "dependencies": {ANNEX: 1}}, ANNEX: annex},
                  "A saved catalog whose two packages require each other", "unresolved")
        assert not problems, "; ".join(problems)

        # The catalog is fine, but the room saved for one package is not one this build can read.
        good = third["world_layouts"][LANTERN]
        grid = json.loads(good)

        def unreadable(room, what):
            profile.write_text(json.dumps({**third, "world_layouts": {LANTERN: room}}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            passed, logs, output = run("unreadable")
            seen, = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("COMMUNITY_CATALOG_SEEN:")]
            found = []
            if seen["room"] or seen["export"]:
                found.append("was offered as a room")
            if not seen["notice"]:
                found.append("was left out without the catalog saying that it could not be read")
            if seen["listed"] != 2 or not seen["review"] or seen["catalog"]:
                found.append("took its package or the whole catalog with it")
            if profile.read_bytes() != before or profile.stat().st_mtime_ns != stamp:
                found.append("was replaced by opening the catalog")
            if found:
                problems.append(f"{what} {' and '.join(found)} {seen}")
            elif not passed:
                problems.append(f"{what}: the desktop stage failed. {output}")

        unreadable(json.dumps({**grid, "version": 1}), "A saved room for an earlier version of its package")
        unreadable(json.dumps({**grid, "rows": ["#" * 13, "#S" + "." * 9 + "E#", "#" * 13]}),
                   "A saved room wider than this build allows")
        unreadable(json.dumps({**grid, "rows": ["######", "#S~.E#", "######"]}),
                   "A saved room with a tile this build does not know")
        unreadable(json.dumps({**grid, "rows": ["#######", "#S.#.E#", "#######"]}),
                   "A saved room whose exit cannot be reached")
        unreadable(json.dumps({**grid, "script": "res://addons/run.gd"}), "A saved room carrying a script field")
        unreadable(good[:-9], "A saved room cut off before its end")
        unreadable(grid, "A saved room stored as an object instead of text")
        assert not problems, "; ".join(problems)

        profile.write_text(json.dumps({**third, "world_layouts": {LANTERN: good[:-9]}}))
        replaced = desktop("replace")
        assert json.loads(replaced["world_layouts"][LANTERN]) == {"id": LANTERN, "version": 2, "rows": ["#####", "#S.E#", "#####"]}
        assert list(replaced["world_layouts"]) == [LANTERN] and replaced["world_packages"] == third["world_packages"]
        assert without(replaced) == without(third)

        # A room saved under an ID no listed package has is not offered, and opening the catalog leaves it.
        stray = json.dumps({"id": "community-stray", "version": 1, "rows": ["#####", "#S.E#", "#####"]})
        profile.write_text(json.dumps({**third, "world_layouts": {**third["world_layouts"], "community-stray": stray}}))
        unchanged("stray")

        profile.write_text(json.dumps(third))
        last = desktop("remove")
        assert last["world_packages"] == {} and last["world_layouts"] == {}, (last["world_packages"], last["world_layouts"])
        assert without(last) == without(first)

        # The example bundle, its furnished room walked by keys, and one train boarded: nothing else is saved.
        walked = desktop("furnished")
        assert list(walked["world_packages"]) == list(walked["world_layouts"]) == ["community-rain-glass"], walked["world_packages"]
        assert json.loads(walked["world_layouts"]["community-rain-glass"])["schema"] == 3
        # Through its door into a second room and back; that room is removed again and nothing else changes.
        # The train boarded above may arrive meanwhile, so the journey is left out of the comparison.
        after = desktop("doors")
        assert {**after, "multiverse": 0} == {**walked, "multiverse": 0}, "going through doors changed the profile"
    print("GODOT_COMMUNITY_CATALOG_OK")


if __name__ == "__main__":
    main()
