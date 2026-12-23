"""One community room is carried from one disposable profile to another as copied text.

A person builds a package and its tile room in the Community Catalog of one profile, copies the
reviewed bundle, and pastes it into the catalog of a second, empty profile. This rehearsal does
that through the desktop, one fresh engine process per stage:

* The first profile installs a base package, updates it, installs a second package that
  requires the base at version 2, and approves a tile layout for it.
* On a private X11 display, a second X client clicks "Copy this reviewed bundle" with the
  pointer and reads the system clipboard. It must hold the bytes shown for review, and those
  must be the saved manifest and layout and nothing else. Copying saves nothing. When the saved
  layout changes under an open review, the click is refused and nothing owns the clipboard.
* The second profile refuses the pasted bundle while the required package is missing, and again
  while it is installed at too old a version. With the requirement met it still refuses the same
  text carrying an extra key, a manifest field outside the supported seven, a layout for another
  version, a walled-off exit, padding past 6 KiB, and a cut-off end. The untouched text then
  installs, manifest and layout in one save, and the room can be walked.
* After a restart the room is still there. A second copy from the first profile, at a higher
  version, updates the package and replaces its layout; the older text and the same text again
  are refused. A copy made from the second profile is byte for byte the one it was given.
* Removal is refused while another package requires the one being removed, and removing both
  leaves no package and no layout behind.

The packages are fixtures written for this test, not a third party's. No model, no network, no
shell and no user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

from clipboard_x11_smoke import SecondClient, private_display

PROJECT = Path(__file__).resolve().parents[1]
HALL, LOFT = "community-tide-hall", "community-tide-loft"
SAVED_MANIFEST, SAVED_BUNDLE = "Manifest saved to the local catalog.", "Bundle saved to the local catalog."
COPIED, CHANGED = "Reviewed bundle copied. Nothing was published.", "The room or manifest changed. Preview again."
NEEDS = "Requires installed compatible packages and no dependency cycle."
HIGHER = "Update needs a higher version."
REMOVED, REQUIRED = "Local catalog entry removed.", "Remove packages that depend on this package first."
REPLACES = "This replaces the existing tile layout."


def compact(value):
    """JSON as the app writes it: keys in order, no spaces, text left as it is."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def heading(manifest):
    return f"{manifest['title']} · version {manifest['version']}\n{manifest['description']}"


