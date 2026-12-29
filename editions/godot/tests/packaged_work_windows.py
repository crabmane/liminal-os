"""Carry the work, SOMNIA, AFTERHOURS, crew and staff journeys through the packaged Windows app with real keys.

The first argument is the packaged app's own executable. Any further arguments name the
journeys to run: work, somnia, afterhours, crew, staff; with none named, all five run, each on a data
folder of its own. Run only on a disposable Windows desktop whose clock is set to UTC, with
LIMINAL_DISPOSABLE_DESKTOP=1: the keys are real, and Windows gives them to whichever window
has the keyboard. The app is started as shipped, in a window; nothing names a script.

The keys are those of fixtures/packaged-work.json, packaged-somnia.json,
packaged-afterhours.json, packaged-crew.json and packaged-staff.json, the lists
packaged_work_linux.py, packaged_somnia_linux.py, packaged_afterhours_linux.py,
packaged_crew_linux.py and packaged_staff_linux.py press on
Linux, and what each journey does is told there. Each
has a first run, a second run that can only do its part from what the first one saved, and a
third run that is opened and closed with no key.

After every step the whole saved profile must be what the journey's own rule works out
(packaged_work_expect.py, packaged_somnia_expect.py, packaged_afterhours_expect.py,
packaged_crew_expect.py, packaged_staff_expect.py), so a
step may change its own part and nothing else, and a step that saves nothing must leave the
file byte for byte. The work journey's report must be one file with exactly the expected
text. Each start and each close must leave the profile as it was, each close must end the
app by itself with its writer lease released, and the app's log must hold no error. The
staff journey's last step sends no key: the app must save a ride's arrival by itself, and
is given twice the ride to do it. Here a waiting step cannot show that no key arrived.

The app is given one folder for its data (APPDATA) and another for caches (LOCALAPPDATA).
In the first, no file may appear beside the profile but that report, by the rule the Linux
runs use. The second is the engine's and the graphics driver's: what they keep there is not
read, only named in the last line, and neither a profile nor a report may be in it.

The app saves its profile by writing a second file and renaming it over the first. On
Windows an ordinary open handle on the first file can make that rename fail, so the profile
is read through a handle that shares reading, writing and deleting. A read can also fall
between the old file going and the new one arriving, so a profile found missing is read
again, for up to two seconds, before that is believed.

The app writes some of its times as the desktop's local time with no zone, and the rules
read them as UTC, so a desktop on another clock is refused before anything starts.

How a key is pressed is packaged_keys_windows.py's: each key name is one Windows virtual
key, pressed and released through SendInput, with Shift held around it where the fixture
says shift+; here a typed letter is that letter's own key. Before every press one of the
app's windows must have the keyboard, and Shift, Control, Alt and the Windows keys must all
be up; after a step's presses one of the app's windows must still have the keyboard. A step
that cannot meet that fails as "not sent as named", a fault of the rehearsal and not of the
app. Unlike the Linux runs, nothing here listens on the app's window: that the app received
a key is shown only by what it then saved. The window is asked to close with WM_CLOSE, the
message its close button leads to.

The keyboard focus and the screen cannot be read from outside the app; the five
*_source_smoke.py files check the same fixtures on the source scene, where they can.
Windows x64 only. No pointer, model, screen reader, installer or signature is exercised.

When LIMINAL_KEYS_SHOTS names a folder, a picture of the screen is kept there after each
saving step and at a failure, for a person reading the run; while a ride is under way none is. The test does not look at the
pictures. When a step fails, the last steps' keys are printed as PACKAGED_WORK_SENT lines
and one picture of the screen at that moment is printed small, as base64 lines marked
PACKAGED_WORK_PICTURE, so the failure can be read from the job log alone.
"""
import base64
import ctypes
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_afterhours_expect as afterhours
import packaged_crew_expect as crew
import packaged_keys_windows as base
import packaged_somnia_expect as somnia
import packaged_staff_expect as staff
import packaged_work_expect as work

SHOTS = os.environ.get("LIMINAL_KEYS_SHOTS", "")
ROOT = "Godot"  # The engine's own folder under APPDATA.
LETTERS = "abcdefghijklmnopqrstuvwxyz"
NOT_SENT = "Not sent as named, a fault of the rehearsal and not of the app: "


def letter_key(letter):
    """One small letter as its own key, pressed and released. A letter's virtual key is its capital's code."""
    if len(letter) != 1 or letter not in LETTERS:
        raise ValueError(f"The Windows rehearsal types small letters only, one press each: {letter!r}")
    return [(ord(letter) - 32, False), (ord(letter) - 32, True)]


