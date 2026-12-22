"""What the POOLNET key rehearsals expect, shared by the source check and the packaged run.

fixtures/packaged-poolnet.json names, for each step, the watched part of the profile that must
be on disk afterwards. A focus session is saved with the device clock's reading, which no
fixture can name ahead of time, so the fixture writes "time" for a reading and "elapsed" for
the seconds between a session's two readings. shaped() turns what was really saved into that
form, after checking every reading was taken during the run and every elapsed count is the
difference of its two readings. follows() says whether one saved set of sessions could have
come from another by starting or ending exactly one session.
"""
import json
from pathlib import Path

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-poolnet.json").read_text(encoding="utf-8"))
WATCHED = FIXTURE["watched"]
NAMED_KEYS = ("F6", "Tab", "Return", "Right", "Escape", "End")
LETTERS = "abcdefghijklmnopqrstuvwxyz "


def keys(step):
    """The step's key presses in order, by xdotool's names."""
    if "type" in step:
        return ["space" if letter == " " else letter for letter in step["type"]]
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
    whole_number = isinstance(value, (int, float)) and not isinstance(value, bool) and value == int(value)
    assert whole_number and low - 1 <= value <= high + 1, f"{what} is {value!r}, not a clock reading between {low} and {high}."
    return int(value)


def shaped(part, low, high):
    """The watched part with each clock reading replaced by "time" and each elapsed count by
    "elapsed". Raises AssertionError when a reading was not taken between low and high, when a
    session ends before it starts, or when an elapsed count is not the difference of the two."""
    if part is None:
        return None
    out = json.loads(json.dumps(part))
    sessions = out.get("poolnet")
    if not isinstance(sessions, dict) or not sessions:
        return out
    rows = []
    if isinstance(sessions.get("active"), dict) and sessions["active"]:
        rows.append(sessions["active"])
    if isinstance(sessions.get("history"), list):
        rows.extend(row for row in sessions["history"] if isinstance(row, dict))
    for row in rows:
        started = _reading(row.get("started_at"), low, high, "started_at")
        row["started_at"] = "time"
        if "ended_at" in row or "elapsed_seconds" in row:
            ended = _reading(row.get("ended_at"), started, high, "ended_at")
            assert ended >= started, f"A session ends at {ended}, before it starts at {started}."
            assert row.get("elapsed_seconds") == ended - started, f"elapsed_seconds is {row.get('elapsed_seconds')!r} for a session from {started} to {ended}."
            row["ended_at"] = "time"
            row["elapsed_seconds"] = "elapsed"
    return out


def _sessions(part):
    sessions = (part or {}).get("poolnet") or {}
    return sessions.get("active") or {}, list(sessions.get("history") or [])


def follows(before, after):
    """True when after's sessions are before's, or before's with one session started, or
    before's with the running session moved to the front of the history unchanged in its start
    and length. Both are watched parts as really saved, with their clock readings."""
    was_active, was_rows = _sessions(before)
    active, rows = _sessions(after)
    if (active, rows) == (was_active, was_rows):
        return True
    if not was_active and active:
        return rows == was_rows
    if was_active and not active:
        return (len(rows) == len(was_rows) + 1 and rows[1:] == was_rows
                and all(rows[0].get(field) == was_active.get(field) for field in ("started_at", "duration_seconds")))
    return False


def only(before, after, part):
    """True when two whole profiles differ in the named part and in nothing else."""
    rest = lambda whole: {field: value for field, value in whole.items() if field != part}
    return rest(before) == rest(after) and before.get(part) != after.get(part)
