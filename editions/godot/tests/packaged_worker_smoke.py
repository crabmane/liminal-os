"""Run one approved task with a packaged app and no window.

The argument is a packaged app's own executable, started as shipped with `--headless` and the
worker's arguments, in a data folder made for the run. The profile is written here: a made
traveler, one queued task and the approval for it, signed as packaged_traveler_expect.py works
out. packaged_traveler_linux.py holds the approval that real keys save to the same rule. The
model is model_stand_in.py on this machine, which is no model.

The worker must send the approved request once, byte for byte, save the answer and end; the
profile must then be what the same task leaves when it is run from the window, and nothing
else may have changed. Started again it has nothing to do. It must send nothing and say so
when the app is open, when the approval is too old, not yet due or was signed before the
traveler's permission changed, when dispatch is paused, and when its arguments are not
understood. An old approval and a changed one are used up; one that is not due is kept, and
with --wait-until-due it is then waited for. While it waits for an answer a second process
can stop it, and the task is then cancelled and not sent again. The line that the app shows for
starting the worker, which it also gives when it does not understand its arguments, is
entered in the system's own shell, for an approval that is too old. The profile holds a ride that is over, which the desktop would settle and the
worker must leave alone.

No live model, window, key, installer or signature is exercised.
"""
import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import COUNTS, StandIn, reply
import packaged_traveler_expect as rule
import packaged_work_expect as work

WHO = "crew-" + "0123456789abcdef" * 2
EPOCH = "0a" * 16
PROMPT = rule.PROMPTS[2]
SENT = ("/api/chat", [], rule.body(PROMPT))
STEP = 60  # Seconds one step may take.


def approved(age=0.0, delay=0):
    """A profile with one queued task and the approval for it, `age` seconds old."""
    at = time.time() - age
    request = rule.sha(f"{WHO}\n1\n" + rule.sha(rule.URL + "\n" + SENT[2].decode()))
    boarded = int(at) - 300  # A ride that is over: the desktop would save its arrival, and the worker is not the desktop.
    ride = {"to": "eternal-transit", "started": boarded, "arrives": boarded + 12}
    return {**copy.deepcopy(work.EMPTY), "notes": {"Kept": "Not the worker's."}, "kept_field": {"on": True},
            "multiverse": {"schema": 1, "sites": {}, "log": [{"rider": "you", "name": "departed", "world": "mall", "at": boarded}],
                           "visitors": {rider: {"world": "mall", "ride": ride if rider == "you" else {}} for rider in ("you", "june", "kit", "moss", WHO)}},
            "custom_crew": {"version": 1, "members": [{"id": WHO, "name": rule.NAME}]},
            "agent_policy": {"audit": [], "rules": {WHO: {**{key: key in ("local_model", "local_worker") for key in rule.CONTROLS}, "worker_epoch": EPOCH}}},
            "workbench": {"next": 2, "paused": False, "events": [], "tasks": [
                {"id": 1, "title": "tide", "crew": WHO, "recipe": "local_model", "note": "", "after": 0, "memory_ref": {}, "state": "queued", "result": {}}]},
            "worker_handoff": {"version": 2, "id": 1, "provider": "ollama", "model": rule.MODEL, "prompt": PROMPT, "at": at, "not_before": at + delay,
                               "expires": at + 600, "task_proof": rule.digest([1, "tide", "local_model", WHO, "", 0, ""]),
                               "request_proof": rule.sha("local-worker-v1\n" + EPOCH + "\n" + request)}}


class Folder:
    """The data folder, and the packaged app started on it without a window."""

    def __init__(self, app, home):
        self.app, self.home, self.profile, self.starts = app, home, None, 0
        home.mkdir()
        self.env = dict(os.environ, **{key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "APPDATA",
                                                                  "LOCALAPPDATA", "HOME", "CFFIXED_USER_HOME")})

    def start(self, *args):
        # A log of its own for every start: two of them may run at once, and the output may not reach the pipe.
        self.starts += 1
        self.log = self.home.with_name(f"start-{self.starts}.log")
        return subprocess.Popen([self.app, "--headless", "--log-file", str(self.log), "--", *args], env=self.env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                encoding="utf-8", errors="replace")

    def end(self, process, code, log=None):
        """Wait for a start to end with `code`. Returns the one line it said."""
        try:
            said, _none = process.communicate(timeout=STEP)
        except subprocess.TimeoutExpired:
            process.kill()
            raise AssertionError(f"{process.args[1:]} did not end in {STEP} s: {process.communicate()[0]}") from None
        lines = [line for line in said.splitlines() if line.startswith("{")]
        if not lines:  # Where the app's output does not reach a pipe, its own log has it.
            said = (log or self.log).read_text(encoding="utf-8", errors="replace")
            lines = [line for line in said.splitlines() if line.startswith("{")]
        assert process.returncode == code and lines and "ERROR" not in said, f"{process.args[1:]} ended with {process.returncode}: {said}"
        return json.loads(lines[-1])

    def run(self, code, *args):
        return self.end(self.start(*args), code)

    def write(self, value):
        self.profile.write_text(json.dumps(value), encoding="utf-8")
        return value

    def read(self):
        assert not self.lease().exists(), "The worker left its lease."
        return json.loads(self.profile.read_bytes())

    def lease(self):
        return self.profile.with_name(work.PROFILE + ".writer")


