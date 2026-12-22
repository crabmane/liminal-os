"""Review one note, one pasted snapshot and one selected file in DEAD SIGNAL through the desktop.

Every step is a separate desktop process that presses its own buttons. One profile writes an
Archive note, rides the two real twelve-second trains to DEAD SIGNAL and opens the local review
terminal from the World Directory. It reviews the note, restarts, has the terminal refuse
labels that are not plain relative names, an empty paste and a cancelled paste, reviews one
pasted snapshot, and reviews one file it was pointed at after files that are too large, hidden
or of another kind were refused. Between steps the saved profile is compared: a review changes
the report only, the report holds counts, a label and a hash but none of the reviewed text,
and the reviewed files are left exactly as they were. The native file chooser cannot be driven
headless, so the file's path is handed to the read confirmation screen.

Source reviews also run four fixed defensive text checks. The report names the check set and,
for each check, a count and line numbers, never the matched text. One pasted snapshot has more
matching lines than a report lists. One selected file holds each kind of line the checks look
for beside lines that only look alike; its report is saved as a file that must equal the
previewed report. Then the saved report is edited on disk in ways this version could not have
written, and each time the terminal must show no report and write nothing.
No model, no network, no shell and no user file.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]
SNIPPET = '# PASTE_MARKER_91 config\ntoken = "PASTE_MARKER_91"\n# TODO rotate'
DOOR = "extends Node\n# FIXME FILE_MARKER_47\nvar open = false\nspeed = 4"
CHECK_SET = "dead-signal-defensive-v1"
MANY = "\n".join(["eval(x)"] * 70)
# Lines 2, 4, 5, 8, 9, 11 and 13 are what the checks look for. Lines 3, 6, 7, 10 and 12 only look alike.
REVIEW = "\n".join([
    "# review target CHECK_MARKER_63",
    'api_key = "CHECK_MARKER_63-live"',
    'password = read_secret("vault")',
    "token: str = 'CHECK_MARKER_63'",
    'BASE = "http://example.com/api"',
    'LOCAL = "http://localhost:8080/health"',
    'SVG = "http://www.w3.org/2000/svg"',
    "requests.get(BASE, verify=False)",
    'subprocess.run(["ls"], shell=True)',
    "result = pattern.exec(text)",
    "value = eval(user_input)",
    'DOCS = "https://example.com/docs"',
    'os.system("date")',
    'print("done")',
])


def checks(credential_like=(), runs_commands=(), plain_http=(), tls_off=(), **counts):
    """The saved check results: for each check a count and the line numbers the report lists."""
    found = {"credential_like": credential_like, "runs_commands": runs_commands,
             "plain_http": plain_http, "tls_off": tls_off}
    return {name: {"count": counts.get(name + "_count", len(lines)), "lines": list(lines)} for name, lines in found.items()}


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/dead_signal_desktop_stage.gd", "--", "--dead-signal-desktop-stage"]

    def desktop(env, *stage):
        result = subprocess.run(stage_script + list(stage), env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert result.returncode == 0 and f"DEAD_SIGNAL_DESKTOP_OK:{stage[0]}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    def without(stored, *sections):
        return {key: value for key, value in stored.items() if key not in sections}

    with tempfile.TemporaryDirectory(prefix="liminal-dead-signal-desktop-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "prepare")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        def unchanged(*stage):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            desktop(env, *stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage[0]} changed the profile"
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()

        def ride(stored, destination):
            you = stored["multiverse"]["visitors"]["you"]
            assert you["ride"]["to"] == destination, you
            time.sleep(max(0.0, you["ride"]["arrives"] + 0.75 - time.time()))

        def report(stored, lines, headings, long, todos, fixmes, assignments, **source):
            saved = dict(stored["dead_signal"])
            utc = saved.pop("utc")
            assert len(utc) == 20 and utc.endswith("Z"), utc
            assert saved == {"line_count": lines, "headings": headings, "long_lines": long, "todos": todos,
                             "fixmes": fixmes, "assignment_lines": assignments, **source}, saved

        prepared = read()
        note = prepared["notes"]["Review target"]
        assert prepared["dead_signal"] == {} and note.count("\n") == 7, prepared["dead_signal"]
        ride(prepared, "eternal-transit")
        desktop(env, "transfer")
        ride(read(), "dead-signal")

        # In DEAD SIGNAL: review the one Archive note. Only the report changes.
        desktop(env, "note")
        noted = read()
        assert noted["multiverse"]["visitors"]["you"] == {"world": "dead-signal", "ride": {}}
        report(noted, 8, 2, 1, 2, 1, 2)
        assert without(noted, "dead_signal", "multiverse") == without(prepared, "dead_signal", "multiverse")
        arrived = noted["multiverse"]

        # After a restart: bad labels, an empty paste and a cancelled paste save nothing.
        unchanged("refused")

        # One pasted snapshot. The report names its label and hash and holds none of its text.
        desktop(env, "source")
        pasted = read()
        report(pasted, 3, 2, 0, 1, 0, 1, source_label="src/app.gd",
               source_sha256=hashlib.sha256(SNIPPET.encode()).hexdigest(),
               check_set=CHECK_SET, checks=checks(credential_like=[2]))
        assert without(pasted, "dead_signal") == without(noted, "dead_signal")
        assert "PASTE_MARKER_91" not in profile.read_text()

        # One selected file, beside files the reader must refuse. None of them is changed.
        folder = Path(tmp) / "review"
        folder.mkdir()
        files = {"door.gd": DOOR, "big.gd": "# filler\n" * 1000, ".hidden.txt": "hidden", "tool.sh": "echo no",
                 "review.py": REVIEW}
        for name, text in files.items():
            (folder / name).write_text(text)
        stamps = {name: (folder / name).stat().st_mtime_ns for name in files}
        desktop(env, "file", str(folder / "door.gd"))
        filed = read()
        report(filed, 4, 1, 0, 0, 1, 1, source_label="door.gd", source_sha256=hashlib.sha256(DOOR.encode()).hexdigest(),
               check_set=CHECK_SET, checks=checks())
        assert without(filed, "dead_signal") == without(noted, "dead_signal")
        assert "FILE_MARKER_47" not in profile.read_text() and "PASTE_MARKER_91" not in profile.read_text()
        assert sorted(path.name for path in folder.iterdir()) == sorted(files)
        for name, text in files.items():
            assert (folder / name).read_text() == text and (folder / name).stat().st_mtime_ns == stamps[name], name

        # After a restart the file report is still shown and the note is as written.
        unchanged("reopened")
        assert read()["multiverse"] == arrived and read()["notes"] == {"Review target": note}

        # Seventy matching lines: the count is exact and the report lists the first sixty-four.
        desktop(env, "many")
        many = read()
        report(many, 70, 0, 0, 0, 0, 0, source_label="src/many.py", source_sha256=hashlib.sha256(MANY.encode()).hexdigest(),
               check_set=CHECK_SET, checks=checks(runs_commands=range(1, 65), runs_commands_count=70))
        assert without(many, "dead_signal") == without(noted, "dead_signal")
        assert not list(home.rglob("dead-signal-report-*")), "a review alone wrote a report file"

        # One file with each kind of line. The report holds line numbers and none of the text,
        # and the file saved from the preview is that report.
        desktop(env, "checks", str(folder / "review.py"))
        reviewed = read()
        report(reviewed, 14, 1, 0, 0, 0, 8, source_label="review.py", source_sha256=hashlib.sha256(REVIEW.encode()).hexdigest(),
               check_set=CHECK_SET,
               checks=checks(credential_like=[2, 4], runs_commands=[9, 11, 13], plain_http=[5], tls_off=[8]))
        assert without(reviewed, "dead_signal") == without(noted, "dead_signal")
        saved_folder, = home.rglob("dead-signal-report-*")
        assert saved_folder.parent == profile.parent and len(saved_folder.name) == len("dead-signal-report-") + 24
        saved, = saved_folder.iterdir()
        assert saved.name == "source-review.json" and json.loads(saved.read_bytes()) == reviewed["dead_signal"]
        for kept in (profile, saved):
            assert "CHECK_MARKER_63" not in kept.read_text() and "eval" not in kept.read_text(), kept
        for name, text in files.items():
            assert (folder / name).read_text() == text and (folder / name).stat().st_mtime_ns == stamps[name], name
        unchanged("shown")

        # A saved report this version could not have written is not shown, and nothing is rewritten.
        good = profile.read_bytes()
        edits = {
            "a line past the end of the file": lambda saved: saved["checks"]["plain_http"].update(lines=[15]),
            "lines out of order": lambda saved: saved["checks"]["credential_like"].update(lines=[4, 2]),
            "a repeated line": lambda saved: saved["checks"]["credential_like"].update(lines=[2, 2]),
            "a count that disagrees with its lines": lambda saved: saved["checks"]["tls_off"].update(count=2),
            "reviewed text in an extra field": lambda saved: saved["checks"]["tls_off"].update(text="CHECK_MARKER_63"),
            "text where a line number belongs": lambda saved: saved["checks"]["tls_off"].update(lines=["CHECK_MARKER_63"]),
            "a line number that is not whole": lambda saved: saved["checks"]["tls_off"].update(lines=[8.5]),
            "a check this version does not have": lambda saved: saved["checks"].update(extra={"count": 0, "lines": []}),
            "a missing check": lambda saved: saved["checks"].pop("tls_off"),
            "another check set": lambda saved: saved.update(check_set="dead-signal-defensive-v0"),
            "checks without the name of their set": lambda saved: saved.pop("check_set"),
            "checks on a report with no source": lambda saved: [saved.pop("source_label"), saved.pop("source_sha256")],
        }
        for what, edit in edits.items():
            stored = json.loads(good)
            edit(stored["dead_signal"])
            profile.write_text(json.dumps(stored, indent=2))
            try:
                unchanged("tampered")
            except AssertionError as error:
                raise AssertionError(f"shown with {what}: {error}") from error
        profile.write_bytes(good)
        unchanged("shown")
        assert [path.name for path in saved_folder.iterdir()] == ["source-review.json"]
        assert list(home.rglob("dead-signal-report-*")) == [saved_folder]
    print("GODOT_DEAD_SIGNAL_DESKTOP_OK")


if __name__ == "__main__":
    main()
