"""Fail-closed, read-only route checks for the native Busy hiring fixture.

The real visible keyboard caption and the fixed fixture's page/control text
must agree before navigation, entry, or Hire. This is not an AX substitute,
not a persistence oracle, and never retries a key. The ordinary fixture
continues to verify all saves and refusals. The open lead popup's two
non-saving selection keys are unchanged; its closed, exact selected value
is independently checked before the Hire control can be activated.
"""
import base64
import math
from pathlib import Path
import re
import tempfile
import time

from packaged_work_macos_observe import (
    BOARD, DIRECTORY, FORM, HINT, maximized_geometry, normalized, observed_state,
)

CREW = "Crew Quarters · optional model chat"
HR = "07  HR Department"
HIRE = "Hire a sub-agent"
NAME = "Sub-agent name"
LEAD = "Lead agent"
STATES = {
    "crew-select": (DIRECTORY, HINT+"Shared Crew Quarters", "Shared Crew Quarters"),
    "crew-permissions": (DIRECTORY, HINT+"Crew Permissions", CREW, "Crew Permissions"),
    "crew-hr": (DIRECTORY, HINT+"HR Department", CREW, "HR Department"),
    "hr": (HR, HINT+"Other control", HIRE),
    "name": (HR, HINT+NAME, HIRE, NAME),
    "named": (HR, HINT+NAME, HIRE, "wren"),
    "lead": (HR, HINT+LEAD, HIRE, "wren", "Reports to June"),
    "lead-chosen": (HR, HINT+LEAD, HIRE, "wren", "Reports to Kit"),
    "hire": (HR, HINT+"Hire sub-agent", HIRE, "wren", "Reports to Kit", "Hire sub-agent"),
}
# The original exact first-run sequence, not merely a repeated step name.
STEPS = (
    ("open the World Directory", "nexus"),
    ("to Crew Quarters", "directory"),
    ("open Crew Quarters", "crew-select"),
    ("to the HR Department", "crew-permissions"),
    ("open the HR Department", "crew-hr"),
    ("to the name", "hr"),
    ("type the name", "name"),
    ("to the lead's list", "named"),
    ("open the lead's list", "lead"),
    ("one down the lead's list", None),
    ("choose Kit", None),
    ("to the hire button", "lead-chosen"),
    ("hire the sub-agent", "hire"),
)
FOREIGN = (BOARD, FORM, "Crew Quarters · Local Identities", "Go to Folder",
           "Open", "Cancel", "Comfort and display", "Offline sample check (not AI)")


