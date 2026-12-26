"""Positive visual navigation for the Mac work journey only.

Use the real focused-control caption shown to the user and fixed visible
labels on the actual PID's screen, never an app hook or an AX assumption.
No Return or typing is retried. An explicitly observed unchanged initial
Nexus may get one additional F6: a non-saving, idempotent directory open.
All original journey steps and profile/report assertions remain in force.
"""
import math
from pathlib import Path
import tempfile

DIRECTORY = "Multiverse World Directory"
BOARD = "Command Mode · local recipes (not AI)"
FORM = "Queue a Workbench task"
HINT = "Keyboard focus: "
FORBIDDEN = ("Crew Quarters · Local Identities", "Go to Folder")


def normalized(value):
    return " ".join(value.split()).casefold() if isinstance(value, str) else ""


def evidence(rows, state):
    """Only unique confident fixed labels with real, co-located positions.

    The Nexus heading is intentionally allowed twice (district picker and
    panel title), but its two ordinary controls must each be unique. A
    modal, a different panel title, a duplicate focus claim, or partial
    observation cannot authorize even the non-saving recovery.
    """
    if not isinstance(rows, list) or len(rows) > 500:
        return False
    def found(value):
        return [r for r in rows if isinstance(r, dict) and (r.get("text") == value if value == "dusk" else normalized(r.get("text")) == normalized(value))]
    def valid(r):
        return (all(type(r.get(k)) in (int, float) and math.isfinite(r[k]) for k in ("confidence", "x", "y"))
                and .65 <= r["confidence"] <= 1 and .05 < r["x"] < .95 and .05 < r["y"] < .95)
    if any(found(v) for v in (*FORBIDDEN, "Cancel", "Open")):
        return False
    hints = [r for r in rows if isinstance(r,dict) and normalized(r.get("text")).startswith(normalized(HINT))]
    if state == "nexus":
        if hints or found(DIRECTORY) or found(BOARD) or found(FORM):
            return False
        titles = found("01 The Nexus")
        if len(titles) not in (1,2) or not all(valid(r) for r in titles):
            return False
        required = ("Comfort and display", "Offline sample check (not AI)")
        first = min(titles, key=lambda r:r["y"])
    else:
        required = {
            "directory": (DIRECTORY, HINT+"Traveler"),
            "command": (DIRECTORY, HINT+"Shared Command Mode", "Shared Command Mode"),
            "new-task": (HINT+"Queue a new task", BOARD, "Queue a new task"),
            "title": (HINT+"Task title", FORM, "Queue task"),
            "queue": (HINT+"Queue task", FORM, "dusk", "Queue task"),
        }.get(state)
        if required is None or len(hints) != 1:
            return False
        first = None
        if state in ("directory","command") and (found(BOARD) or found(FORM)):
            return False
        if state == "new-task" and found(FORM):
            return False
        if state in ("title","queue") and found(BOARD):
            return False
    kept = [found(v) for v in required]
    if any(len(group)!=1 or not valid(group[0]) for group in kept):
        return False
    items = ([first] if first is not None else [])+[group[0] for group in kept]
    # The known labels appear in the same narrow panel, ordered top to
    # bottom. These are normalized full-resolution screen coordinates.
    if max(r["x"] for r in items)-min(r["x"] for r in items)>.25:
        return False
    if not all(a["y"]>b["y"]+.002 for a,b in zip(items,items[1:])):
        return False
    return items[0]["y"]-items[-1]["y"]<.70


def work_desk(base):
    """Specialize only the normal work desk; all other Mac desks are unchanged."""
    class WorkDesk(base):
        recovered_directory = False

        def observation(self):
            self.alive()
            with tempfile.TemporaryDirectory(prefix="liminal-work-visible-") as tmp:
                picture = Path(tmp)/"work.png"
                self.need(self.desktop.screenshot(self.window,picture),
                          "Could not capture a frontmost work route.")
                rows = self.desktop.vision(picture)
            self.need(self.desktop.front()[0]==self.window and self.process.poll() is None,
                      "Work route changed while observing the screen.")
            return rows

        def unchanged(self):
            self.need(self.saved()==self.kept,"The profile changed during work route observation.")

        def require_visible(self,state):
            rows=self.observation()
            self.need(evidence(rows,state),f"Could not verify actual work route and keyboard focus: {state}. No action was sent.")
            self.unchanged()
            print(f"PACKAGED_WORK_VISIBLE {self.at}: {state}")

        def send(self,step):
            # These Returns and literal typing are each still sent by the
            # ordinary guarded driver exactly once, only after positive
            # observed focus and unchanged saved bytes.
            before = {
                "open Command Mode":"command",
                "open Command Mode again":"command",
                "open the task form":"new-task",
                "type the title":"title",
                "queue the task":"queue",
            }.get(step["name"])
            if before is not None:
                self.require_visible(before)
            super().send(step)
            if step["key"]!="F6":
                return
            self.unchanged()
            rows=self.observation()
            if not evidence(rows,"directory"):
                self.need(not self.recovered_directory and self.starts==1 and
                          self.at=="run 1, step 1, open the World Directory" and
                          step["times"]==1 and evidence(rows,"nexus"),
                          "Could not verify World Directory after F6; no navigation or action was repeated.")
                self.unchanged()
                self.beside("before non-saving F6 recovery")
                self.recovered_directory=True
                self.told_again("one non-saving F6 after positively observed unchanged initial Nexus")
                super().send(step)
                self.unchanged()
                rows=self.observation()
                self.need(evidence(rows,"directory"),"The additional non-saving F6 did not show the World Directory; no action was sent.")
            self.unchanged()
            print(f"PACKAGED_WORK_VISIBLE {self.at}: directory")
    return WorkDesk
