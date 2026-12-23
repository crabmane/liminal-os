"""Carry the packaged traveler journey through the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its keys, its rule and what
it does not show are told in packaged_traveler_linux.py; the app, its starts, its keys, its
closing and where this may run are packaged_work_windows.py's. The journey has a file of its
own because it needs model_stand_in.py beside it, and so that packaged_upgrade_windows.py,
which hands over every journey of that file, does not take it to an earlier app.
"""
import json
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
import packaged_traveler_expect as traveler
import packaged_work_windows as journeys

ANSWERING = 60  # Seconds an answer is given to be saved once it is let go.
# The engine's own key for letting Tab leave a text box, as Windows virtual keys: Control held around M.
LEAVE = [(0x11, False), (0x4D, False), (0x4D, True), (0x11, True)]


class Quarters(journeys.Desk):
    """The desk of this journey, which also holds the app to what the stand-in was sent.
    packaged_handoff_windows.py gives another rule."""
    model = None
    waiting = False  # Whether the step in hand sends no key and waits for an answer to be saved.
    allowed = 0  # How many requests the steps so far allow.

    @staticmethod
    def presses(_rule, step):
        return [LEAVE] * step["times"] if step.get("key") == "ctrl+m" else journeys.strokes(step)

    def send(self, step):
        self.waiting = "wait" in step
        if self.waiting:
            self.model.answer()
        super().send(step)

    def wait(self, done):
        if not self.waiting:
            super().wait(done)
            return
        before, deadline = json.loads(self.kept), time.monotonic() + ANSWERING
        while time.monotonic() < deadline and self.process.poll() is None:
            now = journeys.parsed(self.saved())
            if now and self.rule.answered(before, now):
                return
            time.sleep(0.1)

    def take(self, number, step):
        super().take(number, step)
        self.allowed += step.get("saves") in self.rule.SENDS
        super().wait(lambda: len(self.model.posts) >= self.allowed)
        self.need(self.model.posts == self.rule.POSTS[:self.allowed] and not self.model.others,
                  f"The app sent something else than the {self.allowed} allowed: {self.model.posts} {self.model.others}")


JOURNEYS = {"traveler": (traveler, 16, lambda desk, end: traveler.told(end, desk.model), Quarters, ("first", "restart", ""))}


def main():
    with StandIn(hold=True) as model:
        Quarters.model = model
        journeys.main(JOURNEYS)


if __name__ == "__main__":
    main()