def review(manifest, rows):
    return [f"Package {manifest['id']}, version {manifest['version']}. Color: {manifest['accent']}\nTitle and description, as its author wrote them:",
            f"{manifest['title']}\n{manifest['description']}",
            "Minimum dependencies: " + compact(manifest["dependencies"]), "\n".join(rows)]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation and X11.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = [str(Path(found).resolve()), "--path", str(PROJECT), "--audio-driver", "Dummy"]
    script = ["--script", "res://tests/community_bundle_stage.gd", "--", "--community-bundle-stage"]

    hall1 = {"schema": 1, "id": HALL, "title": "Tide Hall", "version": 1,
             "description": "A long hall above the waterline.", "accent": "#4488aa", "dependencies": {}}
    hall2 = {**hall1, "version": 2, "description": "A long hall above the waterline, with a stair up."}
    loft1 = {"schema": 1, "id": LOFT, "title": "Tide Loft", "version": 1,
             "description": "A loft up the hall's stair — für Zoë, 潮.", "accent": "#aa8844", "dependencies": {HALL: 2}}
    loft2 = {**loft1, "version": 2, "description": "A loft up the hall's stair, with a window bay — für Zoë, 潮."}
    rows1 = ["######", "#S...#", "#.##.#", "#...E#", "######"]
    rows2 = ["#######", "#S..#E#", "#.#...#", "#######"]
    walk1, end1 = ["East", "East", "East", "South", "South"], "Tile 5, 4 · Exit 5, 4 · Exit reached"
    walk2, end2 = ["East", "East", "South", "East", "East", "North"], "Tile 6, 2 · Exit 6, 2 · Exit reached"
    layout1, layout2 = ({"id": LOFT, "version": version, "rows": rows} for version, rows in ((1, rows1), (2, rows2)))
    other = json.dumps({"id": LOFT, "version": 1, "rows": ["######", "#S..E#", "######"]})

    with tempfile.TemporaryDirectory(prefix="liminal-community-bundle-") as tmp:
        tmp = Path(tmp)
        link = tmp / "link"
        link.mkdir()
        base = {key: value for key, value in os.environ.items() if key not in ("WAYLAND_DISPLAY", "DISPLAY", "XAUTHORITY")}
        homes = {}
        for name in ("first", "second"):
            homes[name] = tmp / name
            homes[name].mkdir()

        def env(name):
            return dict(base, **{key: str(homes[name]) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})

        def saved(name):
            """The profile as saved, or None before its first save. No lock or draft is left beside it."""
            files = list(homes[name].rglob("colony-v1.json"))
            assert len(files) <= 1, files
            for profile in files:
                assert not profile.with_name(profile.name + ".writer").exists() and not profile.with_suffix(".json.tmp").exists()
            return files[0] if files else None

        def read(name):
            return json.loads(saved(name).read_bytes())

        def finished(stage, result_code, output):
            logs = output.splitlines()
            assert result_code == 0 and f"COMMUNITY_BUNDLE_OK:{stage}" in logs, output
            assert not any(line.startswith("SCRIPT ERROR") for line in logs), output

        def desktop(name, stage, plan, unchanged=False):
            """Run one stage with no display, from the plan left for it; return the saved profile."""
            (link / (stage + ".plan.json")).write_text(json.dumps(plan), encoding="utf-8")
            profile = saved(name)
            before = (profile.read_bytes(), profile.stat().st_mtime_ns) if profile else None
            done = subprocess.run(godot + ["--headless"] + script + [stage, str(link)], env=env(name),
                                  capture_output=True, text=True, timeout=120)
            finished(stage, done.returncode, done.stdout + done.stderr)
            if unchanged:
                after = saved(name)
                assert (after is None and before is None) or (after is not None and before is not None and (
                    after.read_bytes(), after.stat().st_mtime_ns) == before), f"{stage} changed the profile"
            return read(name) if saved(name) else None

        def without(data):
            return {key: value for key, value in data.items() if key not in ("world_packages", "world_layouts")}

        def bundle(manifest, layout):
            return {"schema": 1, "manifest": manifest, "layout": layout}

        # The first profile: a base package at version 2, a package that requires it, and its room.
        authored = desktop("first", "author", [
            {"manifest": json.dumps(hall1), "action": "install"},
            {"manifest": json.dumps(hall2), "action": "update"},
            {"manifest": json.dumps(loft1, ensure_ascii=False), "action": "install"},
            {"listed": sorted([heading(hall2), heading(loft1)]), "rooms": []},
            {"layout": json.dumps(layout1), "id": LOFT},
            {"listed": sorted([heading(hall2), heading(loft1)]), "rooms": [LOFT]},
            {"enter": loft1["title"], "moves": walk1, "tile": end1}])
        assert authored["world_packages"] == {HALL: hall2, LOFT: loft1}, authored["world_packages"]
        assert list(authored["world_layouts"]) == [LOFT] and json.loads(authored["world_layouts"][LOFT]) == layout1

        server, display, cookie = private_display(tmp)
        try:
            os.environ.update({"DISPLAY": display, "XAUTHORITY": str(cookie)})
            client = SecondClient()
            assert client.display, "could not reach the private X server"

            def waited(name, app, log, seconds):
                deadline = time.monotonic() + seconds
                message = link / name
                while not message.exists():
                    assert app.poll() is None and time.monotonic() < deadline, f"no {name}:\n{log.read_text()}"
                    time.sleep(0.05)
                return json.loads(message.read_text(encoding="utf-8"))

            def copy(name, stage, stale=None):
                """Open the reviewed export on the private display and click its copy button."""
                step = {"export": LOFT, "status": CHANGED if stale else COPIED}
                if stale:
                    step["stale"] = stale
                (link / (stage + ".plan.json")).write_text(json.dumps([step]), encoding="utf-8")
                log = tmp / (stage + ".log")
                profile = saved(name)
                before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
                with log.open("w") as out:
                    app = subprocess.Popen(godot + ["--display-driver", "x11"] + script + [stage, str(link)],
                                           env=dict(env(name), DISPLAY=display, XAUTHORITY=str(cookie), LIBGL_ALWAYS_SOFTWARE="1"),
                                           stdout=out, stderr=subprocess.STDOUT)
                try:
                    target = waited(stage + "-target.json", app, log, 90)
                    assert client.owner() == 0, "something owned the clipboard before the copy button was clicked"
                    client.click(target["x"], target["y"])
                    pressed = waited(stage + "-pressed.json", app, log, 30)
                    assert pressed["status"] == step["status"], pressed
                    copied = None
                    if stale:
                        time.sleep(0.5)
                        assert client.owner() == 0, "a refused copy still took the clipboard"
                    else:
                        assert client.owner() != 0, "the copy button was pressed but nothing owns the clipboard"
                        copied = client.clipboard()
                        assert copied == target["shown"].encode("utf-8"), "the clipboard does not hold the bytes shown for review"
                        # The app is still open and holds its writer lock, so the file is read directly.
                        assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, "copying changed the profile"
                    (link / (stage + "-read")).touch()
                    app.wait(timeout=30)
                finally:
                    if app.poll() is None:
                        app.kill()
                        app.wait()
                finished(stage, app.returncode, log.read_text())
                assert client.owner() == 0, "the clipboard still has an owner after the app closed"
                return copied

            # What the copy must be, built from the saved profile without the app's export code.
            carried1 = copy("first", "copy")
            assert carried1 == compact(bundle(authored["world_packages"][LOFT], json.loads(authored["world_layouts"][LOFT]))).encode("utf-8"), carried1
            assert json.loads(carried1) == bundle(loft1, layout1) and len(carried1) <= 6144

            # The saved layout changes under an open review: the click is refused and copies nothing.
            copy("first", "copy-stale", stale=other)
            changed = read("first")
            assert changed["world_layouts"] == {LOFT: other} and changed["world_packages"] == authored["world_packages"]
            assert without(changed) == without(authored)

            # A higher version with a new room, then a second copy.
            revised = desktop("first", "revise", [
                {"manifest": json.dumps(loft2, ensure_ascii=False), "action": "update"},
                {"listed": sorted([heading(hall2), heading(loft2)]), "rooms": []},
                {"layout": json.dumps(layout2), "id": LOFT},
                {"enter": loft2["title"], "moves": walk2, "tile": end2}])
            assert revised["world_packages"] == {HALL: hall2, LOFT: loft2} and json.loads(revised["world_layouts"][LOFT]) == layout2
            carried2 = copy("first", "copy-again")
            assert json.loads(carried2) == bundle(loft2, layout2) and carried2 == compact(bundle(loft2, layout2)).encode("utf-8")

            # The second profile has never saved anything. The pasted text asks for a package it lacks.
            text1, text2 = carried1.decode("utf-8"), carried2.decode("utf-8")
            assert saved("second") is None
            nothing = desktop("second", "missing", [{"refuse": text1, "error": NEEDS}, {"listed": [], "rooms": []}], unchanged=True)
            assert nothing is None or (nothing["world_packages"] == {} and nothing["world_layouts"] == {}), nothing

            # The required package is there, but older than the bundle asks for.
            older = desktop("second", "too-old", [
                {"manifest": json.dumps(hall1), "action": "install"},
                {"refuse": text1, "error": NEEDS},
                {"listed": [heading(hall1)], "rooms": []}])
            assert older["world_packages"] == {HALL: hall1} and older["world_layouts"] == {}, older["world_packages"]

            # With the requirement met, the same text is still refused once anything in it is not plain supported data.
            walled = ["######", "#S.#E#", "######"]
            extra = [
                (compact({**bundle(loft1, layout1), "script": "res://addons/run.gd"}), "Bundle must contain schema 1, manifest, and layout only."),
                (compact(bundle({**loft1, "permissions": ["network"]}, layout1)), "Unsupported data-only manifest."),
                (compact(bundle(loft1, {**layout1, "version": 2})), "The layout must match the manifest ID and version and have a reachable exit."),
                (compact(bundle(loft1, {**layout1, "rows": walled})), "The layout must match the manifest ID and version and have a reachable exit."),
                (text1 + " " * 6144, "Bundle is over 6 KiB."),
                (text1[:-1], "Bundle must be a valid JSON object.")]
            installed = desktop("second", "install", [
                {"manifest": json.dumps(hall2), "action": "update"},
                *({"refuse": text, "error": error} for text, error in extra),
                {"listed": [heading(hall2)], "rooms": []},
                {"bundle": text1, "action": "install", "shows": review(loft1, rows1), "replaces": False},
                {"listed": sorted([heading(hall2), heading(loft1)]), "rooms": [LOFT]},
                {"enter": loft1["title"], "moves": walk1, "tile": end1}])
            assert installed["world_packages"] == {HALL: hall2, LOFT: loft1}, installed["world_packages"]
            assert list(installed["world_layouts"]) == [LOFT] and json.loads(installed["world_layouts"][LOFT]) == layout1
            assert without(installed) == without(older)

            # After a restart the room is still there, and walking it saves nothing.
            desktop("second", "restart", [
                {"listed": sorted([heading(hall2), heading(loft1)]), "rooms": [LOFT]},
                {"enter": loft1["title"], "moves": walk1, "tile": end1}], unchanged=True)

            # The second copy updates the package and replaces its room; older and equal versions are refused.
            updated = desktop("second", "update", [
                {"refuse": text1, "error": HIGHER},
                {"bundle": text2, "action": "update", "shows": review(loft2, rows2) + [REPLACES], "replaces": True},
                {"refuse": text2, "error": HIGHER},
                {"refuse": text1, "error": HIGHER},
                {"listed": sorted([heading(hall2), heading(loft2)]), "rooms": [LOFT]},
                {"enter": loft2["title"], "moves": walk2, "tile": end2}])
            assert updated["world_packages"] == {HALL: hall2, LOFT: loft2}, updated["world_packages"]
            assert list(updated["world_layouts"]) == [LOFT] and json.loads(updated["world_layouts"][LOFT]) == layout2
            assert without(updated) == without(older)

            # A copy made from the second profile is the text it was given.
            assert copy("second", "copy-back") == carried2, "the second profile's copy is not the bundle it installed"
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()

        # The required package cannot go first; removing both leaves nothing behind.
        emptied = desktop("second", "remove", [
            {"remove": HALL, "status": REQUIRED},
            {"listed": sorted([heading(hall2), heading(loft2)]), "rooms": [LOFT]},
            {"remove": LOFT, "status": REMOVED},
            {"remove": HALL, "status": REMOVED},
            {"listed": [], "rooms": []}])
        assert emptied["world_packages"] == {} and emptied["world_layouts"] == {}, (emptied["world_packages"], emptied["world_layouts"])
        assert without(emptied) == without(older)
    print("GODOT_COMMUNITY_BUNDLE_OK")


if __name__ == "__main__":
    main()
