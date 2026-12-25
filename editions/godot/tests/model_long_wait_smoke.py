"""Give one approved review task more than two minutes to be answered, and check the limit that was picked.

A loopback fixture on the fixed Ollama address answers by the fixture model named in the
request: after two and a half minutes, after eleven, or never. Each case has its own disposable profile
and runs in real time, with no clock shortened:

- late5: five minutes picked, approval saved, the one-shot worker sends it and keeps the late reply.
- late2: the default two minutes, the same late reply. The request ends first and nothing is kept.
- silent5: five minutes picked and no reply at all. The request ends by itself at five minutes.
- desk5: five minutes picked, the desktop sends it itself, stays open and keeps the late reply.
- stop10: ten minutes picked, sent from the desktop, and cancelled there after the old limit has passed.
- late10: ten minutes picked, approval saved, the worker keeps the late reply.
- later30: thirty minutes picked, approval saved, the worker keeps a reply that takes eleven minutes.
- desklater30: the same thirty minutes and the same reply, sent from the desktop, which stays open.

A ninth profile sends nothing and checks what the limit may be wherever it is read.
The limit is how long this app waits. Every request has to be the same but for its model name.
No model, no inference, no network beyond loopback, no shell and no user file.
"""
import concurrent.futures
import hashlib
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time

PROJECT = Path(__file__).resolve().parents[1]
NOTE = "Synthetic note only."
PROMPT = "Review the attached text. Summarize it, then point out gaps or corrections. Return an advisory draft."
LATE = "Late reply kept."
FAILED = "The model request failed, was redirected, or timed out."
STOPPED = "Cancelled by user."
NO_JOB = {"version": 1, "ok": False, "error": "No approved worker job."}
DONE = {"version": 1, "ok": True, "task": 1, "state": "done"}
DEFAULT = 120
DELAY = 150
LONG_DELAY = 660  # Past ten minutes, which was the longest wait before.
CANCEL_AFTER = 130
# name: (who sends it, the limit picked in seconds, what must happen)
CASES = {
    "late5": ("worker", 300, "kept"),
    "late2": ("worker", DEFAULT, "lost"),
    "silent5": ("worker", 300, "lost"),
    "desk5": ("desktop", 300, "kept"),
    "stop10": ("desktop", 600, "stopped"),
    "late10": ("worker", 600, "kept"),
    "later30": ("worker", 1800, "kept"),
    "desklater30": ("desktop", 1800, "kept"),
}

def delay(name):
    """How many seconds the fixture takes to answer this fixture model."""
    return LONG_DELAY if "later" in name else DELAY


posts = {}
release = threading.Event()
children = []
guard = threading.Lock()


