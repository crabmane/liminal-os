"""Ask the running Godot desktop what it tells a screen reader, from outside, as a screen reader does.

The desktop runs on a real X11 display beside a private message bus on which this check answers as an
accessibility desktop (tests/screen_reader_bus.py). On every screen of the contrast check it reads the
whole tree the application offers and compares it with what can be seen there: every caption and text
is in it, everything that takes the keyboard has a name, and the painted view says what it shows.
Then real keys walk the mall floor and the concourse, and what the application asks to have spoken is
compared with where the walker went. It also reads the source: every input made there must be given a
name or a placeholder, because screens that hold saved work are not opened here.

It does not run a screen reader, so it says nothing about how any of them pronounces, orders or
interrupts this, about Windows Narrator, NVDA or VoiceOver, or whether a blind person finds it usable.
No model, no network, no shell and no user file.

Usage: screen_reader_x11_smoke.py [godot] [file]. With a file, everything read is written there.
"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time

from screen_reader_bus import Desktop

PROJECT = Path(__file__).resolve().parents[1]
INPUTS = "OptionButton|LineEdit|TextEdit|SpinBox|HSlider"
IMAGE, SCROLL_BAR, REGION = 27, 48, 110
ROOMS = "Atrium, Storefront, Arcade QA, Customer Service, Greenhouse, Archive, Transit, Residences, Passage Gate"
DISTRICTS = {1: "The Nexus", 2: "Infinite Mall", 3: "Engineering District", 4: "The Archive", 5: "The Observatory", 6: "Industrial District",
             7: "Residential District", 8: "Botanical District", 9: "Midnight District", 10: "The Dreamscape", 11: "Backrooms Sandbox", 12: "Hypernet Transit Hub"}
SCENES = {"eternal-transit": ("ETERNAL TRANSIT", "saloon"), "somnia": ("SOMNIA", "islands"), "afterhours": ("AFTERHOURS", "office"),
          "dead-signal": ("DEAD SIGNAL", "racks"), "crossroads": ("CROSSROADS", "depot"), "abyssal": ("ABYSSAL", "under the sea"), "poolnet": ("POOLNET", "pool")}


def plain(text):
    return " ".join(text.split())


def unnamed_inputs(folder):
    """Inputs the source makes and gives neither a name nor a placeholder before the next one of that variable."""
    bad = []
    for path in sorted(folder.glob("*.gd")):
        text = path.read_text(encoding="utf-8")
        made = list(re.finditer(rf"^\t+var (\w+) := ({INPUTS})\.new\(\)", text, re.M)) + list(re.finditer(rf"^\t*(directory) = ({INPUTS})\.new\(\)", text, re.M))
        assert len(made) == len(re.findall(rf"\b(?:{INPUTS})\.new\(\)", text)), f"{path.name}: an input is made in a way this check cannot follow"
        for match in made:
            name, kind = match.groups()
            rest = text[match.end():]
            following = re.search(rf"^(?:func |\t+var {name} :=)", rest, re.M)
            rest = rest[:following.start()] if following else rest
            wanted = [rf"\b{name}\.accessibility_name = \S"]
            if kind in ("LineEdit", "TextEdit"):
                wanted = [rf"\b{name}\.(?:accessibility_name|placeholder_text) = \S"]
            if kind == "SpinBox":
                wanted.append(rf"\b{name}\.get_line_edit\(\)\.accessibility_name = \S")
            if not all(re.search(one, rest) for one in wanted):
                bad.append(f"{path.name}:{text.count(chr(10), 0, match.start()) + 1} {name} ({kind})")
    return bad


def judge(seen, rows):
    """What is wrong with the tree on one screen."""
    screen, wrong = seen["screen"], []
    names = [plain(row["name"]) for row in rows]
    for kind in ("buttons", "labels"):
        for text in seen[kind]:
            text = plain(text)
            if text not in names and not (kind == "buttons" and any(name.endswith(": " + text) for name in names)):
                wrong.append(f"{kind[:-1]} not told: {text[:70]}")
    for row in rows:
        # The engine marks the scroll bar inside a long text so, though no key leads to it.
        if row["can_focus"] and row["role"] != SCROLL_BAR and not re.search(r"\w", row["name"]):
            wrong.append(f"takes the keyboard without a name: role {row['role']}")
    views = [row for row in rows if row["role"] in (IMAGE, REGION)]
    if len(views) != 1:
        return wrong + [f"{len(views)} painted views told, not one"]
    view = views[0]
    if seen["view"] == "map.gd":
        number = int(screen[-2:]) if screen.startswith("district 0") or re.fullmatch(r"district 1\d", screen) else 1 if screen.startswith(("map", "district picker")) else 0
        if not re.fullmatch(r"Colony map\. Chosen: \d\d [\w ]+", view["name"]) or (number and view["name"] != f"Colony map. Chosen: {number:02d} {DISTRICTS[number]}"):
            wrong.append(f"the map says: {view['name']}")
        if "Shown: Walkways, Transit, Hidden rooms." not in view["more"]:
            wrong.append(f"the map does not say what is shown: {view['more']}")
    elif seen["view"] == "floor.gd":
        if not view["name"].startswith("Mall floor. ") or f"Rooms: {ROOMS}." not in view["more"] or not view["can_focus"]:
            wrong.append(f"the floor says: {view['name']} / {view['more']}")
        if screen.startswith("room ") and ". Enter opens it. Open: " not in view["name"]:
            wrong.append(f"the floor does not say the room was reached: {view['name']}")
    elif seen["view"] == "concourse.gd":
        if "Escape goes back to the mall." not in view["more"] or not view["can_focus"]:
            wrong.append(f"the concourse says: {view['name']} / {view['more']}")
    elif seen["view"] == "world_window.gd":
        sign, thing = SCENES[screen.split()[2].rstrip(",")]
        if not view["name"].startswith("Picture: " + sign) or thing not in view["more"]:
            wrong.append(f"the picture says: {view['name']} / {view['more']}")
        if sign == "SOMNIA" and "Rooms of the outpost: Greenhouse, Workshop, Observatory, Quarters." not in view["more"]:
            wrong.append(f"the picture does not list the rooms: {view['more']}")
    else:
        wrong.append("no painted view is up")
    return wrong


def walk(desktop, keys):
    """Press real keys one at a time; after each, the application must ask for exactly the given words."""
    wrong = []
    desktop.listen(.3)
    desktop.spoken.clear()
    for key, words in keys:
        subprocess.run(["xdotool", "key", key], check=True, timeout=10)
        until = time.monotonic() + 3
        while words not in desktop.spoken and time.monotonic() < until:
            desktop.listen(.05)
        desktop.listen(.15)
        if desktop.spoken != [words]:
            wrong.append(f"after {key}: wanted '{words}', heard {desktop.spoken}")
        desktop.spoken.clear()
    return wrong


def inside(godot, out, keep):
    desktop = Desktop()
    log = (out / "stage.log").open("w", encoding="utf-8")
    app = subprocess.Popen([godot, "--path", str(PROJECT), "--display-driver", "x11", "--audio-driver", "Dummy",
                            "--script", "res://tests/screen_reader_x11_stage.gd", "--", "--screen-reader-stage", str(out)], stdout=log, stderr=subprocess.STDOUT)
    told, wrong, until = {}, [], time.monotonic() + 100
    try:
        while app.poll() is None and time.monotonic() < until:
            desktop.listen(.01)
            if not (out / "ask").exists():
                continue
            if not told:
                # Without a window manager nothing gives the window the keyboard by itself.
                window = subprocess.run(["xdotool", "search", "--onlyvisible", "--name", "LIMINAL"], check=True, capture_output=True, text=True, timeout=10).stdout.split()[0]
                subprocess.run(["xdotool", "windowfocus", "--sync", window], check=True, timeout=10)
            seen = json.loads((out / "ask").read_text(encoding="utf-8"))
            screen = seen["screen"]
            # The application passes changes on a little after it draws them. With much wrong already, do not wait.
            settled = time.monotonic() + (2 if len(wrong) < 8 else 0)
            while (faults := judge(seen, rows := desktop.tree())) and time.monotonic() < settled:
                desktop.listen(.05)
            told[screen] = rows
            wrong += [f"{screen}: {what}" for what in faults]
            if screen.startswith("keys"):
                if not any(row["role"] == REGION and row["focused"] for row in rows):
                    wrong.append(f"{screen}: the place opened does not hold the keyboard")
                if screen == "keys on the mall floor" and not {"Lighting: Dusk", "03  Engineering District"} <= set(desktop.spoken):
                    wrong.append("the line that reports an action and the heading of a panel are not spoken when they change")
                wrong += [f"{screen}: {what}" for what in walk(desktop, KEYS[screen])]
            (out / "ask").unlink()
        code = app.wait(timeout=10)
    finally:
        app.kill()
        app.wait()
        log.close()
    text = (out / "stage.log").read_text(encoding="utf-8")
    if keep:
        Path(keep).write_text(json.dumps(told, indent=1, ensure_ascii=False), encoding="utf-8")
    assert code == 0 and "SCREEN_READER_STAGE_OK" in text and "SCRIPT ERROR" not in text, text
    assert len(told) == SCREENS, f"{len(told)} screens were asked, not {SCREENS}"
    assert not wrong, "\n".join(wrong)
    print(f"GODOT_SCREEN_READER_X11_OK:{len(told)} screens, {sum(len(rows) for rows in told.values())} things told")


# Worked out by hand from the floor plans in data/atlas.json and data/concourse.json.
GATE = "Mall floor. Passage Gate. Enter opens it. Open: up, down."
KEYS = {
    "keys on the mall floor": [
        ("Up", "Mall floor. Passage Gate is 1 down. Open: down."),
        ("Down", GATE),
        ("Down", "Mall floor. Passage Gate is 1 up. Open: left, up."),
        ("Up", GATE),
        ("Return", "HYPERNET · Community Catalog")],
    "keys in the concourse": [
        ("Right", "Access corridor. Back to the mall is 3 left. Open: left, right, up, down."),
        ("Right", "Access corridor. Directory · 01 to 12 is 1 right and 2 up. Open: left, right, up, down."),
        ("Up", "Access corridor. Enter reads the sign: Directory · 01 to 12. Open: left, right, up, down."),
        ("Return", "Directory · districts 01 to 12. " + ", ".join(f"{number:02d}  {name}" for number, name in DISTRICTS.items()) + ". The list ends at 12."),
        ("Left", "Access corridor. Enter reads the sign: Directory · 01 to 12. Open: left, right, down."),
        ("Escape", "12  Hypernet Transit Hub")],
}
SCREENS = 68


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--inside":
        inside(sys.argv[2], Path(sys.argv[3]), sys.argv[4])
        return
    if sys.platform != "linux":
        raise SystemExit("This check needs Linux and Xvfb.")
    found = shutil.which(sys.argv[1] if len(sys.argv) > 1 else "godot")
    if not found or not all(shutil.which(tool) for tool in ("xvfb-run", "dbus-run-session", "xdotool")):
        raise SystemExit("Godot, xvfb-run, dbus-run-session and xdotool are needed. Usage: screen_reader_x11_smoke.py [godot] [file]")
    bad = unnamed_inputs(PROJECT / "src")
    assert not bad, "inputs without a name: " + "; ".join(bad)
    keep = str(Path(sys.argv[2]).resolve()) if len(sys.argv) > 2 else ""
    with tempfile.TemporaryDirectory(prefix="liminal-spoken-") as tmp:
        env = {**os.environ, "HOME": tmp, **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
        run = subprocess.run(["xvfb-run", "-a", "-s", "-screen 0 1280x860x24", "dbus-run-session", "--", sys.executable, str(Path(__file__).resolve()),
                              "--inside", str(Path(found).resolve()), tmp, keep], env=env, capture_output=True, text=True, timeout=150)
    assert run.returncode == 0, run.stdout + run.stderr
    print(run.stdout.strip().splitlines()[-1])


if __name__ == "__main__":
    main()
