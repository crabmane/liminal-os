"""Standalone historical Chosen diagnostic. Never opens a file or claims acceptance.

Only on explicitly dispatched disposable hosted Intel macOS. The Swift helper
captures one identified app window (never the display), reads bounded AX facts,
and guards every permitted nonfinal input on a fresh observation. No clipboard,
pointer, broad screenshots, settings changes, or final target selection/Return.
Stop at the first unsupported native seam; output fixed receipt categories only.
"""
import json
import os
from pathlib import Path
import platform
import re
import stat
import subprocess
import sys
import tempfile
import time

from packaged_chosen_expect import FILES, LONG

ARTIFACT_SHA = "1d4e525d0653321fcf84760b1132777c0c0277cca2af8ccb8189fa71812b8ebe"
HOST = {"GITHUB_ACTIONS": "true", "GITHUB_EVENT_NAME": "workflow_dispatch",
        "GITHUB_REPOSITORY": "crabmane/liminal-os", "RUNNER_ENVIRONMENT": "github-hosted",
        "RUNNER_OS": "macOS", "RUNNER_ARCH": "X64", "LIMINAL_DISPOSABLE_DESKTOP": "1",
        "LIMINAL_CHOSEN_DIAGNOSTIC": "1", "LIMINAL_CHOSEN_PACKAGE_SHA256": ARTIFACT_SHA}
REMARKS = frozenset(("host", "fixture", "package", "profile", "launch", "capture",
    "owner", "native-ax", "focus", "route", "modal", "field", "parent", "input",
    "deadline", "selection-proof-unavailable", "cleanup", "unexpected"))
FIELDS = frozenset(("window", "frame", "launch", "phase", "focus", "fieldExact",
                    "directoryExact", "nativeAX", "capture", "held", "owner"))
PHASES = {"initial", "directory", "review", "chooser", "goto", "unknown"}
FOCUS = {"dead-signal", "choose", "field", "list", "other"}
# No Arrow or final target Return in this first conservative diagnostic.
ACTIONS = {"f6", "tab", "route-return", "chooser-return", "cancel",
           "goto", "type-parent", "parent-return"}
PREFIX = (("open the World Directory", "F6", 1), ("to DEAD SIGNAL", "Tab", 6),
    ("open DEAD SIGNAL", "Return", 1), ("to the chooser", "Tab", 9),
    ("ask for a file", "Return", 1), ("cancel the chooser", "cancel", 0),
    ("ask for a file", "Return", 1))


class Blocked(Exception):
    def __init__(self, category):
        self.category = category if category in REMARKS else "unexpected"
        super().__init__(self.category)


def need(condition, category):
    if not condition:
        raise Blocked(category)


def authorized_host(env, system=None, machine=None):
    return (system or platform.system()) == "Darwin" and (machine or platform.machine()) == "x86_64" and all(
        env.get(key) == value for key, value in HOST.items())