def shell(app, line):
    """The folder a person stands in to enter the app's line, and their shell given that line."""
    app = Path(app)
    bundle = next((path for path in app.parents if path.suffix == ".app"), app)
    return bundle.parent, ["powershell", "-NoProfile", "-Command", line] if os.name == "nt" else ["sh", "-c", line]


def until(done, what):
    deadline = time.monotonic() + STEP
    while not done():
        assert time.monotonic() < deadline, f"Waited {STEP} s in vain: {what}"
        time.sleep(0.05)


def finished(before, found, state, result, actions):
    """The whole profile once the approved task has ended. Only times and the day are taken as found."""
    want = copy.deepcopy(before)
    want["worker_handoff"] = {}
    want["workbench"]["tasks"][0].update(state=state, result=result)
    want["workbench"]["events"] = [{"action": action, "id": 1, "time": row["time"]} for action, row in zip(actions, found["workbench"]["events"])]
    day, = found["model_usage"]["days"]
    counted = {"attempts": 1, "reported": 1, **COUNTS} if state == "done" else {"attempts": 1, "reported": 0, "input": 0, "output": 0}
    want["model_usage"] = {"caps": {}, "days": {day: {"ollama": counted}}}
    assert found == want, work.differences(want, found)


def main():
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Give the packaged app's executable.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-worker-") as tmp, StandIn(hold=True) as model:
        folder = Folder(str(Path(sys.argv[1]).resolve()), Path(tmp) / "home")

        def refused(code, *args, says):
            before, sent = folder.profile.read_bytes() if folder.profile and folder.profile.exists() else None, len(model.posts)
            said = folder.run(code, *args)
            assert said["ok"] is False and says in said["error"], said
            assert len(model.posts) == sent, "A refused start sent a request."
            return before

        # No profile yet: nothing to do, and none is written.
        refused(1, "--worker-once", says="No approved worker job")
        base, = (path for path in folder.home.rglob("app_userdata") if path.is_dir())
        folder.profile = next(base.iterdir()) / work.PROFILE
        assert not folder.profile.exists() and not folder.lease().exists()

        # Once, exactly as approved.
        before = folder.write(approved())
        assert folder.run(0, "--worker-preflight")["state"] == "ready_for_worker_check"
        worker = folder.start("--worker-once")
        until(lambda: model.posts or worker.poll() is not None, "the request")
        held = json.loads(folder.profile.read_bytes())
        assert held["worker_handoff"] == {} and held["workbench"]["tasks"][0]["state"] == "running", "The approval was not used up before the request was sent."
        model.answer()
        assert folder.end(worker, 0) == {"version": 1, "ok": True, "task": 1, "state": "done"}
        assert model.posts == [SENT], model.posts
        finished(before, folder.read(), "done", {"answer": reply(PROMPT), "provider": "ollama", "model": rule.MODEL, "input_sha256": rule.sha(""),
                                                 "usage": dict(COUNTS)}, ["model dispatch started", "done"])
        kept = refused(1, "--worker-once", says="No approved worker job")
        assert folder.profile.read_bytes() == kept, "A start with nothing to do changed the profile."

        # Refused, and nothing changes: not understood, app open, paused, not due.
        folder.write(approved())
        for args in (("--worker-once", "--worker-stop"), ("--worker-once", "--smoke-test"), ("--worker-stop", "--runtime-status"),
                     ("--worker-onec",), ("--Worker-Once",), ("--worker-once=1",), ("--wait-until-due",),
                     ("worker-once",), ("-worker-once",), ("--woker-once",), ("--Worker-Preflight",)):
            kept = refused(2, *args, says="Choose exactly one")
            assert folder.profile.read_bytes() == kept and not folder.lease().exists(), args
        # Without its own two dashes the word reaches the app another way. It must still not become a desktop.
        bare = subprocess.run([folder.app, "--headless", "--worker-once"], env=folder.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=STEP, check=False)
        assert bare.returncode == 2 and folder.profile.read_bytes() == kept and not folder.lease().exists(), bare
        # The desktop has nothing to save by itself here, so the profile must stay as it is while it is open.
        quiet = approved()
        quiet["multiverse"]["visitors"]["you"]["ride"], quiet["multiverse"]["log"] = {}, []
        folder.write(quiet)
        with subprocess.Popen([folder.app, "--headless"], env=folder.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as desktop:
            try:
                until(lambda: (folder.lease() / "owner").is_file() and (folder.lease() / "owner").stat().st_size == 48, "the app's lease")
                kept = refused(1, "--worker-once", says="Close the app first")
                refused(1, "--worker-stop", says="No reachable headless worker")
                assert folder.profile.read_bytes() == kept and desktop.poll() is None, "The open app did not keep the profile."
            finally:
                desktop.kill()
        (folder.lease() / "owner").unlink()
        folder.lease().rmdir()
        paused = approved()
        paused["workbench"]["paused"] = True
        for value, says in ((paused, "Dispatch is paused"), (approved(delay=300), "not due yet")):
            folder.write(value)
            kept = refused(1, "--worker-once", says=says)
            assert folder.profile.read_bytes() == kept, f"{says}: the profile changed."

        # Refused, and the approval is used up: too old, or signed before the permission changed.
        changed = approved()
        changed["agent_policy"]["rules"][WHO]["worker_epoch"] = "0b" * 16
        for value, says in ((approved(age=601), "expired or was invalid"), (changed, "exact approval changed")):
            folder.write(value)
            refused(1, "--worker-once", says=says)
            assert folder.read() == {**value, "worker_handoff": {}}, says

        # The same, by the line the app shows, entered in a shell. A shell may not wait for a windowed program.
        line = folder.run(2, "--worker-once", "--worker-stop")["line"]
        old = folder.write(approved(age=601))
        stamp = folder.profile.stat().st_mtime_ns
        where, command = shell(folder.app, line)
        subprocess.run(command, cwd=where, env=folder.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=STEP, check=False)

        def saved():
            # Looked at, not opened: an open file could get in the way of the app's own save on Windows.
            try:
                return folder.profile.stat().st_mtime_ns != stamp and not folder.lease().exists()
            except OSError:
                return False
        until(saved, f"what {line!r} does in a shell")
        assert folder.read() == {**old, "worker_handoff": {}} and len(model.posts) == 1

        # Not due yet, and waited for.
        early = folder.write(approved(age=40, delay=60))
        due = early["worker_handoff"]["not_before"]
        worker = folder.start("--worker-once", "--wait-until-due")
        until(lambda: (folder.lease() / "owner").is_file() or worker.poll() is not None, "the waiting worker")
        time.sleep(2)
        assert time.time() < due and worker.poll() is None and len(model.posts) == 1, "The worker did not wait, or started too slowly to tell."
        assert folder.profile.read_bytes() == json.dumps(early).encode(), "The waiting worker changed the profile."
        until(lambda: len(model.posts) == 2 or worker.poll() is not None, "the request that was waited for")
        assert time.time() >= due, "The request was sent before it was due."
        model.answer()
        assert folder.end(worker, 0)["state"] == "done" and model.posts == [SENT] * 2, model.posts

        # Stopped by a second process while it waits for the answer.
        before = folder.write(approved())
        worker, log = folder.start("--worker-once"), folder.log
        until(lambda: len(model.posts) == 3 or worker.poll() is not None, "the request that is stopped")
        assert folder.run(0, "--worker-stop")["state"] == "stop_requested"
        assert folder.end(worker, 0, log) == {"version": 1, "ok": True, "task": 1, "state": "stopped"}
        found = folder.read()
        finished(before, found, "cancelled", {"error": "Cancelled by user.", "cancelled": True}, ["model dispatch started", "cancelled"])
        refused(1, "--worker-once", says="No approved worker job")
        assert model.posts == [SENT] * 3 and not model.others, "A stopped task was sent again."
    print("GODOT_PACKAGED_WORKER_OK " + json.dumps({"requests": 3, "done": 2, "stopped": 1}))


if __name__ == "__main__":
    main()
