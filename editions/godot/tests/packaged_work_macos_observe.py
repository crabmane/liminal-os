"""Positive visual navigation for the Mac work journey only.

Use the real focused-control caption shown to the user and fixed visible
labels on the actual PID's screen, never an app hook or an AX assumption.
No Return or typing is retried. The original positively observed unchanged
initial Nexus on each of the two distinct launched Work runs may get one extra
non-saving F6 only after strict before/after proof; all captures settle first.
All original journey steps and profile/report assertions remain in force.
"""
import base64
import math
import os
import re
import stat
import time
from pathlib import Path
import tempfile

DIRECTORY = "Multiverse World Directory"
BOARD = "Command Mode local scripted recipes"
FORM = "Queue a Workbench task"
HINT = "Keyboard focus: "
NEXUS_PICKER = "01 The Nexus"
NEXUS_HEADING = "Nexus station"
NEXUS_CHECK = "Offline scripted sample check"
OLD_NEXUS_CHECK = "Offline sample check (not AI)"
FORBIDDEN = ("Crew Quarters · Local Identities", "Go to Folder",
             "Command Mode · local recipes (not AI)", OLD_NEXUS_CHECK)
REQUIRED = {
    "directory": (DIRECTORY, HINT+"Traveler"),
    "command": (DIRECTORY, HINT+"Shared Command Mode", "Shared Command Mode"),
    "new-task": (HINT+"Queue a new task", BOARD, "Queue a new task"),
    "title": (HINT+"Task title", FORM, "Queue task"),
    "queue": (HINT+"Queue task", FORM, "dusk", "Queue task"),
    "nexus": (NEXUS_PICKER, NEXUS_HEADING, "Comfort and display", NEXUS_CHECK),
}


def normalized(value):
    return " ".join(value.split()).casefold() if isinstance(value, str) else ""