def private_env(home):
    return {"HOME": str(home), "CFFIXED_USER_HOME": str(home), "TMPDIR": str(home / "tmp"),
            "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "LANG": "en_US.UTF-8", "TZ": "UTC"}


def signature(path, expected):
    # Fixtures and writer lease are actual bounded immutable regular files.
    try:
        if path.resolve(strict=True) != path:
            return None
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as fs:
            before = os.fstat(fs.fileno())
            if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_size != len(expected):
                return None
            if fs.read(len(expected) + 1) != expected:
                return None
            after, named = os.fstat(fs.fileno()), path.lstat()
            key = lambda st: (st.st_dev, st.st_ino, st.st_mode, st.st_size, st.st_nlink,
                              st.st_mtime_ns, st.st_ctime_ns)
            return key(before) if key(before) == key(after) == key(named) else None
    except (OSError, RuntimeError):
        return None


def directory_signature(path):
    try:
        st = path.lstat()
        if not stat.S_ISDIR(st.st_mode) or path.resolve(strict=True) != path:
            return None
        return (st.st_dev, st.st_ino, st.st_mode, st.st_mtime_ns, st.st_ctime_ns)
    except (OSError, RuntimeError):
        return None


class Fixture:
    def __init__(self, root):
        self.parent = root / "Files"
        self.parent.mkdir(mode=0o700)
        for name, content in FILES.items():
            with (self.parent / name).open("xb") as out:
                out.write(content.encode("utf-8"))
        need(set(FILES) == {"harbor.py", "letter.md", "HUGEDATA.txt", "gone.txt"}
             and len(FILES[LONG].encode("utf-8")) == 8193, "fixture")
        self.parent_identity = directory_signature(self.parent)
        self.identities = {name: signature(self.parent / name, text.encode("utf-8"))
                           for name, text in FILES.items()}
        self.check()

    def check(self):
        need(self.parent_identity is not None and directory_signature(self.parent) == self.parent_identity
             and set(p.name for p in self.parent.iterdir()) == set(FILES), "fixture")
        for name, value in FILES.items():
            need(self.identities[name] is not None and
                 signature(self.parent / name, value.encode("utf-8")) == self.identities[name], "fixture")
        return str(self.parent) + "/"


class Profile:
    def __init__(self, home):
        self.home = home
        self.lease = None

    def check(self):
        # Only the isolated own HOME; no existing profile may be written.
        need(not list(self.home.rglob("colony-v1.json")), "profile")
        leases = list(self.home.rglob("colony-v1.json.writer/owner"))
        need(len(leases) == 1, "profile")
        path = leases[0]
        try:
            with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
                actual = stream.read(49)
        except OSError:
            raise Blocked("profile")
        need(re.fullmatch(rb"[0-9a-f]{48}", actual) is not None, "profile")
        info = signature(path, actual)
        need(info is not None, "profile")
        binding = (path, info, actual)
        if self.lease is None:
            self.lease = binding
        need(binding == self.lease, "profile")


def validated(value):
    need(type(value) is dict and set(value) == FIELDS, "capture")
    need(type(value["window"]) is int and 0 < value["window"] <= 2**32 - 1, "owner")
    frame = value["frame"]
    need(type(frame) is list and len(frame) == 4 and all(type(n) is int and -32768 <= n <= 32768 for n in frame)
         and 200 <= frame[2] <= 4096 and 200 <= frame[3] <= 4096, "owner")
    need(type(value["launch"]) is int and 0 < value["launch"] < 2**53, "owner")
    need(type(value["phase"]) is str and type(value["focus"]) is str and value["phase"] in PHASES and value["focus"] in FOCUS, "native-ax")
    for name in ("fieldExact", "directoryExact", "nativeAX", "capture", "held", "owner"):
        need(type(value[name]) is bool, "capture")
    need(value["owner"] and not value["held"], "owner")
    need(value["capture"], "capture")
    need(value["nativeAX"], "native-ax")
    return (value["window"], tuple(frame), value["launch"])


class Controller:
    def __init__(self, bridge, fixture, profile, deadline):
        self.bridge, self.fixture, self.profile, self.deadline = bridge, fixture, profile, deadline
        self.identity = None
        self.stage = "initial-observation"

    def guard(self):
        need(time.monotonic() < self.deadline and self.bridge.alive(), "deadline")
        self.fixture.check()
        self.profile.check()

    def observe(self, phase, focus=None, exact=None):
        self.guard()
        value = self.bridge.observe()
        self.guard()
        identity = validated(value)
        if self.identity is None:
            self.identity = identity
        need(identity == self.identity, "owner")
        need(value["phase"] == phase, "modal" if phase in ("chooser", "goto") else "route")
        if focus is not None:
            need(value["focus"] == focus, "focus")
        if exact is not None:
            need(value[exact], "field" if exact == "fieldExact" else "parent")
        return value

    def send(self, action, phase, focus=None, exact=None):
        need(action in ACTIONS, "input")
        self.stage = action
        self.observe(phase, focus, exact)
        # Native helper re-observes exact owner/geometry/phase/focus immediately
        # before posting one event to this own PID, not a global key stream.
        need(self.bridge.send(action, self.identity, phase, focus, exact), "input")
        self.guard()

    def run(self):
        self.send("f6", "initial")
        for _ in range(6):
            self.send("tab", "directory")
        self.send("route-return", "directory", "dead-signal")
        for _ in range(9):
            self.send("tab", "review")
        self.send("chooser-return", "review", "choose")
        self.send("cancel", "chooser")
        self.send("chooser-return", "review", "choose")
        self.send("goto", "chooser")
        self.send("type-parent", "goto", "field")
        self.send("parent-return", "goto", "field", "fieldExact")
        self.stage = "parent-observation"
        self.observe("chooser", "list", "directoryExact")
        # No reliable independently verified AX adjacent-row / same-frame blue
        # glyph correspondence is available for this observer yet. Do not
        # infer it from the parent input, generic folder title, or OCR alone.
        raise Blocked("selection-proof-unavailable")


def verify_prefix():
    fixture = Path(__file__).with_name("fixtures") / "packaged-chosen.json"
    rows = json.loads(fixture.read_text(encoding="utf-8"))["first"][:7]
    need(tuple((r["name"], r["key"], r["times"]) for r in rows) == PREFIX
         and not any(set(r) & {"saves", "file", "removes"} for r in rows)
         and tuple(r.get("asks") for r in rows if "asks" in r) == ("DEAD SIGNAL", "DEAD SIGNAL"), "fixture")


class NativeBridge:
    def __init__(self, helper, proc, fixture, env):
        self.helper, self.proc, self.fixture, self.env = helper, proc, fixture, env

    def alive(self):
        return self.proc.poll() is None

    def call(self, action, args):
        try:
            result = subprocess.run([str(self.helper), str(self.proc.pid), self.fixture.check(), str(self.proc.args[0]), action, *args],
                                    env=self.env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    timeout=20, check=False)
            need(result.returncode == 0 and 0 < len(result.stdout) < 4096, "capture" if action == "observe" else "input")
            value = json.loads(result.stdout)
            if type(value) is dict and set(value) == {"blocked"}:
                raise Blocked(value["blocked"] if isinstance(value["blocked"], str) else "unexpected")
            if action == "observe":
                need(type(value) is dict, "capture")
                return value
            need(value == {"sent": True}, "input")
            return True
        except (OSError, subprocess.TimeoutExpired, ValueError):
            raise Blocked("capture" if action == "observe" else "input")

    def observe(self):
        return self.call("observe", [])

    def send(self, action, identity, phase, focus, exact):
        return self.call(action, [str(identity[0]), ",".join(map(str, identity[1])), str(identity[2]), phase,
                                  focus or "-", exact or "-"])


def cleanup(proc):
    if proc is None or proc.poll() is not None:
        return
    # Only the child we actually spawned, never a discovered PID.
    try:
        proc.terminate()
        proc.wait(timeout=8)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)