def strokes(step):
    """The step's presses in order, each as (virtual key, released) pairs in the order sent; none for a step that sends no key."""
    if "wait" in step or "late" in step:
        return []
    if step["key"] != "type":
        return [base.presses(step["key"])] * step["times"]
    text = step["text"]
    if len(text) != step["times"]:
        raise ValueError(f"The Windows rehearsal types small letters only, one press each: {step}")
    return [letter_key(letter) for letter in text]


def named(step):
    """A step's keys in a few words, for a message."""
    if "wait" in step:
        return f"no key, waiting for the {step['wait']}"
    if "type" in step or step["key"] == "type":
        return f"typed {step.get('type', step.get('text'))!r}"
    return f"{step['times']} x {step['key']}"


def told_work(desk, _end):
    assert desk.reported, "No report was saved."
    return {"reports": 1}


def told_somnia(_desk, end):
    board, plan = end["workbench"], end["somnia"]
    assert [task["state"] for task in board["tasks"]] == ["done", "done"] and plan["assignments"] == {}, (board, plan)
    return {"seed": plan["seed"], "tasks": len(board["tasks"]), "finished": 2}


def told_afterhours(_desk, end):
    board, ledger = end["workbench"], end["afterhours"]
    row = ledger["handoffs"]["1"]
    assert [task["state"] for task in board["tasks"]] == ["done", "done"], board
    assert (row["source"], row["state"], row["followup"]) == ("creative", "received", 2) and ledger["links"] == [1, 2], ledger
    assert ledger["assignments"] == {"June": "creative"}, ledger
    return {"handoff": "creative to engineering", "tasks": len(board["tasks"]), "finished": 2}


def told_crew(_desk, end):
    return crew.told(end)


def told_staff(_desk, end):
    return staff.told(end)


# Each journey: its rule and fixture, how many of its steps save, and what its last line tells.
# packaged_clock_windows.py adds two more things to its own: the desk that takes its steps, and its runs.
JOURNEYS = {"work": (work, 8, told_work), "somnia": (somnia, 8, told_somnia), "afterhours": (afterhours, 10, told_afterhours),
            "crew": (crew, 12, told_crew)}


def refusal(system, switch, arguments, offset, table=None):
    """Why this run may not start, or None. Real keys go to whatever has the keyboard, so the desktop must be named disposable."""
    words, table = arguments[1:], table or JOURNEYS
    if (system != "nt" or switch != "1" or not arguments or not Path(arguments[0]).is_file()
            or any(word not in table for word in words) or len(set(words)) != len(words)):
        return ("Run on a disposable Windows desktop: set LIMINAL_DISPOSABLE_DESKTOP=1, give the packaged app's executable, "
                "and after it any of: " + " ".join(table) + ".")
    if offset:
        return ("Set the disposable desktop's clock to UTC. The app writes some of its times as the desktop's local time, "
                "and the expected profile reads them as UTC.")
    return None


class Windows:
    """The desktop the app runs on: its windows, its keyboard, its screen and its files, through packaged_keys_windows.py."""

    def prepare(self):
        base.user32.SetProcessDPIAware()
        # The app draws on the same few processors and can leave the rehearsal waiting for seconds, and a ride does not
        # wait for it. This raises the rehearsal alone (ABOVE_NORMAL_PRIORITY_CLASS); the app runs as anybody's would.
        base.SetPriorityClass(base.GetCurrentProcess(), 0x8000)

    def launch(self, app, env, log):
        with log.open("ab") as out:
            return subprocess.Popen([app, "--audio-driver", "Dummy"], env=env, cwd=str(Path(app).parent), stdout=out, stderr=subprocess.STDOUT)

    def window(self, process):
        found = [handle for handle, text in base.windows_of(process.pid) if base.TITLE in text]
        return found[0] if found else None

    def with_app(self, process):
        """Whether the keyboard is with one of the app's own windows."""
        front = base.GetForegroundWindow()
        if not front:
            return False
        owner = base.wintypes.DWORD()
        base.GetWindowThreadProcessId(front, ctypes.byref(owner))
        return owner.value == process.pid

    def bring(self, window, nudge):
        if nudge:
            # Windows lets a process take the foreground right after its own key press.
            base.send([(base.MODIFIERS["Alt"], False), (base.MODIFIERS["Alt"], True)])
        base.SetForegroundWindow(window)

    def front(self):
        return base.window_text(base.GetForegroundWindow())

    def held(self):
        return base.held_now()

    def press(self, events):
        return base.send(events)

    def ask_to_close(self, window):
        return bool(base.PostMessageW(window, 0x0010, 0, 0))  # WM_CLOSE

    def read(self, path):
        return base.read_shared(path)

    def screen(self):
        return base.screen()


