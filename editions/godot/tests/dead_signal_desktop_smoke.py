"""Review one note, one pasted snapshot and one selected file in DEAD SIGNAL through the desktop.

Every step is a separate desktop process that presses its own buttons. One profile writes an
Archive note, rides the two real twelve-second trains to DEAD SIGNAL and opens the local review
terminal from the World Directory. It reviews the note, restarts, has the terminal refuse
labels that are not plain relative names, an empty paste and a cancelled paste, reviews one
pasted snapshot, and reviews one file it was pointed at after files that are too large, hidden
or of another kind were refused. Between steps the saved profile is compared: a review changes
the report only, the report holds counts, a label and a hash but none of the reviewed text,
and the reviewed files are left exactly as they were. Then four files, and later eight, are
gathered and approved together. After a restart the report says where each thing was counted,
files are checked against it, and it is saved as a file. The driver counts every text itself.
The native file chooser has no window headless, so its answer, a path, is given for it.

Source reviews also run four fixed defensive text checks. The report names the check set and,
for each check, a count and line numbers, never the matched text. One pasted snapshot has more
matching lines than a report lists. One selected file holds each kind of line the checks look
for beside lines that only look alike; its report is saved as a file that must equal the
previewed report. Then the saved report is edited on disk in ways this version could not have
written, and each time the terminal must show no report and write nothing.

A set of several files gets the same four checks, file by file. One of the four gathered files
is the one that holds each kind of line; the other three match nothing, and the terminal says
so for each. A set saved before sets were checked is still shown and says that it was not
checked. A set with the checks on some files only, or with a file's check results as this
version could not have written them, is not shown.
No model, no network, no shell and no user file.
"""
import hashlib
import json
import os
from pathlib import Path
import re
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


# A carriage return at each end, a line with two TODOs, one line of exactly 100 characters and one of 101.
NOTES = "# SET_MARKER_12 notes\r\nTODO: one, TODO two\r\n" + "y" * 100 + "\r\n" + "z" * 101 + "\r\nnot a todolist\r\n"
LONG = "\n".join(["# TODO SET_MARKER_35"] * 45 + ["  export NAME = 1", "== no", "#no heading"])
KINDS = ("headings", "todos", "fixmes", "long_lines", "assignment_lines")


def counted(text):
    """What a report must hold for one text: worked out here, not by the app."""
    found = {kind: [] for kind in KINDS}
    lines = text.split("\n")
    for number, line in enumerate(lines, 1):
        line = line.removesuffix("\r")
        found["headings"] += [number] * bool(re.match(r"#{1,6}[ \t]+\S", line.strip()))
        found["todos"] += [number] * len(re.findall(r"\btodo\b", line, re.I))
        found["fixmes"] += [number] * len(re.findall(r"\bfixme\b", line, re.I))
        found["long_lines"] += [number] * (len(line) > 100)
        found["assignment_lines"] += [number] * bool(re.match(r"(export[ \t]+)?[A-Za-z_]\w*[ \t]*=", line.strip(), re.A))
    return {"line_count": len(lines), **{kind: len(where) for kind, where in found.items()},
            "lines": {kind: sorted(set(where))[:40] for kind, where in found.items()}}


def snapshot(label, text):
    return {**counted(text), "source_label": label, "source_sha256": hashlib.sha256(text.encode()).hexdigest()}


def part(label, text, **found):
    """One file of a set: its counts, and what the four checks found in it, given by hand."""
    return {**snapshot(label, text), "check_set": CHECK_SET, "checks": checks(**found)}


SET_HELP = ("Each file was checked against four fixed text patterns, one line at a time. A line number is a place "
            "for a person to read, not a confirmed problem, and no match is not proof that a file is safe.")
UNCHECKED = ("This report was saved before a set of files was checked against the four fixed text patterns. "
             "Review the files again to check them.")
