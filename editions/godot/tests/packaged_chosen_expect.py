"""The files chosen in fixtures/packaged-chosen.json, and what the profile must hold after each step
that saves.

Shared by packaged_chosen_source_smoke.py, which runs the journey on the source scene, and by
packaged_chosen_linux.py and packaged_chosen_windows.py, which run it on the packaged apps.
`put` writes the files into a folder of the run. A step may ask for a chooser ("asks"), choose
one of these files in it, cancel it, and name files that are deleted once the step is done.

Two of the four files are kept in some way: harbor.py is counted by DEAD SIGNAL, and letter.md
becomes a note in the Archive through ABYSSAL. HUGEDATA.txt is one byte too long to read, and
gone.txt is deleted between the choice and the reading, so both must be refused with nothing
saved. The first two are deleted before the restart, which must not miss them.

The counts and the lines the four fixed patterns match are worked out here from the text by this
file's own expressions. The report may hold the label, the hash, numbers and a time, so no line of the source and no path.
"""
import copy
import hashlib
import json
from pathlib import Path
import re
import time

from packaged_evidence_expect import stamp
from packaged_upgrade import exact
import packaged_work_expect as work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-chosen.json").read_text(encoding="utf-8"))
COUNTED, KEPT, LONG, GONE = "harbor.py", "letter.md", "HUGEDATA.txt", "gone.txt"
FILES = {
    COUNTED: ('# Count the lanterns\nlanterns = 4\n# TODO: mend the pier light, todo: paint it\nprint(lanterns)  # FIXME: one is out\n'
              'chart = "http://chart.example"\ntide = "' + "wave " * 20 + '"\n'),
    KEPT: "The ferry leaves at dusk.\nBring the café key.\nLanterns: four.\n",
    LONG: "a" * 8193,
    GONE: "Soon deleted.\n",
}
NOTE = "Imported " + KEPT
FOLDER = "a folder"  # What a step asks for where a room wants a whole folder.
SECTIONS = {"DEAD SIGNAL": ["gd", "js", "ts", "py", "md", "txt"], "ABYSSAL": ["md", "txt", "json", "csv"],
            "Crew Quarters": ["json"], "HYPERNET": ["json"]}  # What each chooser may offer.


def put(folder, files=FILES):
    """Write the files as they are told above, byte for byte."""
    folder.mkdir()
    for name, text in files.items():
        (folder / name).write_bytes(text.encode())
    return folder


def remove(folder, step):
    """Delete the files this step names; each must still be there. Windows may hold a file a moment after its chooser closed."""
    for name in step.get("removes", []):
        for left in reversed(range(20)):
            try:
                (folder / name).unlink()
                break
            except PermissionError:
                if not left:
                    raise
                time.sleep(0.25)


def left(folder):
    """The files that are still there. A folder may stay: Windows keeps the one a chooser was last in."""
    return sorted(path for path in folder.rglob("*") if not path.is_dir())


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def counts(text):
    """What DEAD SIGNAL must count, and on which lines."""
    lines = text.split("\n")
    found = {"headings": [], "todos": [], "fixmes": [], "long_lines": [], "assignment_lines": []}
    for number, line in enumerate(lines, 1):
        bare = line.strip()
        found["todos"] += [number] * len(re.findall(r"\btodo\b", line.lower()))
        found["fixmes"] += [number] * len(re.findall(r"\bfixme\b", line.lower()))
        found["headings"] += [number] * bool(re.match(r"#{1,6}[ \t]", bare))
        found["long_lines"] += [number] * (len(line) > 100)
        found["assignment_lines"] += [number] * bool(re.match(r"[a-z]+ =", bare))
    return {"line_count": len(lines), **{name: len(places) for name, places in found.items()},
            "lines": {name: sorted(set(places)) for name, places in found.items()}}


def checks(text):
    """What the four fixed text patterns must match, by simpler expressions that fit the texts used here."""
    patterns = {"credential_like": r"(?i)(password|passwd|secret|token|api_?key|private_?key)\w*[\"']?\s*[:=]+\s*[\"'][^\"']{4,}[\"']",
                "runs_commands": r"\b(eval|exec|system|popen|spawn)\w*\s*\(|\bsubprocess\b", "plain_http": r"(?i)http://(?!localhost|127\.0\.0\.1)",
                "tls_off": r"(?i)verify\s*=\s*false|cert_none|--insecure"}
    found = {name: [number for number, line in enumerate(text.split("\n"), 1) if re.search(pattern, line)] for name, pattern in patterns.items()}
    return {"check_set": "dead-signal-defensive-v1", "checks": {name: {"count": len(lines), "lines": lines} for name, lines in found.items()}}


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new time is read, and checked."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    if effect == "count":
        assert before is None, "The count is the first thing saved."
        want["dead_signal"] = {**counts(FILES[COUNTED]), **checks(FILES[COUNTED]), "source_label": COUNTED, "source_sha256": digest(FILES[COUNTED]),
                               "utc": stamp(found["dead_signal"]["utc"], since)}
    elif effect == "keep":
        assert want["dead_signal"] and want["notes"] == {}, want
        want["notes"] = {NOTE: FILES[KEPT]}
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert end["notes"] == {NOTE: FILES[KEPT]}, end["notes"]
    review, kept = end["dead_signal"], json.dumps(end, ensure_ascii=False)
    words = ["lanterns = 4", "pier light", "wave wave", "chart.example", "Soon deleted", "aaaaaaaa", "/files", "\\files", LONG, GONE]
    assert not [word for word in words if word in kept], f"The profile kept words of a chosen file, or a path: {kept}"
    steps = [step for part in ("first", "restart") for step in FIXTURE[part]]
    return {"counted": review["source_label"], "lines_counted": int(review["line_count"]), "kept_as_note": 1, "refused": 2,
            "chosen": sum(step["key"] == "choose" for step in steps), "cancelled": sum(step["key"] == "cancel" for step in steps)}
