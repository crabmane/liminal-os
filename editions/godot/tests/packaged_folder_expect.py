"""The folder and the long document chosen in fixtures/packaged-folder.json, and what the profile must hold
after each step that saves.

Shared by packaged_folder_source_smoke.py, which runs the journey on the source scene, and by
packaged_folder_linux.py and packaged_folder_windows.py, which run it on the packaged apps.

DEAD SIGNAL is given the folder harbor. It lists the names in it and below, one listed file is
read on a second yes and counted, and two words are looked for in every listed file. log.md is
listed and then deleted before it is read, so it must be refused. ABYSSAL is given pilot.md,
which is longer than one Archive note may be: it is read once, in two parts, and deleted, and
each part is then reviewed and saved as a note of its own.

Listing, searching and refusing must save nothing. What a search finds is worked out here from the
files, and so are the two parts. The profile may hold no other line of a file, and no path.
"""
import copy
import json
from pathlib import Path

import packaged_chosen_expect as chosen
from packaged_evidence_expect import stamp
from packaged_upgrade import exact
import packaged_work_expect as work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-folder.json").read_text(encoding="utf-8"))
FOLDER, TOP, GONE, COUNTED, OTHER, LONG = "harbor", "lamps.py", "log.md", "quay/crane.gd", "chart.bin", "pilot.md"
PART = 32768  # The most bytes one Archive note may have.
WORDS = ("lamp", "hook")  # What is looked for: a line counts when it holds either.
FILES = {
    f"{FOLDER}/{TOP}": 'lamps = 4\n# TODO: ask who lit the Lamp\nprint("dusk")\nhooks = lamps\n',
    f"{FOLDER}/{GONE}": "The night was quiet.\n",
    f"{FOLDER}/{OTHER}": "not a source file, lamp\n",
    f"{FOLDER}/{COUNTED}": "# Lift the café crates\nvar hook = 2\nfunc lift(): return hook # FIXME\n",
    LONG: "".join(f"Line {number:04} of the pilot book: the tide turns by the old pier.\n" + "Slack water at noon.\n" * (number == 2) + "Moor at the green buoy.\n" * (number == 700)
                  for number in range(1, 721)),
}


def put(folder):
    """Write the files as they are told above, byte for byte, with the folders they are in."""
    for name, text in FILES.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.encode())
    return folder


remove = chosen.remove


def parts(text):
    """Cut a text at line ends into the fewest parts, filled in order, that fit an Archive note: (first line, last line, text)."""
    found, lines = [], text.splitlines(keepends=True)
    start = 0
    while start < len(lines):
        end = max(end for end in range(start + 1, len(lines) + 1) if sum(len(line.encode()) for line in lines[start:end]) <= PART)
        found.append((start + 1, end, "".join(lines[start:end])))
        start = end
    return found


def note(number):
    """The title the app gives this part of the long document."""
    return f"Imported {LONG}, part {number} of {len(parts(FILES[LONG]))}"


def holds():
    """The lines of each listed file that hold one of the words, in the order the app lists the files."""
    found = {}
    for name in (GONE, TOP, COUNTED):
        lines = [(number, line) for number, line in enumerate(FILES[f"{FOLDER}/{name}"].split("\n"), 1) if any(word in line.lower() for word in WORDS)]
        if lines:
            found[name] = lines
    return dict(sorted(found.items(), key=lambda row: ("/" in row[0], row[0])))


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new time is read, and checked."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    if effect == "count":
        assert before is None, "The count is the first thing saved."
        text = FILES[f"{FOLDER}/{COUNTED}"]
        want["dead_signal"] = {**chosen.counts(text), **chosen.checks(text), "source_label": COUNTED, "source_sha256": chosen.digest(text),
                               "utc": stamp(found["dead_signal"]["utc"], since)}
    elif effect in ("part 1", "part 2"):
        number = int(effect[-1])
        assert want["dead_signal"] and list(want["notes"]) == [note(one) for one in range(1, number)], list(want["notes"])
        want["notes"][note(number)] = parts(FILES[LONG])[number - 1][2]
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert "".join(end["notes"][note(number)] for number in (1, 2)) == FILES[LONG] and len(end["notes"]) == 2, "The two notes are not the document."
    review, kept = end["dead_signal"], json.dumps({**end, "notes": {}}, ensure_ascii=False)
    words = ["hook", "lamp", "crates", "dusk", "night", "Line 0", "/files", "\\files", FOLDER, TOP, GONE, OTHER]
    assert not [word for word in words if word in kept], f"The profile kept words of a file, a name that was only listed, or a path: {kept}"
    steps = [step for part in ("first", "restart") for step in FIXTURE[part]]
    return {"counted": review["source_label"], "lines_counted": int(review["line_count"]), "lines_found": sum(map(len, holds().values())), "refused": 2,
            "parts": len(end["notes"]), "part_bytes": [len(body.encode()) for body in end["notes"].values()],
            "chosen": sum(step["key"] == "choose" for step in steps), "cancelled": sum(step["key"] == "cancel" for step in steps)}
