"""Ask the running Godot desktop what it tells a screen reader, from outside, as a screen reader does.

The desktop runs on a real X11 display beside a private message bus on which this check answers as an
accessibility desktop (tests/screen_reader_bus.py). On every screen of the contrast check it reads the
whole tree the application offers and compares it with what can be seen there: every caption, every
text and what stands in the text boxes is in it, everything that takes the keyboard has a name, and
everything painted says what it shows. A train across the colony and one to a world are ridden, and
real keys walk the mall floor, the concourse and a community room; what the application asks to have spoken then is
compared word for word. It also reads the source: every input made there must be given a
name or a placeholder. Pages that hold saved work are opened by saved_work_told_x11_smoke.py.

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
ROOM_START = "Rain Glass Pavilion. The exit is 10 right and 5 down. Open: right, down. Up: a plant."
FURNITURE = "Furniture: 1 table, 3 benches, 2 lamps, 3 plants, 2 bookcases, 2 stacks of crates, 6 tiles of still water, 4 tiles of rug."
IMAGE, SCROLL_BAR, REGION = 27, 48, 110
ROOMS = {"atrium": "Atrium", "shop": "Storefront", "arcade": "Arcade QA", "outbox": "Customer Service", "garden": "Greenhouse",
         "archive": "Archive", "transit": "Transit", "residence": "Residences", "passage": "Passage Gate"}
CONCOURSE = {"concourse": "Access corridor. Back to the mall is 2 left. ", "concourse > Read the directory": "Directory · districts 01 to 12. 01  The Nexus, 02  Infinite Mall, ",
             "concourse > Read the maintenance sign": "Maintenance sign. SERVICE ACCESS — PLATFORM 13 →. The arrow points along the service bend "}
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
                wanted = [rf"\b{name}\.(?:accessibility_name = \S|placeholder_text = \")"]
            if kind == "SpinBox":
                wanted.append(rf"\b{name}\.get_line_edit\(\)\.accessibility_name = \S")
            if not all(re.search(one, rest) for one in wanted):
                bad.append(f"{path.name}:{text.count(chr(10), 0, match.start()) + 1} {name} ({kind})")
    return bad


def deck_words(rows):
    """The open tiles of a deck, row by row, worked out from the drawn rows apart from the application."""
    lines = []
    for row in rows:
        runs = [(run.start() + 1, run.end()) for run in re.finditer("1+", row)]
        lines.append(", ".join(str(a) if a == b else f"{a} to {b}" for a, b in runs) or "none")
    return "; ".join(lines)


def words(seen, rows):
    """What can be read on a screen and is told differently or not at all."""
    wrong = []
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
    for name, text in seen["texts"].items():
        if text not in [row["text"] for row in rows if row["name"] == name]:
            wrong.append(f"what stands in '{name}' is told differently or not at all")
    return wrong + [f"the list of '{text}' has no name" for text in seen["silent"]]


def judge(seen, rows):
    """What is wrong with the tree on one screen."""
    screen, wrong = seen["screen"], words(seen, rows)
    views = [row for row in rows if row["role"] in (IMAGE, REGION)]
    if len(views) != seen["painted"] or not views:
        return wrong + [f"{len(views)} painted views told, not {seen['painted']}"]
    if seen["deck"]:
        open_tiles = deck_words(seen["deck"])
        if views[1]["name"] != "Picture: the deck from above" or not views[1]["more"].endswith(f": {open_tiles}."):
            wrong.append(f"the deck says: {views[1]['more']}, not {open_tiles}")
    view = views[0]
    if seen["view"] == "map.gd":
        number = int(screen[-2:]) if screen.startswith("district 0") or re.fullmatch(r"district 1\d", screen) else 1 if screen.startswith(("map", "district picker")) else 0
        if not re.fullmatch(r"Colony map\. Chosen: \d\d [\w ]+", view["name"]) or (number and view["name"] != f"Colony map. Chosen: {number:02d} {DISTRICTS[number]}"):
            wrong.append(f"the map says: {view['name']}")
        shown = "Shown: districts, gates." if screen == "map without layers" else "Shown: districts, gates, Walkways, Transit, Hidden rooms."
        if shown not in view["more"]:
            wrong.append(f"the map does not say what is shown: {view['more']}")
    elif seen["view"] == "floor.gd":
        if not view["name"].startswith("Mall floor. ") or f"Rooms: {', '.join(ROOMS.values())}." not in view["more"] or not view["can_focus"]:
            wrong.append(f"the floor says: {view['name']} / {view['more']}")
        if screen.startswith("room ") and not view["name"].startswith(f"Mall floor. {ROOMS[screen[5:]]}. Enter opens it. Open: "):
            wrong.append(f"the floor does not say the room was reached: {view['name']}")
        if screen == "a tile no way leads to" and view["name"] != "Mall floor. No way leads to the chosen place. Passage Gate. Enter opens it. Only a click leads on.":
            wrong.append(f"the floor says of a tile that cannot be reached: {view['name']}")
    elif seen["view"] == "concourse.gd":
        if "Escape goes back to the mall." not in view["more"] or not view["can_focus"] or not view["name"].startswith(CONCOURSE.get(screen, "Access corridor. ")):
            wrong.append(f"the concourse says: {view['name']} / {view['more']}")
    elif seen["view"] == "community_room.gd":
        if view["name"] != ROOM_START or f"{FURNITURE} Walk with the arrow keys" not in view["more"] or not view["can_focus"]:
            wrong.append(f"the community room says: {view['name']} / {view['more']}")
    elif seen["view"] == "world_window.gd":
        sign, thing = SCENES[screen.split()[2].rstrip(",") if screen.startswith("painted scene") else "eternal-transit"]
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


def train_announcements_match(spoken, expected):
    """Same exact announcements, including counts, in either arrival order."""
    return sorted(spoken) == sorted(expected)


def inside(godot, out, keep):
    desktop = Desktop()
    log = (out / "stage.log").open("w", encoding="utf-8")
    app = subprocess.Popen([godot, "--path", str(PROJECT), "--display-driver", "x11", "--audio-driver", "Dummy",
                            "--script", "res://tests/screen_reader_x11_stage.gd", "--", "--screen-reader-stage", str(out)], stdout=log, stderr=subprocess.STDOUT)
    told, wrong, early, until = {}, [], set(), time.monotonic() + 200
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
            if screen == "mall floor":
                early = set(desktop.spoken)
            wrong += [f"{screen}: {what}" for what in faults]
            if screen.startswith("before "):
                desktop.listen(.3)
                desktop.spoken.clear()
            if screen in TRAINS:
                desktop.listen(.3)
                # Two things said in one moment come in either order.
                if not train_announcements_match(desktop.spoken, TRAINS[screen]):
                    wrong.append(f"{screen}: heard {desktop.spoken}, not {TRAINS[screen]}")
            if screen.startswith("keys"):
                if not any(row["role"] == REGION and row["focused"] for row in rows):
                    wrong.append(f"{screen}: the place opened does not hold the keyboard")
                if screen == "keys on the mall floor" and not {"Lighting: Dusk", "03  Engineering District"} <= early:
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
        ("Return", "Directory · districts 01 to 12. " + ", ".join(f"{number:02d}  {name}" for number, name in DISTRICTS.items()) + ". The list ends at 12. Open: left, right, down."),
        ("Return", "Again: Directory · districts 01 to 12. " + ", ".join(f"{number:02d}  {name}" for number, name in DISTRICTS.items()) + ". The list ends at 12. Open: left, right, down."),
        ("Left", "Access corridor. Enter reads the sign: Directory · 01 to 12. Open: left, right, down."),
        ("Escape", "12  Hypernet Transit Hub")],
    "keys in a community room": [
        ("Right", "Rain Glass Pavilion. The exit is 9 right and 5 down. Open: left, right, down. Up: a bookcase."),
        ("Right", "Rain Glass Pavilion. The exit is 8 right and 5 down. Open: left, right, up. Up: a door to community-night-kiosk, which has no room here. Down: a table."),
        ("Up", "Rain Glass Pavilion. A door to community-night-kiosk, which has no room here. The exit is 8 right and 6 down. Open: down. Left: a bookcase. Right: a bookcase."),
        ("Escape", "HYPERNET · Community Catalog")],
}
# What is spoken on a ride: where it ended, and not each stop that went by.
TRAINS = {
    "after a colony train": ["07  Residential District", "Arrived at Residential District"],
    "after a world train": ["You arrived at ETERNAL TRANSIT."],
    "after two trains at once": ["Nexus station", "Arrived at The Nexus. June arrived at ETERNAL TRANSIT."],
}
SCREENS = 84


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
                              "--inside", str(Path(found).resolve()), tmp, keep], env=env, capture_output=True, text=True, timeout=260)
    assert run.returncode == 0, run.stdout + run.stderr
    print(run.stdout.strip().splitlines()[-1])


if __name__ == "__main__":
    main()
