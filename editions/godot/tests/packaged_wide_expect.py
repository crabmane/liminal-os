"""The long document and the wide folder chosen in fixtures/packaged-wide.json, and what the profile must hold
after each step that saves.

Shared by packaged_wide_source_smoke.py, which runs the journey on the source scene, and by
packaged_wide_linux.py and packaged_wide_windows.py, which run it on the packaged apps.

ABYSSAL is given tides.txt, which is longer than eight Archive notes and has one line longer than
a note. It is read once and deleted. A word is looked for in what is held, and of its parts only two are
saved: the one with most of the found lines, reached from the search, and the one that starts inside the long line.

After a restart DEAD SIGNAL is given the folder coast. It has a file longer than a review opens, one longer
than a search opens, one subfolder more than a listing offers, and a subfolder with one file more than
a listing names. One word is looked for in all of it, its lines are shown, and then every found line of the
long file. The files are deleted, and the same search again finds nothing.

Reading, searching and showing must save nothing. The profile may hold no line of a file but the two notes, and no path.
"""
import copy
import json
from pathlib import Path

import packaged_chosen_expect as chosen
from packaged_folder_expect import PART, exact, work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-wide.json").read_text(encoding="utf-8"))
LONG, FIND = "tides.txt", "beacon"
FOLDER, KEEPER, OVER, WORD = "coast", "keeper.md", "over.txt", "lantern"
BAYS, DAYS = 25, 65  # With log, two subfolders more than a listing offers; one file more than it names.
REVIEWED, SEARCHED, KEPT, SHOWN, LEAD = 8192, 65536, 8, 120, 30  # The app's limits; a test holds them to its source.

TIDES = [f"Tide {number:05} turns at the old pier while the gulls wait." for number in range(1, 5001)]
for _at, _words in ((700, "The Beacon on the point was lit at dusk."), (4000, "At dawn the beacon went out."), (4001, "Nobody lit the BEACON again.")):
    TIDES[_at - 1] = _words
TIDES.insert(1200, "The long " + "swell " * 7000 + "ends here.")

WATCH = [f"Hour {number:03}: calm sea, clear sky, the glass steady and nothing to tell." for number in range(1, 151)]
for _at in (3, 9, 20, 31, 44, 58, 73, 90, 104, 119, 133, 150):
    WATCH[_at - 1] = f"Hour {_at:03}: the lantern was trimmed."
WATCH[19] = "Hour 020: " + "fog, " * 40 + "and only the Lantern seen" + ", still fog" * 12 + "."

FILES = {
    LONG: "\n".join(TIDES) + "\n",
    f"{FOLDER}/{KEEPER}": "\n".join(WATCH) + "\n",
    f"{FOLDER}/{OVER}": "lantern\n" + "x" * (SEARCHED - 7),
    **{f"{FOLDER}/bay{number:02}/note.txt": "The lantern is lit.\n" if number == BAYS else "Nothing to tell.\n" for number in range(1, BAYS + 1)},
    **{f"{FOLDER}/log/day{number:02}.txt": "Lantern out at four.\n" if number == DAYS else "All quiet.\n" for number in range(1, DAYS + 1)},
}


def put(folder):
    """Write the files as they are told above, byte for byte, with the folders they are in."""
    for name, text in FILES.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.encode())
    return folder


remove = chosen.remove


def parts():
    """The long document as the app must cut it: (first line, last line, text, whether it starts inside its first line).
    Whole lines go in as long as they fit. A line that fits no part starts one, and is cut after the last space that fits."""
    found, held, first, line = [], "", 1, 0
    for line, words in enumerate(FILES[LONG].splitlines(keepends=True), 1):
        if held and len(held + words) > PART:
            found.append((first, line - 1, held, bool(found) and not found[-1][2].endswith("\n")))
            held, first = "", line
        held += words
        while len(held) > PART:
            fits = held.rfind(" ", 0, PART) + 1
            found.append((first, line, held[:fits], bool(found) and not found[-1][2].endswith("\n")))
            held, first = held[fits:], line
    found.append((first, line, held, bool(found) and not found[-1][2].endswith("\n")))
    return found


def note(number):
    """The title the app gives this part of the long document."""
    return f"Imported {LONG}, part {number} of {len(parts())}"


def beacons():
    """Every found line of the document: (part, line of the part, line of the file, its words)."""
    return [(number, at - first + 1, at, TIDES[at - 1]) for number, (first, last, _, _) in enumerate(parts(), 1)
            for at in range(first, last + 1) if FIND in TIDES[at - 1].lower()]


def saved():
    """The two parts that are kept, in the order they are saved: the one with most found lines, then the one that starts inside a line."""
    rows = [number for number, *_ in beacons()]
    return max(set(rows), key=rows.count), next(number for number, part in enumerate(parts(), 1) if part[3])


def lanterns(text):
    """The numbered lines of a file that hold the word."""
    return [(number, line) for number, line in enumerate(text.split("\n"), 1) if WORD in line.lower()]


def cut(line):
    """What a line shows beside the others: whole, or the part around the word, with where that part is."""
    if len(line) <= SHOWN:
        return "", line
    start = min(max(line.lower().index(WORD) - LEAD, 0), len(line) - SHOWN)
    return f", characters {start + 1} to {start + SHOWN} of {len(line)}", line[start:start + SHOWN]


def after(effect, before, _found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    kept = saved()
    if effect not in ("found part", "cut part"):
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    at = ("found part", "cut part").index(effect)
    assert list(want["notes"]) == [note(number) for number in kept[:at]], list(want["notes"])
    want["notes"][note(kept[at])] = parts()[kept[at] - 1][2]
    # Python takes 1 for true; the app does not.
    assert _found != want or exact(_found) == exact(want), "A true or false was saved as a number."
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert end["notes"] == {note(number): parts()[number - 1][2] for number in saved()}, "The two notes are not the two parts."
    kept = json.dumps({**end, "notes": sorted(end["notes"])}, ensure_ascii=False).lower()
    words = [WORD, FIND, FOLDER, KEEPER, OVER, "bay2", "day6", "swell", "gulls", "/files", "\\files"]
    assert not [word for word in words if word in kept], f"The profile kept words of a file, a name that was only searched, or a path: {kept}"
    steps = [step for part in ("first", "restart") for step in FIXTURE[part]]
    inside = {name: text for name, text in FILES.items() if name.startswith(FOLDER + "/")}
    found = {name: len(lanterns(text)) for name, text in inside.items() if len(text) <= SEARCHED and lanterns(text)}
    return {"document_bytes": len(FILES[LONG]), "parts": len(parts()), "parts_kept": len(end["notes"]), "document_lines_found": len(beacons()),
            "files_searched": len(inside) - 1, "not_read": 1, "lines_found": sum(found.values()), "files_found": len(found),
            "chosen": sum(step["key"] == "choose" for step in steps), "cancelled": sum(step["key"] == "cancel" for step in steps)}
