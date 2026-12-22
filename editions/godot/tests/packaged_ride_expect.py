"""What the train-ride key rehearsals expect, shared by the source check and the packaged run.

fixtures/packaged-ride.json names, for each step, the watched part of the profile that must be
on disk afterwards. A ride is saved with the device clock's reading, which no fixture can name
ahead of time, so the fixture writes "time" for a reading and "due" for a ride's arrival time.
shaped() turns what was really saved into that form, after checking that every reading was
taken during the run, that the log's readings never go backwards, that a ride is due twelve
seconds after it started, that a ride under way began at its own "departed" row, that an
arrival was saved no sooner than the ride was due and a cancellation before it was. follows()
says whether one saved travel record could have come from another by exactly one boarding,
cancellation or arrival of one rider.
"""
import json
from pathlib import Path

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-ride.json").read_text(encoding="utf-8"))
WATCHED = FIXTURE["watched"]
NAMED_KEYS = ("F6", "Tab", "Return")
RIDE_SECONDS = 12.0
# An arrival is saved by the app's one-second clock, so it may be this much later than due.
LATE = 10.0
HOME = {"world": "mall", "ride": {}}


def keys(step):
    """The step's key presses in order, by xdotool's names; none for a step that only waits."""
    if "wait" in step:
        return []
    return [step["key"]] * step["times"]


def want(step):
    """The watched part of the profile the fixture expects on disk after the step."""
    return FIXTURE["states"][step["saved"]]


def watched(whole):
    """The watched part of a whole profile; None where there is no profile."""
    if whole is None:
        return None
    return {field: whole.get(field) for field in WATCHED}


def _reading(value, low, high, what):
    number = isinstance(value, (int, float)) and not isinstance(value, bool)
    assert number and low <= value <= high, f"{what} is {value!r}, not a clock reading between {low} and {high}."
    return value


def shaped(part, low, high):
    """The watched part with each clock reading replaced by "time" and each arrival time by
    "due". Raises AssertionError when a reading was not taken between low and high (a second of
    slack either side), when the log goes back in time, or when a ride and the log disagree."""
    if part is None:
        return None
    out = json.loads(json.dumps(part))
    travel = out.get("multiverse")
    if not isinstance(travel, dict) or not travel:
        return out
    left = {}
    last = low - 1
    for row in travel.get("log") or []:
        at = _reading(row.get("at"), last, high + 1, f"The time of {row.get('rider')} {row.get('name')}")
        last = at
        rider, name = row.get("rider"), row.get("name")
        if name == "departed":
            assert rider not in left, f"{rider} departed twice with no arrival or cancellation between."
            left[rider] = at
        else:
            assert rider in left, f"{rider} {name} with no departure before it."
            rode = at - left.pop(rider)
            if name == "arrived":
                assert RIDE_SECONDS - 0.1 <= rode <= RIDE_SECONDS + LATE, f"{rider} arrived {rode:.2f} s after departing; a ride takes {RIDE_SECONDS:g} s."
            else:
                assert name == "cancelled" and 0 <= rode < RIDE_SECONDS, f"{rider} {name} {rode:.2f} s after departing."
        row["at"] = "time"
    for rider, row in (travel.get("visitors") or {}).items():
        ride = row.get("ride") if isinstance(row, dict) else None
        if ride:
            started = _reading(ride.get("started"), low - 1, high + 1, f"The start of {rider}'s ride")
            assert left.get(rider) == started, f"{rider}'s ride started at {started}, but the log's open departure is {left.get(rider)}."
            due = ride.get("arrives")
            assert isinstance(due, (int, float)) and abs(due - started - RIDE_SECONDS) < 0.01, f"{rider}'s ride from {started} is due at {due!r}."
            ride["started"], ride["arrives"] = "time", "due"
        else:
            assert rider not in left, f"The log has {rider} departed, but no ride is saved."
    assert set(left) <= set(travel.get("visitors") or {}), f"The log has riders with no saved place: {sorted(left)}."
    return out


def _travel(part):
    return (part or {}).get("multiverse") or {}


def follows(before, after):
    """True when after's travel record is before's with exactly one more log row, and only
    that row's rider moved, the way that row says: boarded where they stood, stayed where they
    stood on a cancellation, or stepped off at the ride's destination. Both are watched parts
    as really saved, with their clock readings. A missing record has everyone at the mall."""
    was, now = _travel(before), _travel(after)
    old, rows = list(was.get("log") or []), list(now.get("log") or [])
    if len(rows) != len(old) + 1 or rows[:-1] != old or now.get("sites") != (was.get("sites") or {}):
        return False
    row = rows[-1]
    then, here = dict(was.get("visitors") or {}), dict(now.get("visitors") or {})
    if not isinstance(here.get(row.get("rider")), dict):
        return False
    if any(place != then.get(rider, HOME) for rider, place in here.items() if rider != row["rider"]) or set(then) - set(here):
        return False
    stood, stands = then.get(row["rider"], HOME), here[row["rider"]]
    if row.get("name") == "departed":
        ride = stands.get("ride") or {}
        return (not stood["ride"] and stands.get("world") == stood["world"] == row.get("world")
                and bool(ride) and ride.get("started") == row.get("at"))
    if row.get("name") == "cancelled":
        return bool(stood["ride"]) and stands == {"world": stood["world"], "ride": {}} and row.get("world") == stood["world"]
    if row.get("name") == "arrived":
        return bool(stood["ride"]) and stands == {"world": stood["ride"].get("to"), "ride": {}} and row.get("world") == stood["ride"].get("to")
    return False


def only(before, after, part):
    """True when two whole profiles differ in the named part and in nothing else."""
    rest = lambda whole: {field: value for field, value in whole.items() if field != part}
    return rest(before) == rest(after) and before.get(part) != after.get(part)
