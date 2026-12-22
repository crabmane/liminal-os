"""Use POOLNET and ride a train in the packaged Windows app with real keys.

The first argument is the packaged app's own executable. Any further arguments name the
journeys to run: poolnet, ride; with none named, both run, each on folders of its own. Run
only on a disposable Windows desktop, with LIMINAL_DISPOSABLE_DESKTOP=1: the keys are real,
and Windows gives them to whichever window has the keyboard. The app is started as shipped,
in a window; nothing names a script.

The keys are those of fixtures/packaged-poolnet.json and packaged-ride.json, the lists
packaged_poolnet_linux.py and packaged_ride_linux.py press on Linux, and what each journey
does is told there. Each has a first run and a second run on the same folders, which can do
its part only from what the first one saved.

The rules are the Linux runs' own, packaged_poolnet_expect.py and packaged_ride_expect.py.
Up to its first save the app must have written no profile. A step the fixture gives no
"saves" must leave the profile file byte for byte. A step that saves must change the named
part of the profile and nothing else, to exactly what the fixture says, with every clock
reading taken during this run, and by exactly one step: one session started or ended, one
boarding, cancellation or arrival. The first save creates the file, so there is nothing to
compare its other parts with. A ride's arrival is waited for with no key sent, and must be
saved by the app itself no sooner than twelve seconds after the boarding. Each start and
each close must leave the profile as it was, each close must end the app by itself with its
writer lease released, and the app's log must hold no error.

A cancellation has to be confirmed before its ride is due, so the three keys between a
boarding and its cancellation have twelve seconds between them. If the run is so slow that
they do not, the cancellation step fails and says how long it took; that would be a fault
of the runner's pace and not of the app.

The app, its two folders, its starts, its keys and its closing are packaged_work_windows.py's,
which this extends with these journeys' kind of step; how a key is pressed is
packaged_keys_windows.py's. A typed letter is that letter's own key and a typed space the
space bar. As there, nothing listens on the app's window: that the app received a key is
shown only by what it then saved, and here a waiting step cannot show that no key arrived.
Unlike the journeys there, no file beside the profile is looked for, as on Linux, and the
desktop's clock need not be on UTC: these rules read the device clock's own count of seconds.

The keyboard focus and the screen cannot be read from outside the app;
packaged_poolnet_source_smoke.py and packaged_ride_source_smoke.py check the same fixtures
on the source scene, where they can. No sound is played or listened for: the Play button is
never pressed. Windows x64 only. No pointer, screen reader, installer or signature is
exercised, and no person rides.

Pictures and what is printed at a failure are packaged_work_windows.py's, under the same
names: PACKAGED_WORK_SENT and PACKAGED_WORK_PICTURE.
"""
import json
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_keys_windows as base
import packaged_poolnet_expect as poolnet
import packaged_ride_expect as ride
import packaged_work_windows as journeys


def stroke(name):
    """One press of a key the rules name: a named key, with Shift where named, or one small letter."""
    return base.presses(name) if name.split("+")[-1] in base.KEYS else journeys.letter_key(name)


def whole(raw):
    """The whole profile; None where there is no file or it is caught half written."""
    if raw is None:
        return None
    try:
        found = json.loads(raw.decode("utf-8"))
    except ValueError:
        return None
    return found if isinstance(found, dict) else None


