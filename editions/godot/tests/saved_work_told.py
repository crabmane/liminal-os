"""What a screen reader must be told on each page of fixtures/saved-work.json.

The profile there holds notes, a finished and a waiting task, a chat, a memory, permissions, a
traveler, a field observation, room plans, a handoff and a brief, a count, citations, a story,
focus sessions, a draft and a carriage desk. `faults` compares one page of the fixture's tour
with everything the application offered from outside while that page was up. It is used by
saved_work_told_x11_smoke.py on the source scene and by packaged_told_linux.py on the packaged app.
"""
from collections import Counter
import json
from pathlib import Path
import re

from screen_reader_bus import TEXT_FIELD

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "saved-work.json").read_text(encoding="utf-8"))
HOME = "Multiverse World Directory"
QUOTED = "Quoted. Not the application's own words."
LABELS = (29, 116)
SCROLL_BAR = 48


def plain(text):
    return " ".join(text.split())


def faults(stop, rows):
    """What is told differently on this page, or not at all; empty when all of it is told."""
    wrong = []
    names = [plain(row["name"]) for row in rows]
    boxes = {row["name"]: row["text"] for row in rows if row["role"] == TEXT_FIELD}
    for text in [stop["title"], *stop.get("told", [])]:
        if plain(text) not in names:
            wrong.append(f"not told: {text}")
    for text in stop.get("within", []):
        if not any(plain(text) in name for name in names):
            wrong.append(f"in nothing that is told: {text}")
    for text in stop.get("quoted", []):
        if not any(name == plain(text) and row["more"] == QUOTED for name, row in zip(names, rows)):
            wrong.append(f"not told as a quote: {text}")
    for name, text in stop.get("boxes", {}).items():
        if boxes.get(name) != text:
            wrong.append(f"the box '{name}' is told as {boxes.get(name)!r}, not {text!r}; the boxes told: {sorted(boxes)}")
    for name, texts in stop.get("inside", {}).items():
        wrong += [f"not in the box '{name}': {text}" for text in texts if text not in boxes.get(name, "")]
    for name, on in stop.get("switches", {}).items():
        if [row["on"] for row in rows if row["name"] == name] != [on]:
            wrong.append(f"the switch '{name}' is not told as {'on' if on else 'off'}")
    takers = [row for row in rows if row["can_focus"] and row["role"] not in (*LABELS, SCROLL_BAR)]
    wrong += [f"takes the keyboard without a name: role {row['role']}" for row in takers if not re.search(r"\w", row["name"])]
    wrong += [f"{count} things here take the keyboard under one name: {name}" for name, count in Counter(row["name"] for row in takers).items() if count > 1 and name]
    return wrong