NO_MATCH = "No line matches the four patterns."


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/dead_signal_desktop_stage.gd", "--", "--dead-signal-desktop-stage"]

    glance = []

    def desktop(env, *stage):
        result = subprocess.run(stage_script + list(stage), env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert result.returncode == 0 and f"DEAD_SIGNAL_DESKTOP_OK:{stage[0]}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr
        glance.extend(json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("DEAD_SIGNAL_DESKTOP_SEEN:"))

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

        def report(stored, want):
            saved = dict(stored["dead_signal"])
            utc = saved.pop("utc")
            assert len(utc) == 20 and utc.endswith("Z"), utc
            assert saved == want, (want, saved)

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
        report(noted, counted(note))
        assert [noted["dead_signal"][kind] for kind in KINDS] == [2, 2, 1, 1, 2]
        assert without(noted, "dead_signal", "multiverse") == without(prepared, "dead_signal", "multiverse")
        arrived = noted["multiverse"]

        # After a restart: bad labels, an empty paste and a cancelled paste save nothing.
        unchanged("refused")

        # One pasted snapshot. The report names its label and hash and holds none of its text.
        desktop(env, "source")
        pasted = read()
        report(pasted, {**snapshot("src/app.gd", SNIPPET), "check_set": CHECK_SET, "checks": checks(credential_like=[2])})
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
        report(filed, {**snapshot("door.gd", DOOR), "check_set": CHECK_SET, "checks": checks()})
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
        report(many, {**snapshot("src/many.py", MANY), "check_set": CHECK_SET, "checks": checks(runs_commands=range(1, 65), runs_commands_count=70)})
        assert without(many, "dead_signal") == without(noted, "dead_signal")
        assert not list(home.rglob("dead-signal-report-*")), "a review alone wrote a report file"

        # One file with each kind of line. The report holds line numbers and none of the text,
        # and the file saved from the preview is that report.
        desktop(env, "checks", str(folder / "review.py"))
        reviewed = read()
        report(reviewed, {**snapshot("review.py", REVIEW), "check_set": CHECK_SET,
                          "checks": checks(credential_like=[2, 4], runs_commands=[9, 11, 13], plain_http=[5], tls_off=[8])})
        assert without(reviewed, "dead_signal") == without(noted, "dead_signal")
        saved_folder, = home.rglob("dead-signal-report-*")
        assert saved_folder.parent == profile.parent and len(saved_folder.name) == len("dead-signal-report-") + 24
        saved, = saved_folder.iterdir()
        assert saved.name == "source-review.json" and json.loads(saved.read_bytes()) == reviewed["dead_signal"]
        assert hashlib.sha256(saved.read_bytes()).hexdigest() == glance.pop()["preview_sha256"], "the saved file is not the text that was shown"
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

        # Several files are gathered, looked at, refused, left out and discarded. Nothing is saved
        # anywhere, and a set that was gathered but not approved is gone after a restart.
        def beside():
            inside = [path.relative_to(profile.parent) for path in profile.parent.rglob("*")]
            return sorted(str(path) for path in inside if path.parts[0] != "logs")

        def nowhere():
            for path in home.rglob("*"):
                if path.is_file():
                    text = path.read_bytes()
                    assert not any(mark in text for mark in (b"_MARKER_", str(folder).encode())), path

        (folder / "notes.txt").write_bytes(NOTES.encode())
        (folder / "long.py").write_text(LONG)
        paths = [str(folder / name) for name in ("door.gd", "notes.txt", "long.py")]
        before = beside()
        unchanged("gather", *paths)
        unchanged("forgotten")
        assert beside() == before
        nowhere()

        def whole(parts):
            return {"files": parts, **{key: sum(part[key] for part in parts) for key in ("line_count", *KINDS)}}

        # One approval counts all four and checks each: a report for each, with what the four
        # patterns matched in it, and totals that are the sums of the counts.
        desktop(env, "set", *paths, str(folder / "review.py"))
        gathered = read()
        parts = [part("src/door.gd", DOOR), part("notes.txt", NOTES), part("long.py", LONG),
                 part("review.py", REVIEW, credential_like=[2, 4], runs_commands=[9, 11, 13], plain_http=[5], tls_off=[8])]
        report(gathered, whole(parts))
        assert "CHECK_MARKER_63" not in profile.read_text() and "eval" not in profile.read_text()
        assert parts[1]["lines"] == {"headings": [1], "todos": [2], "fixmes": [], "long_lines": [4], "assignment_lines": []}
        assert parts[1]["todos"] == 2
        assert parts[2]["todos"] == 45 and parts[2]["lines"]["todos"] == list(range(1, 41)), parts[2]
        assert without(gathered, "dead_signal") == without(noted, "dead_signal")

        # After a restart: where each thing is, the same file told from one that changed, and the
        # report saved as one file with exactly the text shown. The profile stays as it was.
        unchanged("trace", *paths)
        added = [name for name in beside() if name not in before]
        assert len(added) == 2 and re.fullmatch(r"dead-signal-report-[0-9a-f]{24}/source-review\.json", added[1]), added
        assert json.loads((profile.parent / added[1]).read_text()) == gathered["dead_signal"]
        nowhere()

        # What the terminal shows, word for word, for a report put in the profile by hand.
        def shown(told):
            stored = json.loads(json.dumps(gathered))
            stored["dead_signal"] = told
            profile.write_text(json.dumps(stored))
            unchanged("glance")
            return glance.pop()

        # Reports from before line numbers, of a note and of a file, still show their counts.
        blank = shown({})
        utc = "2026-01-02T03:04:05Z"
        for text, source in ((note, {}), (DOOR, {"source_label": "door.gd", "source_sha256": hashlib.sha256(DOOR.encode()).hexdigest()})):
            counts = {key: value for key, value in counted(text).items() if key != "lines"}
            seen = shown({"utc": utc, **counts, **source})
            assert seen["labels"] == [
                f"Last report · {utc} UTC",
                "Lines: {line_count} · headings: {headings} · long lines: {long_lines}\n"
                "TODO: {todos} · FIXME: {fixmes} · assignment-like lines: {assignment_lines}".format(**counts),
                "These are local text counts, not vulnerabilities or verified secrets. The report stores no source text.",
                *(["Source label: {source_label}\nSnapshot SHA-256: {source_sha256}".format(**source)] if source else []),
                *blank["labels"]], seen
            traced = ["Preview report for copying", "Check a file against this report"] if source else []
            assert seen["buttons"] == traced + blank["buttons"], seen

        # One this build cannot read whole is not shown at all, and the terminal says so.
        refused = {"labels": ["This build cannot read the last report, so it is not shown. The next review replaces it.", *blank["labels"]],
                   "buttons": blank["buttons"]}

        def but(change):
            told = json.loads(json.dumps(gathered["dead_signal"]))
            change(told)
            return told

        # A set from before sets were checked is still shown, and says that it was not checked.
        nine = [snapshot(f"part-{number}.gd", DOOR) for number in range(9)]
        old = shown({"utc": utc, **whole(nine[:8])})["labels"]
        assert old[0] == f"Last report · {utc} UTC" and old.count(UNCHECKED) == 1, old
        assert SET_HELP not in old and NO_MATCH not in old, old
        new = shown({"utc": utc, **whole([part(f"part-{number}.gd", DOOR) for number in range(8)])})["labels"]
        assert new.count(SET_HELP) == 1 and new.count(NO_MATCH) == 8 and UNCHECKED not in new, new
        broken = {
            "a total that is not the sum": but(lambda told: told.update(todos=told["todos"] + 1)),
            "no files": {"utc": utc, **whole([])},
            "nine files": {"utc": utc, **whole(nine)},
            "two files with one label": {"utc": utc, **whole([nine[0], nine[0]])},
            "a file without its lines": but(lambda told: told["files"][0].pop("lines")),
            "a file without its hash": but(lambda told: told["files"][0].pop("source_sha256")),
            "a line after the last": but(lambda told: told["files"][0]["lines"].update(headings=[5])),
            "a line before the first": but(lambda told: told["files"][0]["lines"].update(headings=[0])),
            "half a line": but(lambda told: told["files"][0]["lines"].update(headings=[1.5])),
            "lines out of order": but(lambda told: told["files"][2]["lines"]["todos"].reverse()),
            "a line missing": but(lambda told: told["files"][0]["lines"].update(headings=[])),
            "a line too many": but(lambda told: told["files"][0]["lines"].update(fixmes=[2, 3])),
            "lines that are not a list": but(lambda told: told["files"][0]["lines"].update(todos="none")),
            "a TODO that is nowhere": but(lambda told: told["files"][1]["lines"].update(todos=[])),
            "a kind of line this build does not know": but(lambda told: told["files"][0]["lines"].update(other=[])),
            "a part this build does not know": but(lambda told: told.update(findings=["x"])),
            "a part of a file this build does not know": but(lambda told: told["files"][0].update(findings=["x"])),
            "a part of one text this build does not know": {"utc": utc, **snapshot("door.gd", DOOR), "findings": ["x"]},
            "pattern checks on some files of a set only": but(lambda told: [told["files"][0].pop("check_set"), told["files"][0].pop("checks")]),
            "a file's checks without the name of their set": but(lambda told: told["files"][0].pop("check_set")),
            "another check set in a file": but(lambda told: told["files"][3].update(check_set="dead-signal-defensive-v0")),
            "a matched line past the end of its file": but(lambda told: told["files"][3]["checks"]["plain_http"].update(lines=[15])),
            "a file's match count that disagrees with its lines": but(lambda told: told["files"][3]["checks"]["tls_off"].update(count=2)),
            "a part of a file's check this build does not know": but(lambda told: told["files"][3]["checks"]["tls_off"].update(text="x")),
            "a file with a check missing": but(lambda told: told["files"][1]["checks"].pop("tls_off")),
            "pattern checks beside the totals of a set": but(lambda told: told.update(check_set=CHECK_SET, checks=checks())),
        }
        for what, told in broken.items():
            seen = shown(told)
            assert seen == refused, (what, seen)

        # A full set of eight, over a report that could not be read: two files of one name, and a
        # text pasted from a file with Windows line ends, which a text field drops.
        for name, text in {"a": "limit = 1", "b": "limit = 2"}.items():
            (folder / name).mkdir()
            (folder / name / "util.py").write_text(text)
        paths = [str(folder / name) for name in ("a/util.py", "b/util.py", "notes.txt")]
        desktop(env, "eight", *paths)
        report(read(), whole([part("a/util.py", "limit = 1"), part("b/util.py", "limit = 2"),
                              part("win/notes.txt", NOTES.replace("\r", "")),
                              *(part(f"part-{number}.gd", f"part = {number}") for number in range(5))]))
        unchanged("names", *paths)
        nowhere()
    print("GODOT_DEAD_SIGNAL_DESKTOP_OK")


if __name__ == "__main__":
    main()
