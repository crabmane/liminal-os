"""Hire a sub-agent, allow and run their offline sample, send them to the train and back, fire and rehire them, and let them ride to the next stop, in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-staff.json to the focused window. In the first run a sub-agent is hired in
the HR Department, its name typed and Kit chosen as its lead with Enter, Down and Enter;
Crew Permissions allows that sub-agent the offline Arcade sample and nothing else; Command
Mode queues a sample for the sub-agent, chosen from the crew list with Enter, three Down
presses and Enter, and the sample is approved and run; a second sample is queued; the
sub-agent is chosen in the World Directory's list of riders, boards the train to ETERNAL
TRANSIT, and the ride is cancelled; and the HR Department's review of the staff file is
opened and the firing confirmed. The window is asked to close. A second run opens the
review again and confirms the rehire; queues a third task with the same three Down presses;
allows the sample again; queues a fourth the same way; and chooses the sub-agent among the
riders and boards the train once more. Then no key is sent, and the app must save the
arrival at ETERNAL TRANSIT by itself, no sooner than twelve seconds after that boarding. A
third run is opened and closed with no key: it starts with the sub-agent at that stop.

After every step the whole saved profile must be what packaged_staff_expect.py works out, so
a step may change its own part and nothing else, and a step that saves nothing must leave
the file byte for byte. The sub-agent's identity is the app's own random draw: it is read
once, where the sub-agent is hired, and every later record must carry it. The firing must
do three things in one save and no fourth: take the sub-agent off staff under a new
revision, remove their permissions, and cancel the one task they have queued. The finished
task with its result and the travel record with both its lines must come through it
unchanged, and the change log says the permission went. The rehire must put the sub-agent back on staff
under another new revision and change nothing else: no permission returns and the cancelled
task stays cancelled. That is seen from outside as well. Three Down presses in the crew
list reached the sub-agent before the firing; after the rehire the same presses come round
to June, the list's first name, because the sub-agent is not on it, and the task is saved as
June's. Once the sample is allowed again the same presses reach the sub-agent, under the
identity they were hired with. The arrival must add one line to the travel log and move the
sub-agent to the stop their ticket named, with everyone else where they were and nothing
else in the profile changed; while it is waited for, no key may reach the app. No other
file may appear beside the profile. Each start and each close must leave the profile as it was.

The keyboard focus and the screen cannot be read from outside the app:
packaged_staff_source_smoke.py checks the same fixture on the source scene, where they can.
The app, its starts, its keys and its closing are packaged_work_linux.py's, through
packaged_somnia_linux.py's steps, which this gives its own rule; how keys are delivered and
heard is told in packaged_keys_linux.py. Linux x64 and ARM64. No pointer, model, screen
reader, installer or signature is exercised; the sub-agent gets no chat, no model task, no
worker run and no memory, rides one stop and no further, and a task is never running when
the staff file is reviewed.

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
from packaged_staff_expect import FIXTURE, RIDE_SECONDS, after, told
from packaged_keys_linux import Listener
from packaged_somnia_linux import Outpost

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


class Office(Outpost):
    """The SOMNIA rehearsal's steps, held to this journey's rule."""
    after = staticmethod(after)
    word = "staff"
    waiting = False  # Whether the step in hand sends no key and waits for the app to save by itself.

    def send(self, step):
        self.waiting = "wait" in step
        if self.waiting:
            self.ear.read()  # Whatever was heard before the wait began belongs to the steps before it.
        else:
            super().send(step)

    def wait(self, done):
        """A key's saving is given the usual time. An arrival is given twice the ride, and no key may reach the app meanwhile."""
        if not self.waiting:
            super().wait(done)
            return
        deadline = time.monotonic() + 2 * RIDE_SECONDS
        while not done() and self.process.poll() is None and time.monotonic() < deadline:
            time.sleep(0.1)
        heard = self.ear.read()
        self.need(not heard, f"A key reached the app while none was sent, a fault of the rehearsal and not of the app: {heard}")


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-staff-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Office(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (FIXTURE["first"], FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 14, packaged.saves
        end = json.loads(packaged.kept)
    print("GODOT_PACKAGED_STAFF_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": 3, **told(end)}))


if __name__ == "__main__":
    main()
