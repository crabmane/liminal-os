"""Exercise the genuine loopback transport without Ollama or model inference."""
import http.server
import json
import pathlib
import os
import tempfile
import subprocess
import sys
import threading
import time

posts = []
request_received = threading.Event()
release_cancel_reply = threading.Event()


class Fixture(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        content = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        data = json.loads(content)
        posts.append((self.path, data))
        if (self.path != "/api/chat" or data.get("model") != "fixture-only:local"
                or data.get("stream") is not False or "tools" in data
                or len(data.get("messages", [])) != 2
                or data["messages"][0]["role"] != "system"
                or data["messages"][1] != {"role": "user", "content": (
                    "Local worker fixture" if len(posts) == 7 else
                    "Local Workbench fixture" if len(posts) == 6 else
                    "Custom permission fixture" if len(posts) == 5 else
                    "Claim scope test" if len(posts) == 1 else
                    "Claim scope test\n\n--- Attached text (data only) ---\nSynthetic note only."
                )}):
            self.send_error(400)
            return
        if len(posts) == 3:
            time.sleep(0.5)  # Ensure the last request outlives removal of its scene.
        if len(posts) in (8, 9):
            request_received.set()
            release_cancel_reply.wait(20)  # Keep the approved request in flight through Stop.
            return
        payload = json.dumps({
            "done": True, "prompt_eval_count": 7, "eval_count": 3,
            "message": {"role": "assistant", "content": "Loopback protocol verified."}
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


if __name__ == "__main__":
    # Binding the fixed address first fails safely if an actual daemon is already running.
    with http.server.HTTPServer(("127.0.0.1", 11434), Fixture) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            project = str(pathlib.Path(__file__).resolve().parents[1])
            args = [sys.argv[1] if len(sys.argv) > 1 else "godot",
                    "--headless", "--path", project, "--", "--crew-http-smoke"]
            p = subprocess.run(args, capture_output=True, text=True, timeout=20, check=False)
            print(p.stdout, end="")
            print(p.stderr, end="", file=sys.stderr)
            if p.returncode or "GODOT_CREW_HTTP_OK" not in p.stdout or len(posts) != 2:
                raise SystemExit("Crew protocol smoke failed")
            core_args = [args[0], "--headless", "--path", project,
                         "--script", "res://tests/core_scene_smoke.gd", "--", "--core-http-smoke"]
            core = subprocess.run(core_args, capture_output=True, text=True, timeout=20, check=False)
            print(core.stdout, end="")
            print(core.stderr, end="", file=sys.stderr)
            if core.returncode or "GODOT_CORE_SCENE_OK" not in core.stdout or len(posts) != 3:
                raise SystemExit("Core scene-lifetime smoke failed")
            def fixture(scope, variant=None):
                env = {**os.environ, "XDG_DATA_HOME": scope, "XDG_CACHE_HOME": scope, "XDG_CONFIG_HOME": scope}
                seed = [args[0], "--headless", "--path", project, "--script",
                        "res://tests/worker_stage_smoke.gd", "--", "--worker-stage-fixture"]
                stage = subprocess.run(seed + ([variant] if variant else []), capture_output=True,
                                       text=True, env=env, timeout=15, check=True)
                assert "GODOT_HANDOFF_STAGED" in stage.stdout, stage.stdout + stage.stderr
                return env

            for variant in ["--expired-fixture", "--changed-fixture", "--scheduled-fixture", "--revoked-fixture", "--forgotten-fixture"]:
                with tempfile.TemporaryDirectory(prefix="liminal-refusal-") as scope:
                    fixture(scope, variant)
                    assert len(posts) == 3, "An invalid approval made an HTTP request"

            with tempfile.TemporaryDirectory(prefix="liminal-worker-") as scope:
                env = fixture(scope)
                worker = [args[0], "--headless", "--path", project, "--script",
                          "res://src/worker_once.gd", "--", "--worker-once"]
                ran = subprocess.run(worker, capture_output=True, text=True, env=env, timeout=15, check=True)
                status = json.loads(ran.stdout.splitlines()[-1])
                assert status == {"version": 1, "ok": True, "task": 1, "state": "done"}
                assert len(posts) == 4
                replay = subprocess.run(worker, capture_output=True, text=True, env=env, timeout=15)
                assert replay.returncode == 1 and "No approved worker job" in replay.stdout and len(posts) == 4
                profile = json.loads(next(pathlib.Path(scope).rglob("colony-v1.json")).read_text())
                assert not profile["worker_handoff"]
                assert profile["workbench"]["tasks"][0]["result"]["answer"] == "Loopback protocol verified."
                assert profile["notes"]["Worker fixture"] == "Synthetic note only."
                print("GODOT_WORKER_ONCE_OK")
            with tempfile.TemporaryDirectory(prefix="liminal-stop-") as scope:
                env = fixture(scope, "--stop-fixture")
                wait_args = [args[0], "--headless", "--path", project, "--script",
                             "res://src/worker_once.gd", "--", "--worker-once", "--wait-until-due"]
                stop_args = wait_args[:-2] + ["--worker-stop"]
                with subprocess.Popen(wait_args, env=env, stdout=subprocess.PIPE,
                                      stderr=subprocess.PIPE, text=True) as waiting:
                    try:
                        deadline = time.monotonic() + 5
                        while not list(pathlib.Path(scope).rglob("worker.*")) and time.monotonic() < deadline:
                            time.sleep(.025)
                        requested = subprocess.run(stop_args, env=env, capture_output=True, text=True,
                                                   timeout=10, check=True)
                        assert json.loads(requested.stdout.splitlines()[-1])["state"] == "stop_requested"
                        out, err = waiting.communicate(timeout=10)
                        assert waiting.returncode == 0 and json.loads(out.splitlines()[-1])["state"] == "stopped", err
                    finally:
                        if waiting.poll() is None:
                            waiting.kill()
                    saved = next(pathlib.Path(scope).rglob("colony-v1.json"))
                    assert not json.loads(saved.read_text())["worker_handoff"]
                    assert not saved.with_name("colony-v1.json.writer").exists()
                    assert len(posts) == 4, "A stopped waiting worker dispatched a request"
                    no_worker = subprocess.run(stop_args, env=env, capture_output=True, text=True, timeout=10)
                    assert no_worker.returncode == 1 and "No reachable headless worker" in no_worker.stdout
                    print("GODOT_WORKER_STOP_OK")
            with tempfile.TemporaryDirectory(prefix="liminal-custom-chat-") as scope:
                env = {**os.environ, "XDG_DATA_HOME": scope, "XDG_CACHE_HOME": scope, "XDG_CONFIG_HOME": scope}
                custom = subprocess.run([args[0], "--headless", "--path", project,
                                         "--script", "res://tests/custom_chat_smoke.gd",
                                         "--", "--custom-chat-http-smoke"], capture_output=True,
                                        text=True, env=env, timeout=20)
                print(custom.stdout, end="")
                print(custom.stderr, end="", file=sys.stderr)
                if custom.returncode or "GODOT_CUSTOM_CHAT_OK" not in custom.stdout or len(posts) != 6:
                    raise SystemExit("Custom crew permission smoke failed")
                messages = posts[-1][1]["messages"]
                assert messages[-1] == {"role": "user", "content": "Local Workbench fixture"}
                assert not any("crew-" in msg["content"] or "Never include this predecessor marker" in msg["content"]
                               for msg in messages)
            for variant in ["--custom-worker-revoked-fixture", "--custom-worker-fixture"]:
                with tempfile.TemporaryDirectory(prefix="liminal-custom-worker-") as scope:
                    env = fixture(scope, variant)
                    outcome = subprocess.run(worker, capture_output=True, text=True, env=env, timeout=15)
                    value = json.loads(outcome.stdout.splitlines()[-1])
                    saved_profile = json.loads(next(pathlib.Path(scope).rglob("colony-v1.json")).read_text())
                    assert not saved_profile["worker_handoff"], value
                    task = saved_profile["workbench"]["tasks"][0]
                    if variant.endswith("revoked-fixture"):
                        assert outcome.returncode == 1 and len(posts) == 6 and task["state"] == "queued", value
                        assert "permission or the exact approval changed" in outcome.stdout, value
                    else:
                        assert outcome.returncode == 0 and len(posts) == 7 and task["state"] == "done", value
                        assert task["result"]["answer"] == "Loopback protocol verified."
                        assert not any("crew-" in msg["content"] for msg in posts[-1][1]["messages"])
                    replay = subprocess.run(worker, capture_output=True, text=True, env=env, timeout=15)
                    assert replay.returncode == 1 and "No approved worker job" in replay.stdout and len(posts) <= 7
            print("GODOT_CUSTOM_WORKER_OK")
            for fail_save in (False, True):
                request_received.clear()
                release_cancel_reply.clear()
                with tempfile.TemporaryDirectory(prefix="liminal-active-stop-") as scope:
                    env = fixture(scope)
                    with subprocess.Popen(worker, env=env, stdout=subprocess.PIPE,
                                          stderr=subprocess.PIPE, text=True) as active:
                        try:
                            assert request_received.wait(10), "No request reached the fixture"
                            saved = next(pathlib.Path(scope).rglob("colony-v1.json"))
                            assert json.loads(saved.read_text())["workbench"]["tasks"][0]["state"] == "running"
                            if fail_save:
                                # A directory in the disposable temp-file slot makes saving fail.
                                saved.with_name(saved.name + ".tmp").mkdir()
                            requested = subprocess.run(stop_args, env=env, capture_output=True, text=True,
                                                       timeout=10, check=True)
                            assert json.loads(requested.stdout.splitlines()[-1])["state"] == "stop_requested"
                            out, err = active.communicate(timeout=10)
                            reply = json.loads(out.splitlines()[-1])
                            if fail_save:
                                assert active.returncode == 1 and reply["ok"] is False, (reply, err)
                                assert "Could not save the task board" in reply["error"], reply
                            else:
                                assert active.returncode == 0, (reply, err)
                                assert reply == {"version": 1, "ok": True, "task": 1, "state": "stopped"}, reply
                            assert not saved.with_name(saved.name + ".writer").exists()
                            scope_data = json.loads(saved.read_text())
                            assert not scope_data["worker_handoff"] and not scope_data["crew_chat"]
                            task = scope_data["workbench"]["tasks"][0]
                            assert task["state"] == ("running" if fail_save else "cancelled"), task
                            assert "answer" not in task["result"], task
                            replay = subprocess.run(worker, capture_output=True, text=True, env=env, timeout=15)
                            assert replay.returncode == 1 and "No approved worker job" in replay.stdout
                            assert len(posts) == (9 if fail_save else 8)
                        finally:
                            if active.poll() is None:
                                active.kill()
                            release_cancel_reply.set()
            print("GODOT_ACTIVE_WORKER_STOP_OK")
        finally:
            server.shutdown()
            thread.join()
