"""What the profile must hold after each step of fixtures/packaged-nights.json, worked out here.

Shared by packaged_nights_source_smoke.py, which runs the journey on the source scene, and by the
Linux, Windows and macOS runs of the packaged app. A step names what is done on the page of Night
Shift, as `approve` with a sample, a start and a number of nights, `cancel` with a shift or with a
`series`, `run` for what the app does by itself once a start is due, or `clear` on the page of the
sample checks; `after` returns the whole profile expected then.

A start is what the clock on the wall shows, in seconds, so it cannot be known beforehand. It is
taken from what was saved and held to when the step was sent: 15 seconds after it, or the full
hour after the next one. A shift may be kept as run only once that clock has passed its start.
"""
import copy
import hashlib
import json
from pathlib import Path
import time

import packaged_guides_expect as guides
from packaged_work_expect import EMPTY

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-nights.json").read_text(encoding="utf-8"))
PART = "guide_nights"
START = {"last": 0, "shifts": []}
DAY = 86400
SOON = 15
DRAWN = 120  # The list of full hours may have been drawn this long before one was approved.
RIDE_SECONDS = 12.0  # Half of how long a desk waits for the app to save by itself; here that is a start in 15 seconds.
MISSING = {"single": "docs/start.md", "two": "docs/start.md", "varied": "docs/old-directory.md"}
STARTED = "# Getting Started\n\nWalk from the atrium to the shop.\n"
DOCS = {"single": {"docs/getting-started.md": STARTED},
        "two": {"docs/getting-started.md": STARTED, "docs/quick-start.md": "# Quick Start\n\nOpen the directory to find Customer Service.\n"},
        "varied": {"docs/orientation.md": STARTED, "docs/repair-notes.md": "# Maintenance Notes\n\nFor the facilities team only.\n"}}


def digest(sample):
    """The fingerprint an approval keeps: of the sample's README and its guides, as the app writes them."""
    readme = f"# Closing Shift\n\nThe service desk opens at 11.\n[Opening checklist]({MISSING[sample]})\n"
    return hashlib.sha256((readme + json.dumps(DOCS[sample], separators=(",", ":"), sort_keys=True)).encode()).hexdigest()


def wall(moment):
    """What the clock on the wall shows at this moment, in seconds."""
    return moment + time.localtime(moment).tm_gmtoff


def started(kind, due, since):
    """`due`, if it is this kind of start for a step sent between `since` and now."""
    early, late = wall(since), wall(time.time())
    assert isinstance(due, (int, float)) and due == int(due), due
    if kind == "soon":
        assert early + SOON - 1 <= due <= late + SOON, (kind, due - early, due - late)
    else:
        assert kind == "hour" and due % 3600 == 0 and early + 3600 - DRAWN < due <= late + 7200, (kind, due - early, due - late)
    return int(due)


def step(now, checks, effect, found, since):
    """The Night Shifts and the sample checks after a step that saves; any other step is an error in the journey."""
    now, checks = copy.deepcopy(now), copy.deepcopy(checks)
    what, *rest = effect.split(" ")
    waiting = [row for row in now["shifts"] if row["state"] == "queued"]
    if what == "approve":
        sample, kind, nights = rest[0], rest[1], int(rest[2])
        first, last = int(now["last"]) + 1, int(now["last"]) + nights
        due = started(kind, next(row["due"] for row in found[PART]["shifts"] if row["id"] == first), since)
        assert sample in DOCS and 1 <= nights <= 7 and not any(row["sample"] == sample and row["due"] in range(due, due + nights * DAY, DAY) for row in waiting), effect
        for night in range(nights):
            series = {"id": first, "night": night + 1, "of": nights} if nights > 1 else None
            now["shifts"].append({"id": first + night, "sample": sample, "digest": digest(sample), "due": due + night * DAY, "state": "queued", "check": None, "series": series})
        now["last"] = last
    elif what == "cancel":
        number = int(rest[-1])
        meant = [row for row in waiting if (row["series"] and row["series"]["id"] == number if rest[0] == "series" else row["id"] == number)]
        assert meant and rest in (["series", str(number)], [str(number)]), effect
        for row in meant:
            row["state"] = "cancelled"
    elif what == "run":
        row = min(waiting, key=lambda other: (other["due"], other["id"]))
        assert not rest and wall(time.time()) >= row["due"], (effect, row["due"] - wall(time.time()))
        checks = guides.step(checks, f"run {row['sample']}")
        row.update(state="finished", check=checks["checks"][-1]["id"])
    else:
        assert effect == "clear", effect
        checks = guides.step(checks, "clear")
        now["shifts"] = waiting
    return now, checks


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    now, checks = step(want.get(PART, START), want.get(guides.PART, guides.START), effect, found, since)
    want[PART] = now
    if checks != guides.START or guides.PART in want:
        want[guides.PART] = checks
    return want


def told(end):
    """What the last line says: no check and no Night Shift left, and no other part touched."""
    assert end[PART] == {"last": 4, "shifts": []} and end[guides.PART] == guides.START, (end[PART], end[guides.PART])
    assert {key: value for key, value in end.items() if key not in (PART, guides.PART)} == EMPTY, sorted(end)
    return {"approved": 4, "ran": 1, "cancelled": 3}
