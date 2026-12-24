"""Paste a source, count it, cite it and save the citation report, in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-evidence.json to the focused window. In the first run a note is written in the
Archive; a source of five lines is typed into ABYSSAL's import, reviewed and saved; DEAD SIGNAL
counts it after its exact revision is approved; ABYSSAL looks for a word in it, refuses a quote
that names no line, and saves the quote once its line is given. The window is asked to close. A
second run saves an inference from another line and a quote of the first note, changes that note
in the Archive, and saves the citation report. A third run is opened and closed with no key.

After every step the whole saved profile must be what packaged_evidence_expect.py works out, so
a search and a refusal must leave the file byte for byte, and the count may keep no word of the
source. The report must be one file, in a folder of its own beside the profile, with exactly
the expected text: the quote as confirmed, the inference as inferred, and the quote whose note
was changed as unknown.

What the page says cannot be read from outside the app; packaged_evidence_source_smoke.py checks
the same fixture on the source scene, where the words are read. The app, its starts, its keys
and its closing are packaged_work_linux.py's. Linux x64 and ARM64. No pointer, file chooser,
clipboard, model, screen reader, installer or signature is exercised.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each saving step and at a failure, for a person reading the
run. The test does not look at the pictures.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_evidence_expect as rule
from packaged_keys_linux import Listener
from packaged_work_linux import Packaged

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Evidence(Packaged):
    """The work rehearsal's steps, held to this journey's rule and its own kind of report."""
    after = staticmethod(rule.after)
    word = "evidence"
    kind = rule.KIND

    def report(self):
        return rule.report(json.loads(self.kept)) if self.reported else None


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-evidence-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Evidence(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.reported and packaged.saves == SAVES == 7, (packaged.reported, packaged.saves)
        line = rule.told(json.loads(packaged.kept))
    print("GODOT_PACKAGED_EVIDENCE_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