def evidence(rows, state):
    """Only unique confident fixed labels with real, co-located positions.

    The map caption, picker and panel heading have distinct actual labels.
    The four exact right-pane witnesses must each be unique. A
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
        required = REQUIRED["nexus"]
    else:
        required = REQUIRED.get(state)
        if required is None or len(hints) != 1:
            return False
        if state in ("directory","command") and (found(BOARD) or found(FORM)):
            return False
        if state == "new-task" and found(FORM):
            return False
        if state in ("title","queue") and found(BOARD):
            return False
    kept = [found(v) for v in required]
    if any(len(group)!=1 or not valid(group[0]) for group in kept):
        return False
    items = [group[0] for group in kept]
    # The known labels appear in the same narrow panel, ordered top to
    # bottom. These are normalized full-resolution screen coordinates.
    if max(r["x"] for r in items)-min(r["x"] for r in items)>.25:
        return False
    if not all(a["y"]>b["y"]+.002 for a,b in zip(items,items[1:])):
        return False
    return items[0]["y"]-items[-1]["y"]<.70


def maximized_geometry(observed):
    """The native helper's 40%-wide, 90%-high actual owner crop must
    cover at least 80% of display width and 65% height in window terms."""
    crop = observed.get("crop") if isinstance(observed,dict) else None
    return (isinstance(crop,dict) and set(crop)=={"left","right","bottom","top"} and
            all(type(v) in (int,float) and math.isfinite(v) and 0<=v<=1 for v in crop.values()) and
            .32 <= crop["right"]-crop["left"] <= .42 and
            .585 <= crop["top"]-crop["bottom"] <= .93)


VETO_NAMES={
    "Crew Quarters · Local Identities": "crew-quarters",
    "Go to Folder": "go-to-folder",
    "Command Mode · local recipes (not AI)": "old-board",
    "Cancel": "modal-cancel", "Open": "modal-open",
    DIRECTORY: "directory", BOARD: "board", FORM: "task-form",
    NEXUS_HEADING: "nexus-heading",
    "Comfort and display": "nexus-comfort",
    NEXUS_CHECK: "nexus-check", OLD_NEXUS_CHECK: "old-nexus-check",
}


def foreign_labels(state):
    forbidden = (*FORBIDDEN, "Cancel", "Open")
    forbidden += {
        "directory": (BOARD, FORM), "command": (BOARD, FORM),
        "new-task": (FORM,), "title": (BOARD,), "queue": (BOARD,),
        "nexus": (DIRECTORY, BOARD, FORM),
    }[state]
    if state != "nexus":
        # The world picker is visible on other routes. Only the unique
        # Nexus panel heading and its controls are foreign witnesses.
        forbidden += (NEXUS_HEADING, "Comfort and display", NEXUS_CHECK)

    return forbidden


def observation_result(observed, state):
    """Require one complete exact OCR pass, never pool partial witnesses.

    The other same-frame pass can veto a duplicate label, conflicting focus,
    modal or different known panel. An original-native-only complete Nexus
    still controls the legacy one-F6 recovery, never a new localized fallback.
    A low-confidence partial label alone is not positive proof.
    """
    if not isinstance(observed, dict) or set(observed) != {"full", "pane", "crop"} or state not in REQUIRED:
        return "shape"
    crop = observed["crop"]
    if (not isinstance(crop,dict) or set(crop)!={"left","right","bottom","top"} or
        not all(type(v) in (int,float) and math.isfinite(v) and 0<=v<=1 for v in crop.values()) or
        not .03 <= crop["right"]-crop["left"] <= .42 or
        not .05 <= crop["top"]-crop["bottom"] <= .93):
        return "crop-geometry"
    groups = [observed["full"], observed["pane"]]
    labels = REQUIRED[state]
    expected_hint = next((v for v in labels if v.startswith(HINT)), None)
    forbidden = foreign_labels(state)

    def matching(rows, label):
        return [r for r in rows if (r["text"] == label if label == "dusk"
                                    else normalized(r["text"]) == normalized(label))]

    for index, rows in enumerate(groups):
        if not isinstance(rows, list) or len(rows) > 500:
            return "rows"
        for row in rows:
            if (not isinstance(row, dict) or not isinstance(row.get("text"), str)
                    or len(row["text"]) > 8192
                    or not all(type(row.get(k)) in (int, float) and math.isfinite(row[k])
                               and 0 <= row[k] <= 1 for k in ("confidence", "x", "y"))):
                return "coordinate"
            # The localized pass only observes this original screen rectangle.
            # Allow the subpixel rounding of the integral crop, not arbitrary
            # coordinates in an unrelated part of the desktop.
            if index == 1 and not (crop["left"] <= row["x"] <= crop["right"] and crop["bottom"] <= row["y"] <= crop["top"]):
                return "pane-coordinate"
        if any(matching(rows, label) for label in forbidden):
            return "foreign-panel"
        if state == "queue" and any(normalized(r["text"]) == "dusk" and r["text"] != "dusk" for r in rows):
            return "title-case"
        hints = [r for r in rows if normalized(r["text"]).startswith(normalized(HINT))]
        if len(hints) > 1 or any(normalized(h["text"]) != normalized(expected_hint) for h in hints):
            return "focus-contradiction"
        if any(len(matching(rows, label)) > 1 for label in labels):
            return "duplicate-witness"
        if state == "nexus" and any(
            not (crop["left"] <= row["x"] <= crop["right"] and crop["bottom"] <= row["y"] <= crop["top"])
            for label in labels for row in matching(rows,label)):
            return "nexus-witness-outside-pane"

    # If both passes identified the same high-confidence witness, it must be
    # co-located in the original screenshot. Never bless a duplicate visible
    # control in a different position as interchangeable evidence.
    for label in labels:
        a,b = [matching(rows, label) for rows in groups]
        if a and b and a[0]["confidence"] >= .65 and b[0]["confidence"] >= .65:
            if abs(a[0]["x"]-b[0]["x"]) > .025 or abs(a[0]["y"]-b[0]["y"]) > .02:
                return "witness-position"
    if state == "nexus":
        return "accepted" if evidence(groups[0], state) else "no-complete-full-nexus"
    return "accepted" if any(evidence(rows, state) for rows in groups) else "no-complete-proof"



def observed_state(observed, state):
    return observation_result(observed,state)=="accepted"

def observation_summary(observed, state):
    """Only fixed expected witness names/counts, never the OCR transcript."""
    if not isinstance(observed,dict) or set(observed)!={"full","pane","crop"} or state not in REQUIRED:
        return "unavailable"
    summary=[]
    for key in ("full","pane"):
        rows=observed[key]
        if not isinstance(rows,list) or len(rows)>500:
            summary.append(key+"=unavailable")
            continue
        labels=[]
        for expected in REQUIRED[state]:
            hits=[r for r in rows if isinstance(r,dict) and
                  (r.get("text")==expected if expected=="dusk" else normalized(r.get("text"))==normalized(expected))]
            good=sum(type(r.get("confidence")) in (int,float) and .65<=r["confidence"]<=1 for r in hits)
            labels.append(f"{expected}:{good}/{len(hits)}")
        # Print only exact matches to already-public fixed veto labels,
        # never raw OCR text; the actual refusal condition is unchanged.
        vetoes=[VETO_NAMES[expected] for expected in foreign_labels(state)
                if any(isinstance(r,dict) and normalized(r.get("text"))==normalized(expected) for r in rows)]
        summary.append(key+"=["+", ".join(labels)+"] veto="+(",".join(vetoes) or "none"))
    return " ".join(summary)+" result="+observation_result(observed,state)


INITIAL_DIRECTORY = "open the World Directory"


def initial_directory_step(desk, step, starts):
    return (desk.starts in starts and desk.at == f"run {desk.starts}, step 1, {INITIAL_DIRECTORY}"
            and isinstance(step,dict) and step.get("name")==INITIAL_DIRECTORY
            and step.get("key")=="F6" and type(step.get("times")) is int and step["times"]==1
            and not any(k in step for k in ("saves","reports","wait","late","refused")))


def owner_lease(desk):
    # Only the disposable profile's own fixed writer owner, never logged.
    # Compare inode and exact bounded token to refuse a replaced/ABA lease.
    try:
        paths=[p for p in desk.data.rglob("owner") if p.parent.name=="colony-v1.json.writer"]
        if len(paths)!=1:
            return None
        path=paths[0]
        before=path.lstat()
        if not stat.S_ISREG(before.st_mode) or before.st_nlink!=1 or before.st_size!=48:
            return None
        with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),"rb") as source:
            opened=os.fstat(source.fileno())
            token=source.read(49)
            after=os.fstat(source.fileno())
        last=path.lstat()
        identity=lambda item:(item.st_dev,item.st_ino,item.st_mode,item.st_nlink,item.st_size,item.st_mtime_ns,item.st_ctime_ns)
        if not identity(before)==identity(opened)==identity(after)==identity(last) or re.fullmatch(b"[a-f0-9]{48}",token) is None:
            return None
        return (path,identity(last),token)
    except (OSError,AttributeError):
        return None


class InitialDirectoryScope:
    """One initial, non-saving F6 attempt per distinct run and launched PID."""
    def __init__(self,desk,step,starts):
        self.desk=desk
        desk.need(initial_directory_step(desk,step,starts),"Initial Directory fixture step changed; no action was sent.")
        self.run=desk.starts
        self.at=desk.at
        self.process=desk.process
        self.pid=desk.window
        self.kept=desk.kept
        self.keys=desk.keys
        self.interrupted=desk.interrupted
        desk.need(self.process.pid==self.pid and type(self.pid) is int and self.pid>0,
                  "Initial Directory launched PID could not be verified. No action was sent.")
        self.lease=owner_lease(desk)
        desk.need(self.lease is not None,"Initial Directory writer lease could not be verified. No action was sent.")
        prior=getattr(desk,"_directory_launches",())
        desk.need(not any(run==self.run or pid==self.pid for run,pid in prior),
                  "Initial Directory attempt already used this launch. No action was sent.")
        desk._directory_launches=(*prior,(self.run,self.pid))
        self.presses=0
        self.check()

    def sent(self):
        self.presses+=1
        self.check()

    def check(self):
        d=self.desk
        d.alive()
        d.need(d.starts==self.run and d.at==self.at and d.process is self.process and
               d.process.pid==self.pid and d.window==self.pid and d.process.poll() is None and
               d.desktop.front()[0]==self.pid and d.interrupted==self.interrupted,
               "Initial Directory foreground or launched PID changed. No further action was sent.")
        d.need(d.keys==self.keys+self.presses,"Unexpected key count in initial Directory observation.")
        d.need(not d.desktop.held(),"A key remained held during initial Directory observation.")
        d.need(d.kept==self.kept and d.saved()==self.kept,
               "The profile changed during initial Directory observation.")
        d.need(owner_lease(d)==self.lease,"Initial Directory writer lease changed. No further action was sent.")


def initial_work_nexus_mode(observed):
    """Only the first original non-saving Work F6 may use this proof.

    A complete exact full pass retains the strict recovery eligibility.
    The narrower first-only witness addresses one weak full-frame picker
    with a complete exact pane and co-located corroborating full labels;
    it NEVER authorizes a second F6 or changes the shared Nexus proof.
    """
    if not maximized_geometry(observed):
        return None
    result=observation_result(observed,"nexus")
    if result=="accepted":
        return "full"
    if result!="no-complete-full-nexus" or not evidence(observed["pane"],"nexus"):
        return None
    witnesses=[]
    for label in REQUIRED["nexus"]:
        matches=lambda rows:[r for r in rows if normalized(r["text"])==normalized(label)]
        full,pane=(matches(observed[key]) for key in ("full","pane"))
        if len(full)!=1 or len(pane)!=1:
            return None
        a,b=full[0],pane[0]
        if label==NEXUS_PICKER:
            if not 0<=a["confidence"]<.65:
                return None
        elif not .65<=a["confidence"]<=1:
            return None
        if not (.05<a["x"]<.95 and .05<a["y"]<.95):
            return None
        # Including the weak picker: the localized pass may not replace
        # a different full-frame label/location. The same strict spatial
        # tolerances apply even when the full picker confidence is low.
        if abs(a["x"]-b["x"])>.025 or abs(a["y"]-b["y"])>.02:
            return None
        witnesses.append(a)
    if max(r["x"] for r in witnesses)-min(r["x"] for r in witnesses)>.25:
        return None
    if not all(a["y"]>b["y"]+.002 for a,b in zip(witnesses,witnesses[1:])):
        return None
    if not witnesses[0]["y"]-witnesses[-1]["y"]<.70:
        return None
    return "first-only"


def same_initial_nexus(before,after):
    # Existing complete, contradiction-free full Nexus proof in BOTH
    # captures. The actual owner crop and all four labels must stay put.
    if not all(maximized_geometry(r) and observed_state(r,"nexus") for r in (before,after)):
        return False
    if before["crop"]!=after["crop"]:
        return False
    for label in REQUIRED["nexus"]:
        a,b=[next(r for r in frame["full"] if normalized(r["text"])==normalized(label)) for frame in (before,after)]
        if abs(a["x"]-b["x"])>.025 or abs(a["y"]-b["y"])>.02:
            return False
    return True


def work_desk(base):
    """Specialize only the normal work desk; all other Mac desks are unchanged."""
    class WorkDesk(base):
        recovered_directory = False
        _ocr_failure = False
        _ocr_picture = None

        def observation(self,state):
            self.alive()
            with tempfile.TemporaryDirectory(prefix="liminal-work-visible-") as tmp:
                picture = Path(tmp)/"work.png"
                self._ocr_failure = True
                self._ocr_picture = None
                self.need(self.desktop.screenshot(self.window,picture),
                          "Could not capture a frontmost work route.")
                rows = self.desktop.work_vision(picture,self.window)
                self.need(self.desktop.front()[0]==self.window and self.process.poll() is None,
                          "Work route changed while observing the screen.")
                # Preserve only the exact disposable screenshot passed to OCR
                # on a refusal. A later recapture could show a different frame.
                if not maximized_geometry(rows) or not observed_state(rows,state):
                    self._ocr_picture = self.desktop.work_picture(picture)
                self.need(maximized_geometry(rows),
                          "Work maximized owner geometry could not be verified. No further action was sent.")
            crop=rows["crop"]
            print("PACKAGED_WORK_MAXIMIZED_CROP "
                  f"width={crop['right']-crop['left']:.3f} height={crop['top']-crop['bottom']:.3f}")
            self._ocr_failure = not observed_state(rows,state)
            return rows

        def picture(self):
            if not self._ocr_failure:
                return super().picture()
            if self._ocr_picture is None:
                print("PACKAGED_WORK_PICTURE work-failed.jpg unavailable")
                return
            print("PACKAGED_WORK_PICTURE_SOURCE exact-ocr-frame")
            encoded=base64.b64encode(self._ocr_picture).decode("ascii")
            for index in range(0,len(encoded),3000):
                print(f"PACKAGED_WORK_PICTURE work-failed.jpg {index//3000:04d} {encoded[index:index+3000]}")

        def settle_guard(self):
            self.alive()
            self.need(self.desktop.front()[0]==self.window and self.process.poll() is None,
                      "Work foreground changed during the post-F6 settling interval.")
            self.need(not self.desktop.held(),"A key remained held during the post-F6 settling interval.")
            self.unchanged()

        def unchanged(self):
            self.need(self.saved()==self.kept,"The profile changed during work route observation.")

        def require_visible(self,state):
            rows=self.observation(state)
            print(f"PACKAGED_WORK_OCR {state}: {observation_summary(rows,state)}")
            self.need(observed_state(rows,state),f"Could not verify actual work route and keyboard focus: {state}. No action was sent.")
            self.unchanged()
            print(f"PACKAGED_WORK_VISIBLE {self.at}: {state}")

        def send(self,step):
            self._ocr_failure = False
            self._ocr_picture = None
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
            initial = self.starts in (1,2) and self.at==f"run {self.starts}, step 1, {INITIAL_DIRECTORY}"
            scope = InitialDirectoryScope(self,step,(1,2)) if initial else None
            pre = None
            pre_mode = None
            if scope:
                scope.check()
                time.sleep(1.5)
                scope.check()
                pre=self.observation("nexus")
                print(f"PACKAGED_WORK_OCR nexus: {observation_summary(pre,'nexus')}")
                scope.check()
                pre_mode=initial_work_nexus_mode(pre)
                self.need(pre_mode is not None,"Could not verify initial Nexus before F6. No action was sent.")
                print(f"PACKAGED_WORK_INITIAL_NEXUS {pre_mode}")
                # A positive first-only proof must not be reported as a
                # refused OCR frame if the independently guarded key fails.
                self._ocr_failure = False
                self._ocr_picture = None
                scope.check()
            super().send(step)
            if scope:
                scope.sent()
            if step["key"]!="F6":
                return
            # One bounded wait before each authorized observation. No
            # recovery after unknown/partial/foreign evidence.
            guard = scope.check if scope else self.settle_guard
            guard()
            time.sleep(1.5)
            guard()
            rows=self.observation("directory")
            guard()
            print(f"PACKAGED_WORK_OCR directory: {observation_summary(rows,'directory')}")
            if not observed_state(rows,"directory"):
                self.need(scope is not None and pre_mode=="full" and same_initial_nexus(pre,rows),
                          "Could not verify World Directory after F6; no navigation or action was repeated.")
                scope.check()
                self.beside("before non-saving F6 recovery")
                scope.check()
                self.recovered_directory=True
                self.told_again("one non-saving F6 after positively observed unchanged initial Nexus")
                self._ocr_failure = False
                self._ocr_picture = None
                super().send(step)
                scope.sent()
                time.sleep(1.5)
                scope.check()
                rows=self.observation("directory")
                scope.check()
                print(f"PACKAGED_WORK_OCR directory: {observation_summary(rows,'directory')}")
                self.need(observed_state(rows,"directory"),"The additional non-saving F6 did not show the World Directory; no action was sent.")
            self.unchanged()
            print(f"PACKAGED_WORK_VISIBLE {self.at}: directory")
    return WorkDesk
