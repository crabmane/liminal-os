"""Make a crew member, give them a memory, chat with them and give them model tasks, in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-traveler.json to the focused window. In the first run a local traveler is
made; an Archive note is written and saved as a memory of theirs; they are allowed chats,
tasks and worker approvals with the local model; they are sent a message and answer; a task
is queued for them, approved, sent and answered; and a second task is queued and approved
for the worker. The window is asked to close. A second run takes that approval back, opens
the finished task and the memory, and sends a second message. A third run is opened and
closed with no key.

The model is model_stand_in.py on this machine, at the one address the app uses for Ollama;
it answers with fixed sentences and is no model. It holds each answer back until what the
app saved before it has been read: only the attempt, and the task as running. Then the
answer is let go, no key is sent, and the app must save it by itself. After each step the
stand-in must have been sent what the fixture allows by then and nothing more, byte for
byte, so a preview, a queued task and a saved worker approval send nothing there, and no
request there names the traveler, their identity, their memory or an earlier message. No
other address is watched.

After every step the whole saved profile must be what packaged_traveler_expect.py works out,
so a step may change its own part and nothing else, and a step that saves nothing must
leave the file byte for byte. Each start and each close must leave the profile as it was.

Not shown: the worker's run. A packaged app cannot be the worker; it needs the engine and
the source tree, so the journey stops at the approval. Also not shown: a live model, a
cancelled or refused request, and a traveler whose permission is taken away while they work.
The keyboard focus and the screen cannot be read from outside the app:
packaged_traveler_source_smoke.py checks the same fixture on the source scene, where they
can. The app, its starts, its keys and its closing are packaged_work_linux.py's, through
packaged_somnia_linux.py's steps; how keys are delivered and heard is told in
packaged_keys_linux.py. Ctrl+M is the engine's own key for letting Tab leave a text box.
Linux x64 and ARM64. No pointer, screen reader, installer or signature is exercised.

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
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
from packaged_keys_linux import Listener
from packaged_somnia_linux import Outpost
import packaged_traveler_expect as traveler
from packaged_traveler_expect import FIXTURE, after, told

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])
ANSWERING = 60  # Seconds an answer is given to be saved once it is let go.


class Quarters(Outpost):
    """The SOMNIA rehearsal's steps, held to this journey's rule and to what the stand-in was sent.
    packaged_handoff_linux.py gives another rule and another word."""
    rule = traveler
    after = staticmethod(after)
    word = "traveler"
    waiting = False  # Whether the step in hand sends no key and waits for an answer to be saved.
    sent = 0  # How many requests the steps so far allow.
    model = None

    def send(self, step):
        self.waiting = "wait" in step
        if self.waiting:
            self.ear.read()  # Whatever was heard before the wait began belongs to the steps before it.
            self.model.answer()
        else:
            super().send(step)

    def wait(self, done):
        if not self.waiting:
            super().wait(done)
            return
        before, deadline = json.loads(self.kept), time.monotonic() + ANSWERING
        while not self.rule.answered(before, json.loads(self.saved())) and self.process.poll() is None and time.monotonic() < deadline:
            time.sleep(0.1)
        heard = self.ear.read()
        self.need(not heard, f"A key reached the app while none was sent, a fault of the rehearsal and not of the app: {heard}")

    def take(self, number, step):
        super().take(number, step)
        self.sent += step.get("saves") in self.rule.SENDS
        super().wait(lambda: len(self.model.posts) >= self.sent)
        self.need(self.model.posts == self.rule.POSTS[:self.sent] and not self.model.others,
                  f"The app sent something else than the {self.sent} allowed: {self.model.posts} {self.model.others}")


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-traveler-") as tmp, StandIn(hold=True) as model:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Quarters(str(Path(sys.argv[1]).resolve()), Path(tmp))
        packaged.model = model
        for steps in (FIXTURE["first"], FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 16, packaged.saves
        line = told(json.loads(packaged.kept), model)
    print("GODOT_PACKAGED_TRAVELER_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
