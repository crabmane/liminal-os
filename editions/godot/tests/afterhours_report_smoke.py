"""Check the AFTERHOURS measured report against what a provider fixture really sent.

A fixture on the fixed Ollama address answers seven approved requests: six Workbench model
tasks and one crew chat. It gives each its own token counts, leaves the counts out once,
fails once with HTTP 500, and once sends counts with an answer the app cannot use. This
driver keeps its own record of what was sent and adds it up itself.

Every step is a separate desktop process that presses its own buttons. Tasks are linked to
departments, one finished model task is handed from Research to Engineering and acknowledged
after a restart, and the report is opened from the operations floor. The report must hold the
same figures as the driver's record, in every line on screen and in the saved file, and no
title, name, prompt, note, answer or model. After a restart it is the same text and is saved
to a second folder. Opening and saving leave the profile byte for byte as it was. A report
that is no longer current is refused, and so is one from a record this build cannot read
whole. The fixture listens to the end, so a request nobody approved is counted too.
No model, no inference, no network beyond loopback, no shell and no user file.
"""
import contextlib
import datetime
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
COVERAGE = ("At most the last seven recorded UTC dates, chats and failed requests included. "
            "Task figures have no date limit, so do not subtract one from the other.")
LABELS = {"operations": "Operations", "engineering": "Engineering", "research": "Research", "creative": "Creative"}
replies, sent, received = [], [], []


