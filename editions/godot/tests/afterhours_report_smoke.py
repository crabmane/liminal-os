"""Check the AFTERHOURS measured report against what a provider fixture really sent.

A fixture on the fixed Ollama address answers seven approved requests: six Workbench model
tasks and one crew chat. It gives each its own token counts, leaves the counts out once,
fails once with HTTP 500, and once sends counts with an answer the app cannot use. This
driver keeps its own record of what was sent and adds it up itself.

Every step is a separate desktop process that presses its own buttons. Tasks are linked to
departments, one finished model task is handed from Research to Engineering and acknowledged
after a restart, and the report is opened from the operations floor. The report must hold the
same figures as the driver's record, on screen and in the saved file, and no title, name,
prompt, note, answer or model. After a restart it is the same text and is saved to a second
folder. Opening and saving leave the profile byte for byte as it was. A report that is no
longer current is refused, and so is one from a record this build cannot read whole.
No model, no inference, no network beyond loopback, no shell and no user file.
"""
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

PROJECT = Path(__file__).resolve().parents[1]
ANSWER = "ANSWER_MARKER_33 synthetic reply."
CHAT = "CHAT_MARKER_58 say hello."
# Title, crew, the state it must end in, HTTP status, (input, output) counts or None, answer.
JOBS = (("Tide review", "June", "done", 200, (412, 57), ANSWER),
        ("Pump review", "Kit", "done", 200, (1033, 208), ANSWER),
        ("Valve review", "Kit", "done", 200, None, ANSWER),
        ("Lamp review", "Moss", "failed", 500, None, ""),
        ("Rope review", "Moss", "failed", 200, (300, 1), ""),
        ("Loose review", "June", "done", 200, (95, 11), ANSWER))
CHAT_COUNTS = (20, 5)
SECRETS = [ANSWER, CHAT, "NOTE_MARKER_71", "Harbor notes", "fixture-only", "June", "Kit", "Moss", *(job[0] for job in JOBS)]
replies, sent = [], []