def busy_proof(observed, state):
    """At least one complete exact witness set from the same owner frame.

    The other pass may veto; never stitch incomplete passes or accept
    contradictory focus, page, draft name or selected lead. No arbitrary
    screenshot text is logged. The existing Work rule is used for Nexus and
    Directory, including its distinct, stricter complete-Nexus proof.
    """
    if not maximized_geometry(observed):
        return False
    if state in ("nexus", "directory"):
        return observed_state(observed, state)
    if set(observed) != {"crop", "full", "pane"} or state not in STATES:
        return False
    crop, labels = observed["crop"], STATES[state]
    expected_lead=next((value for value in labels if value.startswith("Reports to ")),None)
    forbidden = FOREIGN + ((HR,) if state.startswith("crew") else (DIRECTORY, CREW))
    if state == "crew-select":
        forbidden += (CREW,)
    if "Reports to Kit" in labels:
        forbidden += ("Reports to June",)
    if "Reports to June" in labels:
        forbidden += ("Reports to Kit",)
    groups = (observed["full"], observed["pane"])

    def matches(rows, value):
        return [r for r in rows if (r["text"] == value if value == "wren"
                                    else normalized(r["text"]) == normalized(value))]

    def good(row):
        return .65 <= row["confidence"] <= 1 and .05 < row["x"] < .95 and .05 < row["y"] < .95

    complete = []
    for index, rows in enumerate(groups):
        if not isinstance(rows, list) or len(rows) > 500:
            return False
        for row in rows:
            if (not isinstance(row, dict) or not isinstance(row.get("text"), str)
                    or len(row["text"]) > 8192
                    or not all(type(row.get(k)) in (int,float) and math.isfinite(row[k])
                               and 0 <= row[k] <= 1 for k in ("confidence", "x", "y"))):
                return False
            if index and not (crop["left"] <= row["x"] <= crop["right"] and crop["bottom"] <= row["y"] <= crop["top"]):
                return False
        if any(matches(rows, text) for text in forbidden):
            return False
        if expected_lead and any(normalized(r["text"]).startswith("reports to")
                                 and normalized(r["text"])!=normalized(expected_lead) for r in rows):
            return False
        hints = [r for r in rows if normalized(r["text"]).startswith(normalized(HINT))]
        if len(hints) > 1 or any(normalized(r["text"]) != normalized(labels[1]) for r in hints):
            return False
        if "wren" in labels and any(normalized(r["text"]) == "wren" and r["text"] != "wren" for r in rows):
            return False
        kept = [matches(rows, label) for label in labels]
        if any(len(items) > 1 for items in kept):
            return False
        if all(len(items) == 1 and good(items[0]) for items in kept):
            items = [items[0] for items in kept]
            complete.append(max(r["x"] for r in items)-min(r["x"] for r in items) <= .25
                            and all(a["y"] > b["y"]+.002 for a,b in zip(items,items[1:]))
                            and items[0]["y"]-items[-1]["y"] < .75)
        else:
            complete.append(False)
    for label in labels:
        a,b = (matches(rows,label) for rows in groups)
        if a and b and good(a[0]) and good(b[0]):
            if abs(a[0]["x"]-b[0]["x"]) > .025 or abs(a[0]["y"]-b[0]["y"]) > .02:
                return False
    return any(complete)


def busy_desk(base):
    class BusyDesk(base):
        _busy_refused = False
        _busy_picture = None

        def _busy_guard(self):
            self.alive()
            self.need(self.desktop.front()[0] == self.window and self.process.poll() is None,
                      "Busy route foreground changed before observation.")
            self.need(not self.desktop.held(), "A key remained held before Busy route observation.")
            self.need(self.saved() == self.kept, "The profile changed before Busy route observation.")

        def _busy_observe(self, state):
            self._busy_guard()
            time.sleep(1.5)  # One bounded pre-observation draw interval, never a retry.
            self._busy_guard()
            self._busy_refused = True
            self._busy_picture = None
            with tempfile.TemporaryDirectory(prefix="liminal-busy-visible-") as tmp:
                frame = Path(tmp)/"busy.png"
                self.need(self.desktop.screenshot(self.window, frame), "Could not capture the frontmost Busy route.")
                observed = self.desktop.work_vision(frame, self.window)
                self._busy_guard()
                accepted = busy_proof(observed, state)
                if not accepted:
                    self._busy_picture = self.desktop.work_picture(frame)
                print(f"PACKAGED_BUSY_OBSERVATION {state}: " + ("accepted" if accepted else "refused"))
                self.need(accepted, f"Could not verify actual Busy route and focus: {state}. No action was sent.")
            self._busy_refused = False

        def send(self, step):
            self._busy_refused = False
            self._busy_picture = None
            if self.starts == 1:
                match = re.fullmatch(r"run 1, step ([1-9][0-9]*), (.+)", self.at)
                self.need(match is not None, "Busy fixture step identity is unavailable.")
                number = int(match[1])
                if number <= len(STEPS):
                    expected, state = STEPS[number-1]
                    self.need(step["name"] == expected == match[2], "Busy fixture step identity changed.")
                    if state is not None:
                        self._busy_observe(state)
            super().send(step)

        def picture(self):
            if not self._busy_refused:
                return super().picture()
            if self._busy_picture is None:
                print("PACKAGED_WORK_PICTURE busy-failed.jpg unavailable")
                return
            print("PACKAGED_WORK_PICTURE_SOURCE exact-ocr-frame")
            data = base64.b64encode(self._busy_picture).decode("ascii")
            for i in range(0, len(data), 3000):
                print(f"PACKAGED_WORK_PICTURE busy-failed.jpg {i//3000:04d} {data[i:i+3000]}")
    return BusyDesk