class Provider(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        received.append((self.path, request.get("model"), request.get("stream")))
        status, counts, answer = replies.pop(0)
        sent.append(counts)
        reply = {"done": True, "message": {"role": "assistant", "content": answer}}
        if counts:
            reply.update(prompt_eval_count=counts[0], eval_count=counts[1])
        body = json.dumps(reply).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


@contextlib.contextmanager
def provider():
    # Binding the fixed address first fails safely if an actual daemon is already running.
    with http.server.HTTPServer(("127.0.0.1", 11434), Provider) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield
        finally:
            server.shutdown()


def utc_date():
    return datetime.datetime.now(datetime.timezone.utc).date().isoformat()


def tokens(*counts):
    """What a report must say about tasks answered with these counts."""
    known = [pair for pair in counts if pair]
    row = {"completed": len(counts), "with_usage": len(known), "without_usage": len(counts) - len(known), "providers": {}}
    if known:
        row["providers"]["ollama"] = {"tasks": len(known), "input": sum(i for i, _ in known), "output": sum(o for _, o in known)}
    return row


def work(done=0, failed=0):
    return {"queued": 0, "running": 0, "done": done, "failed": failed, "cancelled": 0}


def measured_lines(row):
    return ["Completed model tasks: %(completed)d · %(with_usage)d with token counts · %(without_usage)d without" % row,
            *("Ollama · local: %(tasks)d tasks · %(input)d input / %(output)d output tokens reported" % part for part in row["providers"].values())]


def screen(report):
    """Every line the page must show for this report, in order."""
    lines = []
    for department, label in LABELS.items():
        row = report["departments"][department]
        handoffs = "Handoffs: %(sent)d sent · %(received)d received · %(waiting_for_receipt)d waiting for receipt" % row["handoffs"]
        if row["handoffs"]["waiting_source_changed"]:
            handoffs += " (%(waiting_source_changed)d of them: source changed or unlinked)" % row["handoffs"]
        lines += [label, "Linked work: %(done)d done · %(queued)d queued · %(running)d running · %(failed)d failed · %(cancelled)d cancelled" % row["linked_work"],
                  handoffs, *measured_lines(row["completed_model_tasks"])]
    requests = report["provider_requests"]
    dates = requests["utc_dates"]
    return lines + ["Not linked to a department", *measured_lines(report["completed_model_tasks_not_linked"]), "All provider requests, chats included",
                    "%d UTC dates kept · %s to %s" % (len(dates), dates[0], dates[-1]) if dates else "None recorded.",
                    *("Ollama · local: %(attempts)d attempts · %(input)d input / %(output)d output tokens reported · %(without_token_report)d without a token report" % row
                      for row in requests["providers"].values()),
                    COVERAGE, "Actual expenses: unavailable. Check provider billing separately.", "Exactly what a saved file holds"]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script",
              "res://tests/afterhours_report_stage.gd", "--", "--afterhours-report-stage"]

    with provider(), tempfile.TemporaryDirectory(prefix="liminal-afterhours-report-") as tmp:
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
        nothing = {"sent": 0, "received": 0, "waiting_for_receipt": 0, "waiting_source_changed": 0}
        idle = {"linked_work": work(), "handoffs": nothing, "completed_model_tasks": tokens()}
        expected = {"version": 1, "scope": "whole local profile", "departments": dict.fromkeys(LABELS, idle),
                    "completed_model_tasks_not_linked": tokens(),
                    "provider_requests": {"utc_dates": [], "providers": {}, "coverage": COVERAGE},
                    "expenses": "unavailable: this app sees token counts, not prices or bills"}
        seen = json.loads(desktop("empty")["AFTERHOURS_REPORT_SEEN"])
        assert json.loads(seen["payload"]) == expected and seen["lines"] == screen(expected), seen
        assert not list(Path(tmp).rglob("colony-v1.json"))

        started = utc_date()
        for title, crew, outcome, status, counts, answer in JOBS:
            replies.append((status, counts, answer))
            desktop("job", title, crew, outcome)
        replies.append((200, CHAT_COUNTS, ANSWER))
        desktop("chat", CHAT)
        days = {started, utc_date()}  # Two if the run crossed midnight UTC.
        assert not replies and len(sent) == len(JOBS) + 1, sent
        profile, = Path(tmp).rglob("colony-v1.json")
        desktop("link")
        desktop("send")

        # Handed over, not yet acknowledged, and then unlinked: it can no longer be acknowledged.
        seen = json.loads(desktop("changed")["AFTERHOURS_REPORT_SEEN"])
        waiting = json.loads(seen["payload"])
        assert waiting["departments"]["engineering"]["handoffs"] == {**nothing, "waiting_for_receipt": 1, "waiting_source_changed": 1}, waiting
        assert seen["lines"] == screen(waiting), seen["lines"]
        desktop("receive")

        by_title = {job[0]: job[4] for job in JOBS}
        reported = [counts for counts in sent if counts]
        total = {"attempts": len(sent), "without_token_report": len(sent) - len(reported),
                 "input": sum(i for i, _ in reported), "output": sum(o for _, o in reported)}
        first = unchanged("report")
        seen = json.loads(first["AFTERHOURS_REPORT_SEEN"])
        report = json.loads(seen["payload"])
        dates = report["provider_requests"]["utc_dates"]
        assert dates and dates == sorted(set(dates)) and set(dates) <= days, (dates, days)
        expected["departments"] = {
            "research": {"linked_work": work(done=1), "handoffs": {**nothing, "sent": 1},
                         "completed_model_tasks": tokens(by_title["Tide review"])},
            "engineering": {"linked_work": work(done=2), "handoffs": {**nothing, "received": 1},
                            "completed_model_tasks": tokens(by_title["Pump review"], by_title["Valve review"])},
            "operations": {**idle, "linked_work": work(failed=2)}, "creative": idle}
        expected["completed_model_tasks_not_linked"] = tokens(by_title["Loose review"])
        expected["provider_requests"].update(utc_dates=dates, providers={"ollama": total})
        assert report == expected, json.dumps(report, indent=1)
        assert seen["lines"] == screen(expected), seen["lines"]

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

        # A window that cannot write says that its figures are as old as itself, and cannot save.
        unchanged("read_only")
        desktop("stale")
        assert len(folders()) == 2, "A report that was no longer current was saved"

        # Records this build cannot read whole, as another build or a hand edit could leave them.
        good = profile.read_bytes()
        day = dates[-1]

        def rows(change):
            def damage(stored):
                change(stored["model_usage"]["days"])
            return damage

        for damage, word in ((lambda stored: stored["model_usage"].update(caps=[]), "usage record"),
                             (rows(lambda days: days[day]["ollama"].update(attempts="7")), "usage record"),
                             (rows(lambda days: days[day]["ollama"].update(input=-4)), "usage record"),
                             (rows(lambda days: days[day]["ollama"].update(cached=9)), "usage record"),
                             (rows(lambda days: days[day].update(other=days[day]["ollama"])), "usage record"),
                             (rows(lambda days: days.update({day: []})), "usage record"),
                             (rows(lambda days: days.update({"someday": {}})), "usage record"),
                             (lambda stored: stored["workbench"].update(tasks={}), "task board"),
                             (lambda stored: stored["afterhours"].update(streak=4), "department ledger")):
            stored = json.loads(good)
            damage(stored)
            profile.write_text(json.dumps(stored))
            assert word in unchanged("refused")["AFTERHOURS_REPORT_REFUSED"], (word, stored["model_usage"])
        profile.write_text("{broken")
        assert "not valid JSON" in unchanged("broken")["AFTERHOURS_REPORT_REFUSED"]
        assert len(folders()) == 2
        profile.write_bytes(good)
        assert json.loads(unchanged("report")["AFTERHOURS_REPORT_SEEN"])["payload"] == seen["payload"]
        assert received == [("/api/chat", "fixture-only:local", False)] * (len(JOBS) + 1), received
    print("GODOT_AFTERHOURS_REPORT_OK " + json.dumps(total))


if __name__ == "__main__":
    main()