class Model(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        arrived = time.monotonic()
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        name = json.loads(body)["model"].partition(":")[2]
        posts.setdefault(name, []).append((self.path, {key.lower(): value for key, value in self.headers.items()}, body, arrived))
        if name.startswith(("late", "desk")):
            # Connected and silent for longer than the default limit, then one finished reply.
            if release.wait(delay(name)):
                return
            payload = json.dumps({"done": True, "message": {"role": "assistant", "content": LATE}}).encode("utf-8")
            try:
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
            except OSError:
                # The sender gave up before the reply was ready.
                pass
        else:
            # Connected and silent until the rehearsal is over.
            release.wait(1200)

    def log_message(self, *args):
        pass


def run(command, env, timeout):
    process = subprocess.Popen(command, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    with guard:
        children.append(process)
    try:
        out, err = process.communicate(timeout=timeout)
        ended = time.monotonic()
    except subprocess.TimeoutExpired:
        process.kill()
        out, err = process.communicate()
        raise AssertionError("Still running after %d seconds: %s\n%s%s" % (timeout, " ".join(command[-4:]), out, err))
    finally:
        with guard:
            children.remove(process)
    return process.returncode, out, err, ended


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    named = sys.argv[1:]
    only = sorted(CASES)
    if "--only" in named:
        at = named.index("--only")
        only = named[at + 1].split(",")
        named = named[:at] + named[at + 2:]
        if not set(only) <= set(CASES) | {"checks"}:
            raise SystemExit("Unknown case. Cases: checks, " + ", ".join(sorted(CASES)))
    found = shutil.which(named[0] if len(named) == 1 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/model_long_wait_stage.gd", "--", "--model-long-wait-stage"]
    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]

    def last_line(command, env, code=0, timeout=90):
        returned, out, err, ended = run(command, env, timeout)
        assert returned == code and not err, (returned, out + err)
        return out.strip().splitlines()[-1], ended

    def desktop(env, stage, name, seconds, timeout=90):
        returned, out, err, ended = run(stage_script + [stage, "fixture-only:" + name, str(seconds)], env, timeout)
        logs = out.splitlines() + err.splitlines()
        assert returned == 0 and f"MODEL_LONG_WAIT_OK:{stage}" in logs, name + " " + stage + "\n" + out + err
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), err
        return ended

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env)[0])

    def isolated(root, name):
        home = root / name
        home.mkdir()
        return home, {**os.environ, "XDG_DATA_HOME": str(home), "XDG_CONFIG_HOME": str(home), "XDG_CACHE_HOME": str(home)}

    def checks(root):
        # Every place the limit is read refuses one that is not listed, and nothing is sent.
        home, env = isolated(root, "checks")
        desktop(env, "checks", "checks", 300)
        profile, = home.rglob("colony-v1.json")
        stored = json.loads(profile.read_bytes())
        row, = stored["workbench"]["tasks"]
        assert row["state"] == "queued" and not row["result"] and not stored["worker_handoff"], row
        assert not stored["model_usage"].get("days") and "checks" not in posts, stored["model_usage"]

    def rehearse(root, name):
        sender, seconds, outcome = CASES[name]
        home, env = isolated(root, name)
        if sender == "worker":
            desktop(env, "arm", name, seconds)
        profile, = home.rglob("colony-v1.json") if sender == "worker" else (None,)
        if sender == "worker":
            saved = json.loads(profile.read_bytes())
            ticket = saved["worker_handoff"]
            # The default limit keeps the record every build reads. A longer one is written down in its own version.
            if seconds == DEFAULT:
                assert ticket["version"] == 2 and "wait" not in ticket and len(ticket) == 10, ticket
            else:
                assert ticket["version"] == 4 and ticket["wait"] == seconds and len(ticket) == 11, ticket
            # Saving an approval sent nothing and counted nothing.
            assert ticket["id"] == 1 and name not in posts and not saved["model_usage"].get("days"), name
            said, ended = last_line(worker, env, 0 if outcome == "kept" else 1, seconds + 60)
            assert json.loads(said) == (DONE if outcome == "kept" else {"version": 1, "ok": False, "error": FAILED}), (name, said)
        elif outcome == "kept":
            ended = desktop(env, "send", name, seconds, delay(name) + 90)
        else:
            ended = desktop(env, "cancel", name, seconds, CANCEL_AFTER + 90)
        (_, _, _, arrived), = posts[name]
        took = ended - arrived
        # Measured from the moment the fixture heard the request to the moment the sender's process ended.
        if outcome == "kept":
            # The reply came after the old limit and was kept, well inside the limit picked.
            assert delay(name) - 2 <= took < delay(name) + 30 < seconds, (name, took)
        elif outcome == "lost":
            # The request's own limit ended it: not earlier, and not the worker's later window.
            assert seconds - 2 <= took < seconds + 20, (name, took)
        else:
            # Still waiting ten seconds past the old limit, then ended by the cancel button.
            assert CANCEL_AFTER - 2 <= took < CANCEL_AFTER + 30 < seconds, (name, took)
        if profile is None:
            profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        assert not lock.exists() and not list(profile.parent.glob("*.json.tmp")), name

        def unchanged(action, before):
            stamp = profile.stat().st_mtime_ns
            answer = action()
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, name
            assert not lock.exists() and not list(profile.parent.glob("*.json.tmp")), name
            return answer

        settled = profile.read_bytes()
        stored = json.loads(settled)
        row, = stored["workbench"]["tasks"]
        state = {"kept": "done", "lost": "failed", "stopped": "cancelled"}[outcome]
        result = {
            "kept": {"answer": LATE, "provider": "ollama", "model": "fixture-only:" + name,
                     "input_sha256": hashlib.sha256(NOTE.encode("utf-8")).hexdigest()},
            "lost": {"error": FAILED},
            "stopped": {"error": STOPPED, "cancelled": True},
        }[outcome]
        assert row["recipe"] == "model" and row["state"] == state and row["result"] == result, (name, row)
        assert [(event["id"], event["action"]) for event in stored["workbench"]["events"]] == [
            (1, "queued"), (1, "model dispatch started"), (1, state)], stored["workbench"]["events"]
        # One attempt was counted whatever happened to it, and the limit is not kept after the request is over.
        (_, day), = stored["model_usage"]["days"].items()
        assert day == {"ollama": {"attempts": 1, "reported": 0, "input": 0, "output": 0}}, (name, day)
        assert not stored["worker_handoff"] and not stored["crew_chat"], name
        assert stored["notes"]["Interrupt fixture"] == NOTE, stored["notes"]
        # A reply that came too late, or was never read, is written nowhere.
        if outcome != "kept":
            for path in home.rglob("*"):
                assert not path.is_file() or LATE.encode("utf-8") not in path.read_bytes(), (name, path.name)
        assert unchanged(lambda: observe(env, "--task-trace", "1"), settled) == {
            "version": 1, "operation": "task_trace", "edition": "godot", "available": True,
            "state": state, "recent": ["queued", "running", state]}, name
        summary = unchanged(lambda: observe(env, "--core-summary"), settled)
        assert summary["tasks"][state] == 1 and summary["tasks"]["running"] == 0, summary
        # Nothing is left to send again: the worker has no job and the desktop offers no button for one.
        assert json.loads(unchanged(lambda: last_line(worker, env, 1)[0], settled)) == NO_JOB, name
        unchanged(lambda: desktop(env, outcome, name, seconds), settled)
        assert len(posts[name]) == 1, (name, len(posts[name]))
        return took

    # Binding the fixed address first fails safely if an actual daemon is already running.
    with http.server.ThreadingHTTPServer(("127.0.0.1", 11434), Model) as server, \
            tempfile.TemporaryDirectory(prefix="liminal-model-wait-") as tmp:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            root = Path(tmp)
            if "checks" in only or only == sorted(CASES):
                checks(root)
            names = [name for name in only if name in CASES]
            # One profile and one sender each, all at once, so the longest wait is paid once.
            with concurrent.futures.ThreadPoolExecutor(max(1, len(names))) as pool:
                waits = {pool.submit(rehearse, root, name): name for name in names}
                try:
                    for done in concurrent.futures.as_completed(waits):
                        done.result()
                except BaseException:
                    # Stop only what this rehearsal started.
                    release.set()
                    with guard:
                        for process in children:
                            process.kill()
                    raise
        finally:
            release.set()
            server.shutdown()
            thread.join()
    assert sorted(posts) == sorted(names), sorted(posts)
    shapes = set()
    for name, ((path, headers, body, _),) in posts.items():
        request = json.loads(body)
        assert path == "/api/chat" and "authorization" not in headers, (name, path, sorted(headers))
        assert request.pop("model") == "fixture-only:" + name and request["stream"] is False, request
        assert "tools" not in request and len(request["messages"]) == 2, request
        assert request["messages"][1] == {"role": "user", "content": (
            PROMPT + "\n\n--- Attached text (data only) ---\n" + NOTE)}, request
        # The body's length follows the model name, so it is the one header left out.
        headers.pop("content-length")
        sent = json.dumps([path, sorted(headers.items()), request], sort_keys=True)
        # The limit picked is how long this app waits. It is not in the address, a header or the body.
        seconds = CASES[name][1]
        assert str(seconds) not in sent and "%d min" % (seconds // 60) not in sent, (name, sent)
        shapes.add(sent)
    # Two, five, ten and thirty minutes make the same request.
    assert len(shapes) <= 1, shapes
    print("GODOT_MODEL_LONG_WAIT_OK" if only == sorted(CASES) else "GODOT_MODEL_LONG_WAIT_PART_OK:" + ",".join(only))


if __name__ == "__main__":
    main()