class Clocked(journeys.Desk):
    """A desk for a fixture that names, for each step, the watched part of the profile to be on disk
    after it, with the clock's readings left out."""
    still = 0.8  # How long a step that saves nothing is watched before the next key.

    def __init__(self, *args):
        super().__init__(*args)
        self.began = time.time()

    @staticmethod
    def presses(rule, step):
        return [stroke(name) for name in rule.keys(step)]

    def span(self):
        """The earliest and the latest reading the app's clock can have given in this run."""
        return self.began, time.time()

    def limit(self, _step):
        """How long a step that saves may take to do it."""
        return self.patience

    def pace(self):
        return ""

    def landed(self, _found):
        pass

    def matches(self, raw, step):
        """None when the file holds what the step should leave; otherwise what is wrong with it."""
        part = self.rule.watched(whole(raw))
        try:
            found = self.rule.shaped(part, *self.span())
        except AssertionError as problem:
            return str(problem)
        return None if found == self.rule.want(step) else f"found {part}"

    def take(self, number, step):
        self.at = f"run {self.starts}, step {number}, {step['name']}"
        self.send(step)
        watched = self.rule.watched
        if "saves" not in step:
            # Nothing may be saved by this step: the file stays as it was, or stays absent.
            time.sleep(self.still)
            now = self.settled()
            self.need(now == self.kept, f"The saved profile changed: {watched(whole(now))}")
            wrong = self.matches(self.kept, step)
            self.need(not wrong, f"The fixture expects {step['saved']} on disk here: {wrong}")
        else:
            now, deadline = self.saved(), time.monotonic() + self.limit(step)
            while time.monotonic() < deadline and self.process.poll() is None and (now in (None, self.kept) or self.matches(now, step)):
                time.sleep(0.2)
                now = self.saved()
            now = self.settled()
            wrong = "nothing was written" if now in (None, self.kept) else self.matches(now, step)
            self.need(not wrong, f"Did not save {step['saved']}: {str(wrong).rstrip('.')}.{self.pace()}")
            was, found = whole(self.kept), whole(now)
            if was is not None:
                changed = sorted(field for field in set(was) | set(found) if was.get(field) != found.get(field))
                self.need(self.rule.only(was, found, step["saves"]), f"Changed more than {step['saves']}: {changed}")
            self.need(self.rule.follows(watched(was), watched(found)), f"Not one step on from what was saved: {watched(was)} then {watched(found)}")
            self.kept, self.saves = now, self.saves + 1
            self.landed(found)
            self.shot(step["name"])
        self.alive()


class Sanctuary(Clocked):
    """POOLNET, whose sessions are saved in whole seconds."""

    def span(self):
        return int(self.began), int(time.time())


class Platform(Clocked):
    """The train, whose arrival is waited for and whose cancellation has to come before it."""
    boarded = None

    def limit(self, step):
        # A waiting step is given twice the ride.
        return 2 * self.rule.RIDE_SECONDS if "wait" in step else self.patience

    def landed(self, found):
        if found["multiverse"]["log"][-1]["name"] == "departed":
            self.boarded = time.monotonic()

    def pace(self):
        if self.boarded is None:
            return ""
        return f" This was {time.monotonic() - self.boarded:.1f} s after the last boarding, and a ride is due after {self.rule.RIDE_SECONDS:g} s."


def told_poolnet(_desk, end):
    part = poolnet.watched(end)
    return {"level": part["poolnet_audio"]["level"], "draft": part["poolnet_desk"]["draft"],
            "ended_sessions": len(part["poolnet"]["history"]), "session_running": bool(part["poolnet"]["active"]),
            "first_session_seconds": part["poolnet"]["history"][0]["elapsed_seconds"]}


def told_ride(_desk, end):
    travel = ride.watched(end)["multiverse"]
    rows = [row["name"] for row in travel["log"]]
    return {"boardings": rows.count("departed"), "cancellations": rows.count("cancelled"), "arrivals": rows.count("arrived"),
            "you": travel["visitors"]["you"]["world"]}


# Each journey: its rule and fixture, how many of its steps save, what its last line tells, its desk and its runs.
JOURNEYS = {"poolnet": (poolnet, 7, told_poolnet, Sanctuary, ("first", "restart")),
            "ride": (ride, 8, told_ride, Platform, ("first", "restart"))}


def main():
    # These rules read the device clock's count of seconds, so the desktop's zone does not matter.
    journeys.main(JOURNEYS, 0)


if __name__ == "__main__":
    main()