def parsed(raw):
    """The profile for a message: empty where there is no file or it cannot be read as one."""
    try:
        found = json.loads(raw or b"{}")
    except ValueError:
        return {}
    return found if isinstance(found, dict) else {}


class Desk:
    """One pair of folders and the packaged app started on them, one start at a time, held to one journey's rule."""
    gap = 0.12  # Between presses.
    quiet = 0.4  # How long a step that saves nothing is watched before the next key.
    patience = 15  # How long a step that saves may take to do it.
    settle = base.SETTLE
    opening = 60
    closing = 30
    turn = 0.2  # How long the window is given to take the keyboard, up to 25 times.
    absent = 2  # How long a missing profile is read again.
    kind = work.REPORT  # What a journey with another report changes.
    system = "WINDOWS"  # For the last line; packaged_journeys_macos.py has a desk of its own.

    def __init__(self, app, folder, word, rule, desktop):
        self.app, self.word, self.rule, self.desktop = app, word, rule, desktop
        self.home, self.log = folder / "home", folder / "app.log"
        self.data, self.cache, self.env = self.folders()
        self.data.mkdir(parents=True)
        self.cache.mkdir(parents=True)
        self.process = self.window = None
        self.starts = self.shots = self.keys = self.saves = 0
        self.at = ""  # The run and the step, for a message.
        self.kept = None  # The profile's bytes after the last step; None while there is no file.
        self.reported = False
        self.sent = []

    def folders(self):
        """Where the app keeps its data, where its caches go, and the environment that makes it so."""
        data, cache = self.home / "data", self.home / "cache"
        return data, cache, dict(os.environ, APPDATA=str(data), LOCALAPPDATA=str(cache))

    @staticmethod
    def presses(_rule, step):
        """The step's presses; a desk for another kind of fixture names them its own way."""
        return strokes(step)

    def saved(self):
        files = list(self.data.rglob(work.PROFILE))
        assert len(files) <= 1, files
        return self.desktop.read(files[0]) if files else None

    def settled(self):
        """The profile's bytes once a save is over: a missing file is read again before that is believed."""
        found, deadline = self.saved(), time.monotonic() + self.absent
        while found is None and self.kept is not None and time.monotonic() < deadline:
            time.sleep(0.05)
            found = self.saved()
        return found

    def leased(self):
        return any(path.parent.name == work.PROFILE + ".writer" for path in self.data.rglob("owner"))

    def report_saved(self):
        return any(self.data.rglob(self.kind.split("/")[1]))

    def listing(self):
        return sorted(str(path.relative_to(self.home)) for path in self.home.rglob("*"))

    def logged(self):
        # A windowed build may keep its output out of the redirected file; its own log then has it.
        text = ""
        for path in [self.log, *sorted(self.home.rglob("godot.log"))]:
            try:
                text += path.read_text(encoding="utf-8", errors="replace")
            except OSError:
                pass
        return text

    def riding(self):
        """Whether somebody's ride was under way at the last save. The app ends a ride twelve seconds after it began."""
        visitors = parsed(self.kept).get("multiverse", {}).get("visitors", {})
        return any(visitor.get("ride") for visitor in visitors.values())

    def shot(self, name):
        # A picture can take seconds on a busy desktop, and nobody presses a key meanwhile: none while a ride is under way.
        seen = self.desktop.screen() if SHOTS and (name == "failed" or not self.riding()) else None
        if seen:
            self.shots += 1
            slug = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
            (Path(SHOTS) / f"{self.word}-{self.shots:02d}-{slug}.png").write_bytes(base.png(*base.rgb(seen[2], seen[0], seen[1]), packing=1))

    def picture(self):
        # The screen now, small and in few colors, as text in the log.
        seen = self.desktop.screen()
        if not seen:
            print(f"PACKAGED_WORK_PICTURE {self.word}-failed.png unavailable")
            return
        small = base.png(*base.rgb(seen[2], seen[0], seen[1], every=max(1, -(-seen[0] // 640)), coarse=True))
        text = base64.b64encode(small).decode("ascii")
        for index in range(0, len(text), 3000):
            print(f"PACKAGED_WORK_PICTURE {self.word}-failed.png {index // 3000:04d} {text[index:index + 3000]}")

    def need(self, good, message):
        if good:
            return
        self.shot("failed")
        for line in self.sent[-15:]:
            print(f"PACKAGED_WORK_SENT {self.word}, {line}")
        self.picture()
        sys.stdout.flush()
        code, log = self.process.poll() if self.process else None, self.logged()
        # Only the log's end is told, so an error before it is named here.
        errors = "\nThe app's log has a line with ERROR:" if "ERROR:" in log else ""
        raise AssertionError(f"{self.word}, {self.at}: {message}\nexit code {code} (None: still running); keyboard is with "
                             f"{self.desktop.front()!r}; held: {self.desktop.held()}\n{self.listing()}\n{log[-3000:]}{errors}")

    def alive(self):
        self.need(self.process.poll() is None, "The app ended by itself.")

    def checked(self, check, *args):
        """What `check` returns. Whatever it finds wrong is told with the step, the log and a picture."""
        try:
            return check(*args)
        except (AssertionError, LookupError, OSError, TypeError, ValueError) as wrong:
            self.need(False, f"{type(wrong).__name__}: {wrong}\nchanged since the last step: {work.differences(parsed(self.kept), parsed(self.saved()))}")

    def report(self):
        """The text a saved report must have now; None for the one packaged_work_expect.py works out."""
        return None

    def beside(self, when):
        self.checked(work.check_beside, self.data, self.reported, when, ROOT, self.report(), self.kind)
        stray = sorted(str(path.relative_to(self.cache)) for path in self.cache.rglob("*") if path.name in (work.PROFILE, self.kind.split("/")[1]))
        self.need(not stray, f"{when}: the app's own files are in the folder for caches: {stray}")

    def forward(self):
        """Give the keyboard to the app's window, unless one of the app's windows has it."""
        for attempt in range(25):
            if self.desktop.with_app(self.process):
                return
            self.desktop.bring(self.window, attempt > 0)
            time.sleep(self.turn)
        self.need(False, NOT_SENT + "the app's window did not take the keyboard.")

    def launched(self):
        """Start the app and wait for its window and its lease; the window stays None where one of them does not come."""
        self.process = self.desktop.launch(self.app, self.env, self.log)
        self.window, deadline = None, time.monotonic() + self.opening
        while not self.window and time.monotonic() < deadline and self.process.poll() is None:
            time.sleep(0.2)
            window = self.desktop.window(self.process)
            # The lease is under the folder made for this run, so the app is keeping its data there.
            self.window = window if window and self.leased() else None

    def start(self):
        self.starts += 1
        self.at = f"run {self.starts}, starting"
        self.launched()
        self.need(self.window, "The packaged app showed no window or took no writer lease in the run's folder. "
                  f"Lease: {bool(self.leased())}. The desktop said: {getattr(self.desktop, 'why', '')!r}.")
        self.forward()
        time.sleep(self.settle)
        self.alive()
        self.need(self.settled() == self.kept, "Starting the app changed the saved profile.")

    def send(self, step):
        for events in self.presses(self.rule, step):
            self.alive()
            self.forward()
            held = self.desktop.held()
            self.need(not held, NOT_SENT + f"held on this desktop before the press: {held}.")
            self.need(self.desktop.press(events), NOT_SENT + "Windows refused the key.")
            self.keys += 1
            time.sleep(self.gap)
        self.sent.append(f"run {self.starts}, {step['name']}: {named(step)}; keyboard then with {self.desktop.front()!r}")
        self.need(self.kept_keyboard(), NOT_SENT + "the keyboard left the app's windows.")
        self.alive()

    def kept_keyboard(self):
        """Whether one of the app's windows has the keyboard after a step's keys; a desk whose app opens another window may wait for it."""
        return self.desktop.with_app(self.process)

    def take(self, number, step):
        self.at = f"run {self.starts}, step {number}, {step['name']}"
        since = time.time()
        self.send(step)
        if "saves" in step:
            self.wait(lambda: self.saved() not in (None, self.kept))
        elif "reports" in step:
            self.wait(self.report_saved)
        time.sleep(self.quiet)
        now = self.settled()
        before = None if self.kept is None else json.loads(self.kept)
        if "saves" in step:
            self.need(now is not None and now != self.kept, "Nothing was saved.")
            found = self.checked(json.loads, now)
            after = (self.desktop.after_for(self.word, self.rule)
                     if hasattr(self.desktop, "after_for") else self.rule.after)
            want = self.checked(after, step["saves"], before, found, since)
            self.need(found == want, f"Something else was saved: {work.differences(want, found)}")
            self.kept, self.saves = now, self.saves + 1
            self.shot(step["name"])
        self.need(now == self.kept, f"The saved profile changed: {work.differences(before or {}, parsed(now))}")
        self.reported = self.reported or "reports" in step
        self.beside("after the step")
        self.alive()

    def wait(self, done):
        deadline = time.monotonic() + self.patience
        while not done() and self.process.poll() is None and time.monotonic() < deadline:
            time.sleep(0.1)

    def ended(self, seconds):
        """The code the app, asked to close, ended with in so many seconds; None where it is still running."""
        try:
            return self.process.wait(timeout=seconds)
        except subprocess.TimeoutExpired:
            return None

    def close(self):
        """Ask the window to close, as its close button would; the app must end by itself."""
        self.at = f"run {self.starts}, closing"
        self.alive()
        self.need(self.desktop.ask_to_close(self.window), "The close request could not be sent.")
        code = self.ended(self.closing)
        self.need(code == 0, f"The app did not exit cleanly after its window was asked to close: {code}")
        self.need(not self.leased(), "The closed app left its writer lease.")
        self.need(self.saved() == self.kept, "Closing the app changed the saved profile.")

    def run(self, steps):
        try:
            self.start()
            for number, step in enumerate(steps, 1):
                self.take(number, step)
            self.close()
            self.beside("after closing")
        finally:
            if self.process and self.process.poll() is None:
                self.process.kill()
                self.process.wait(timeout=30)


class Office(Desk):
    """The staff journey's desk. Its last step sends no key: the app saves a ride's arrival by itself, and is given twice the ride to do it."""

    def take(self, number, step):
        self.patience = 2 * self.rule.RIDE_SECONDS if "wait" in step else Desk.patience
        super().take(number, step)


JOURNEYS["staff"] = (staff, 14, told_staff, Office, ("first", "restart", ""))


def carry(app, word, desktop, table=None):
    """One journey from an empty pair of folders to its last line."""
    rule, saves, told, *own = (table or JOURNEYS)[word]
    # Unless the journey says otherwise: this file's desk, and a third run that is closed with no key.
    kind, parts = own or (Desk, ("first", "restart", ""))
    tmp = tempfile.mkdtemp(prefix=f"liminal-packaged-{word}-")
    try:
        desk = kind(app, Path(tmp), word, rule, desktop)
        for part in parts:
            desk.run(rule.FIXTURE[part] if part else [])
        text = desk.logged()
        assert "ERROR:" not in text, f"{word}: the app reported errors: {text[-3000:]}"
        assert desk.saves == saves == sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part]), desk.saves
        line = {"keys": desk.keys, "saves": desk.saves, "starts": desk.starts, **told(desk, json.loads(desk.kept)),
                "caches": sorted(path.name for path in desk.cache.iterdir())}
    finally:
        # The app has ended. Windows may hold a file a moment longer, so the folder gets a few tries.
        for _ in range(75):
            shutil.rmtree(tmp, ignore_errors=True)
            if not Path(tmp).exists():
                break
            time.sleep(0.2)
    assert not Path(tmp).exists(), f"{word}: the run's folder could not be removed: {sorted(str(path) for path in Path(tmp).rglob('*'))[:20]}"
    print(f"GODOT_PACKAGED_{word.upper()}_{desk.system}_OK " + json.dumps(line))
    sys.stdout.flush()
    return line


def main(table=None, offset=None):
    """Run the named journeys of a table, this file's unless another is given. `offset` is the desktop
    clock's distance from UTC in seconds, read from the desktop unless the caller's journeys do not mind it."""
    table = table or JOURNEYS
    stopped = refusal(os.name, os.environ.get("LIMINAL_DISPOSABLE_DESKTOP"), sys.argv[1:],
                      time.localtime().tm_gmtoff if offset is None else offset, table)
    if stopped:
        raise SystemExit(stopped)
    # Step names and window titles are not all ASCII, and a Windows console may not be able to say them.
    sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    words = sys.argv[2:] or list(table)
    for word in words:
        rule, _saves, _told, *own = table[word]
        for part in ("first", "restart"):
            for step in rule.FIXTURE[part]:
                (own[0] if own else Desk).presses(rule, step)  # A key this run cannot press stops it before the app starts.
    desktop = Windows()
    desktop.prepare()
    if SHOTS:
        Path(SHOTS).mkdir(parents=True, exist_ok=True)
    app = str(Path(sys.argv[1]).resolve())
    for word in words:
        carry(app, word, desktop, table)


if __name__ == "__main__":
    main()