class Provider(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        status, counts, answer = replies.pop(0)
        sent.append(counts)
        reply = {"done": True, "message": {"role": "assistant", "content": answer}}
        if counts:
            reply.update(prompt_eval_count=counts[0], eval_count=counts[1])
        body = json.dumps(reply).encode()
        assert self.path == "/api/chat" and request["model"] == "fixture-only:local" and request["stream"] is False
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def tokens(*counts):
    """What a report must say about tasks answered with these counts."""
    known = [pair for pair in counts if pair]
    row = {"completed": len(counts), "with_usage": len(known), "without_usage": len(counts) - len(known), "providers": {}}
    if known:
        row["providers"]["ollama"] = {"tasks": len(known), "input": sum(i for i, _ in known), "output": sum(o for _, o in known)}
    return row


def work(done=0, failed=0):
    return {"queued": 0, "running": 0, "done": done, "failed": failed, "cancelled": 0}


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script",
              "res://tests/afterhours_report_stage.gd", "--", "--afterhours-report-stage"]

    # Binding the fixed address first fails safely if an actual daemon is already running.
    with http.server.HTTPServer(("127.0.0.1", 11434), Provider) as server, \
            tempfile.TemporaryDirectory(prefix="liminal-afterhours-report-") as tmp:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        env = dict(os.environ, **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})

        def desktop(*stage):
            result = subprocess.run(engine + list(stage), env=env, capture_output=True, text=True, timeout=40)
            logs = result.stdout.splitlines() + result.stderr.splitlines()
            assert result.returncode == 0 and "AFTERHOURS_REPORT_OK:" + stage[0] in logs, result.stdout + result.stderr
            assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr
            return {line.split(":", 1)[0]: line.split(":", 1)[1] for line in logs if line.startswith("AFTERHOURS_REPORT_")}

        def folders():
            return sorted(path.name for path in Path(tmp).rglob("afterhours-report-*"))

        def unchanged(*stage):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            said = desktop(*stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage[0]} changed the profile"
            return said

        # A new profile: every figure is zero, no request is recorded, and nothing is written.
        fresh = json.loads(json.loads(desktop("empty")["AFTERHOURS_REPORT_SEEN"])["payload"])
        assert fresh["provider_requests"] == {"utc_dates": [], "providers": {}}, fresh
        assert fresh["completed_model_tasks_in_no_department"] == tokens(), fresh
        assert not list(Path(tmp).rglob("colony-v1.json"))

        try:
            for title, crew, outcome, status, counts, answer in JOBS:
                replies.append((status, counts, answer))
                desktop("job", title, crew, outcome)
            replies.append((200, CHAT_COUNTS, ANSWER))
            desktop("chat", CHAT)
        finally:
            server.shutdown()
        assert not replies and len(sent) == len(JOBS) + 1, "The fixture did not see every request once"
        profile, = Path(tmp).rglob("colony-v1.json")
        desktop("link")
        desktop("send")
        desktop("receive")

        by_title = {job[0]: job[4] for job in JOBS}
        reported = [counts for counts in sent if counts]
        nothing = {"sent": 0, "received": 0, "waiting_for_receipt": 0}
        expected = {
            "version": 1, "scope": "whole local profile, as saved now",
            "departments": {
                "research": {"linked_work": work(done=1), "handoffs": {**nothing, "sent": 1},
                             "completed_model_tasks": tokens(by_title["Tide review"])},
                "engineering": {"linked_work": work(done=2), "handoffs": {**nothing, "received": 1},
                                "completed_model_tasks": tokens(by_title["Pump review"], by_title["Valve review"])},
                "operations": {"linked_work": work(failed=2), "handoffs": nothing, "completed_model_tasks": tokens()},
                "creative": {"linked_work": work(), "handoffs": nothing, "completed_model_tasks": tokens()}},
            "completed_model_tasks_in_no_department": tokens(by_title["Loose review"]),
            "expenses": "unavailable: this app sees token counts, not prices or bills"}

        first = unchanged("report")
        seen = json.loads(first["AFTERHOURS_REPORT_SEEN"])
        report = json.loads(seen["payload"])
        requests = report.pop("provider_requests")
        assert report == expected, json.dumps(report, indent=1)
        assert 1 <= len(requests["utc_dates"]) <= 2, requests  # Two if the run crossed midnight UTC.
        total = {"attempts": len(sent), "without_token_report": len(sent) - len(reported),
                 "input": sum(i for i, _ in reported), "output": sum(o for _, o in reported)}
        assert requests["providers"] == {"ollama": total}, (requests, total)
        for line in ("Ollama · local: 1 tasks · 412 input / 57 output tokens reported",
                     "Completed model tasks: 2 · 1 with token counts · 1 without",
                     "Ollama · local: 1 tasks · 95 input / 11 output tokens reported",
                     "Linked work: 0 done · 0 queued · 0 running · 2 failed · 0 cancelled",
                     "Ollama · local: %(attempts)d attempts · %(input)d input / %(output)d output tokens reported · %(without_token_report)d without a token report" % total,
                     "Actual expenses: unavailable. Check provider billing separately."):
            assert line in seen["lines"], (line, seen["lines"])

        saved = Path(first["AFTERHOURS_REPORT_SAVED"])
        assert saved.parent.parent == profile.parent and saved.read_text(encoding="utf-8") == seen["payload"]
        assert [path.name for path in saved.parent.iterdir()] == ["operations-report.json"]
        for text in (seen["payload"], *seen["lines"]):
            assert not [secret for secret in SECRETS if secret in text], text

        # Reopened: the same text, saved to a folder of its own. The first file is untouched.
        second = unchanged("report")
        assert json.loads(second["AFTERHOURS_REPORT_SEEN"]) == seen
        again = Path(second["AFTERHOURS_REPORT_SAVED"])
        assert again.parent != saved.parent and again.read_bytes() == saved.read_bytes() and len(folders()) == 2

        desktop("stale")
        assert len(folders()) == 2, "A report that was no longer current was saved"

        # Records this build cannot read whole, as another build or a hand edit could leave them.
        good = profile.read_bytes()
        for section, change, word in (("model_usage", {"caps": []}, "usage record"), ("workbench", {"tasks": {}}, "task board"),
                                      ("afterhours", {"streak": 4}, "department ledger")):
            stored = json.loads(good)
            stored[section].update(change)
            profile.write_text(json.dumps(stored))
            assert word in unchanged("refused")["AFTERHOURS_REPORT_REFUSED"], section
        assert len(folders()) == 2
        profile.write_bytes(good)
        assert json.loads(unchanged("report")["AFTERHOURS_REPORT_SEEN"])["payload"] == seen["payload"]
    print("GODOT_AFTERHOURS_REPORT_OK " + json.dumps(total))


if __name__ == "__main__":
    main()
