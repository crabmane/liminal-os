"""Choose files for DEAD SIGNAL and ABYSSAL in the packaged Linux app, with real X11 keys and the desktop's file portal.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) and a private message bus (dbus-run-session), with xdotool on the path. The app is
started as shipped, in a window, with a data folder made for the run; nothing names a script.
xdotool sends the keys of fixtures/packaged-chosen.json to the focused window.

A Linux app asks the desktop's portal for a file chooser, and the portal answers with the
person's choice. Here chooser_portal.py is that portal: it keeps what the app asked, shows
nothing, and answers. So this run shows that the packaged app asks for its own window's chooser,
for one existing file with the endings that room reads, and what it does with the answer. It does
not show a desktop's chooser; packaged_chosen_windows.py works a real one with real keys.

In the first run one choice is cancelled, one file is too long to read, a source file is read on
a second yes and counted in DEAD SIGNAL, and a letter is kept in the Archive through ABYSSAL.
Those files are then deleted. A second run shows the count, is given a file that is deleted
before it is read, and finds a line in the letter it kept. A third run is opened and closed with
no key.

After every step the whole saved profile must be what packaged_chosen_expect.py works out, so a
choice, a cancel, a reading and a refusal must leave the file byte for byte. The app, its
starts, its keys and its closing are packaged_work_linux.py's. Linux x64 and ARM64. No pointer,
clipboard, model, screen reader, installer or signature is exercised.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chooser_portal import Portal
import packaged_chosen_expect as chosen
from packaged_keys_linux import Listener
from packaged_work_linux import Packaged

ASKED = 10  # How long the app may take to ask the portal.
ANSWERED = 1  # How long the app is given to show what it does with the answer, which cannot be seen from outside.


def check(desk, room):
    """The app must have asked the portal for its own window and one existing file with the endings this room reads, or one folder."""
    asked = desk.portal.request(ASKED)
    desk.need(asked, "The app asked the desktop for no file chooser.")
    desk.need(asked["window"] == desk.own, f"The chooser was not asked for the app's window {desk.own}: {asked}")
    folder = room == chosen.FOLDER
    desk.need(asked["one"] and asked["file"] != folder and asked["endings"] == ([] if folder else chosen.SECTIONS[room]), f"The chooser was asked for something else: {asked}")


class Chosen(Packaged):
    """The work rehearsal's steps, held to this journey's rule, beside a portal that answers for the chooser."""
    rule = chosen
    after = staticmethod(chosen.after)
    word = "chosen"

    def __init__(self, app, folder, portal):
        super().__init__(app, folder)
        self.portal, self.files = portal, self.rule.put(folder / "files")
        self.chosen = self.cancelled = 0

    def start(self):
        super().start()
        self.own = f"x11:{self.ear.window:x}"

    def send(self, step):
        self.need((self.portal.open is not None) == (step["key"] in ("choose", "cancel")), "A chooser is open where none was asked for, or the other way round.")
        if step["key"] == "choose":
            self.portal.respond(self.files / step["file"])
            self.chosen += 1
        elif step["key"] == "cancel":
            self.portal.respond()
            self.cancelled += 1
        else:
            super().send(step)
        if "asks" in step:
            check(self, step["asks"])
        elif step["key"] in ("choose", "cancel"):
            time.sleep(ANSWERED)
        self.rule.remove(self.files, step)


def main(kind=Chosen, expected=2):
    """This journey, or another that asks for choosers, by its own kind of rehearsal."""
    rule = kind.rule
    saves = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool") or not os.environ.get("DBUS_SESSION_BUS_ADDRESS"):
        raise SystemExit("xdotool and a private message bus (dbus-run-session) are needed.")
    with tempfile.TemporaryDirectory(prefix=f"liminal-packaged-{kind.word}-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        portal = Portal()
        packaged = kind(str(Path(sys.argv[1]).resolve()), Path(tmp), portal)
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        portal.close()
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == saves == expected and not chosen.left(packaged.files), (packaged.saves, chosen.left(packaged.files))
        assert packaged.reported == any("reports" in step for part in ("first", "restart") for step in rule.FIXTURE[part]), "No report was saved."
        line = rule.told(json.loads(packaged.kept))
        assert (packaged.chosen, packaged.cancelled, len(portal.asked)) == (line["chosen"], line["cancelled"], line["chosen"] + line["cancelled"]), portal.asked
    print(f"GODOT_PACKAGED_{kind.word.upper()}_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