def main():
    proc = None
    controller = None
    result = "unexpected"
    try:
        need(authorized_host(os.environ), "host")
        verify_prefix()
        need(len(sys.argv) == 3, "package")
        app, helper = (Path(p).resolve(strict=True) for p in sys.argv[1:])
        runner_temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
        need(app.is_file() and helper.is_file() and app.is_relative_to(runner_temp)
             and helper.is_relative_to(runner_temp) and app.parent.name == "MacOS"
             and app.parent.parent.name == "Contents" and app.parent.parent.parent.suffix == ".app", "package")
        with tempfile.TemporaryDirectory(prefix="liminal-chosen-observer-", dir=runner_temp) as raw:
            root = Path(raw).resolve()
            home = root / "home"
            home.mkdir(mode=0o700)
            (home / "tmp").mkdir(mode=0o700)
            env = private_env(home)
            fixture = Fixture(root)
            try:
                proc = subprocess.Popen([str(app), "--audio-driver", "Dummy"], env=env,
                                        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                profile = Profile(home)
                # One startup draw wait; no input/relaunch/focus forcing.
                time.sleep(6)
                controller = Controller(NativeBridge(helper, proc, fixture, env), fixture, profile,
                                        time.monotonic() + 8 * 60)
                controller.run()
            finally:
                cleanup(proc)
                proc = None
    except Blocked as exc:
        result = exc.category
    except Exception:
        # No traceback, path, OCR, AX value or process output is reported.
        result = "unexpected"
    finally:
        if proc is not None:
            try:
                cleanup(proc)
            except (OSError, subprocess.SubprocessError):
                result = "cleanup"
    print("LIMINAL_CHOSEN_DIAGNOSTIC blocked:" + result + " stage=" + (controller.stage if controller else "setup"))
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
