"""Measure the contrast of every text the desktop scene draws, in the frames it really drew.

The headless desktop draws nothing, so this runs one desktop process at a time on a real display.
On Linux that is an X server of its own (Xvfb) behind a one-time access cookie or, with --wayland,
a Wayland session made for the run without any X server (wayland_session.py). On Windows and macOS
it is the desktop of the person who runs it, where the application's window opens. The stage script
(tests/contrast_x11_stage.gd) opens a fixed list of screens and takes two frames of each: one
as drawn, one with every text colour made transparent and nothing else changed. The pixels
that differ are the text. For each text the stage reports the colour the application asked
for, the size it is drawn at, and the colours of the second frame under those pixels.

This driver then does the arithmetic of WCAG 2.2 success criterion 1.4.3 itself and fails if:

- any text has less contrast than 4.5 to 1 with any colour behind any pixel of it, or less
  than 3 to 1 for text drawn 24 pixels or larger (the default font is treated as not bold);
- the frame disagrees with the colour the application asked for, so the number would be about
  a colour that is not on screen: a text off the straight blend between its background and its
  colour stops the check, and a text that stops short of its colour is judged at the colour it
  reaches (a disabled one, which is not judged, stops the check instead);
- a text on screen changed no pixel, or pixels changed that belong to no text the stage reads,
  or a control is on screen that the stage cannot read (the stage stops on the last two);
- a screen, a painted sign or a district name expected below is missing from the measurements;
- src paints text anywhere but through src/painted_text.gd, which is what lets the stage find it.

Text on a disabled control is exempt in WCAG; it is measured and counted, not judged.

It does this twice. The first pass is a new profile with no saved work, on the screens listed in
the stage. Then tests/contrast_x11_fill.gd saves work into a second profile through the screens'
own fields and buttons, and the stage run with --saved measures the screens that show that work
(SAVED below): the saved note, the journey, the carriage desk, the field journal, the operations
floor, the report, canon, citation and bundle previews, a CROSSROADS branch compared with its
original and the reviews that bring an entry home, the task board, crew memory and the rest.
For each of those screens the saved text named below has to be among the texts measured.

The same pass opens the screens a chosen file or folder leads to: DEAD SIGNAL's folder listing,
the question before a whole folder is listed and that listing,
the question before a word is looked for in every listed file, what that search found and every
found line of one file,
its review of one listed file, a set gathered from the folder and the report of that set, a file
checked against the report, ABYSSAL's review and import of a chosen document, a longer document
read in parts with one part read and saved, a much longer one looked through before any of it is
saved, an Electron crew file and a bundle file. This driver writes those files into its own temporary folder
(chosen_files below). The system's chooser is not operated: the stage opens each screen with the
path the chooser would have handed over. Last, the stage puts three kinds of saved work this
build cannot read into the profile it holds in memory, as another build or a hand edit could
leave them on disk, and measures the sentence each one shows. No screen can write those.

With --large, on Linux, both passes run once in a window of 1920 by 1080 with the reading size at
150%, instead of the usual window and size. What counts as large text is still decided by the size
it would have in the usual window.

Limits: the source scene, one window size (the default 1060 by 680, where text is drawn at about
nine tenths of its nominal size, or what a smaller screen leaves of it on Windows and macOS),
software rendering on Linux, standard reading size but for --large, and the screens listed in the stage. The frame
is read from the application, before the system's own colour settings and the monitor. The saved work is one small set made for this check:
long lists, long names and every other saved state are not covered. Pointer-over and held-down
states, tooltips, the native file dialogs, text selection, focus outlines and other non-text
contrast are not measured. A long text is one measurement: its sentences share one colour, and
the first 700 characters are kept to find them by. Text that a scroll bar covers is hidden, not
measured; the theme draws both bars solid so that no text shows through one. The painted world
scenes are shown by setting the view, not by riding there. It says nothing about a screen
reader, colour vision or the packaged applications.
No model, no network, no shell and no user file.

Usage: contrast_x11_smoke.py [--large | --wayland] [godot] [folder]. With a folder, the measurements and one
screenshot of each screen are left there, the saved-work pass under saved/.
"""
import contextlib
import json
import os
from pathlib import Path
import re
import select
import shutil
import subprocess
import sys
import tempfile

import wayland_session

PROJECT = Path(__file__).resolve().parents[1]
NORMAL, LARGE, LARGE_FROM = 4.5, 3.0, 24.0
# The text's most solid pixels lie within OFF steps of 1/255 of the straight blend between the
# background and the colour asked for. Where they get at least REACH of the way along it, the text
# is in the colour asked for and is judged at that colour. Thin strokes that the smoothing of
# glyphs spreads over two pixels can stop short of it: such a text is judged at the colour it does
# reach, which has less contrast, never more, and is counted in the result. The stage measures
# OFF on the pixels past half way, so a text that never gets half way stops the check.
REACH, OFF = 0.9, 4.0
# The display each system is measured on, as the engine calls it. Its own name for the driver is the same in small letters.
DISPLAYS = {"linux": "X11", "win32": "Windows", "darwin": "macOS"}
WINDOW, SMALLEST = [1060, 680], [960, 600]
# Windows of another shape than the application, which then stands between two bars: above and below, or at the sides.
SHAPES = ([1000, 680], [1060, 640])
# The signs on the mall floor are the application's smallest text beside a line, and where the two
# meet depends on the size of the window. They are judged in these as well: what the hosted
# Windows desktop gave, and the smallest.
FLOORS = ([1027, 680], SMALLEST)
# With --large: a common whole screen and the largest reading size the comfort page offers.
LARGE_WINDOW, LARGE_READING = [1920, 1080], 150
DISTRICTS = 12
ROOMS = ["Atrium", "Storefront", "Arcade QA", "Customer Service", "Greenhouse", "Archive", "Transit", "Residences", "Passage Gate"]
SIGNS = ["ETERNAL TRANSIT  //  13", "SOMNIA  //  FIELD STATION", "AFTERHOURS  //  OPERATIONS FLOOR", "DEAD SIGNAL  //  LOCAL REVIEW",
         "CROSSROADS  //  STORY DEPOT", "ABYSSAL  //  EVIDENCE ARCHIVE", "POOLNET  //  FOCUS SANCTUARY"]
OUTPOST = ["Greenhouse", "Workshop", "Observatory", "Quarters"]
FIRST = "comfort and display"
SCREENS = {FIRST: 1, "discord status": 1, "map": 4, "district": 11, "district picker open": 1, "mall floor": 1, "room": 9,
           "World Directory": 1, "directory >": 17, "district tool >": 5, "concourse": 3, "community >": 4, "painted scene": 14}

# The screens of the saved-work pass, in order, each with text it must show: the work the fill
# saved where the screen shows it, else the heading that tells the screen apart.
READ_ONLY = ["AFTERHOURS > operations report", "DEAD SIGNAL > report preview", "DEAD SIGNAL > file read", "DEAD SIGNAL > approve snapshot",
             "DEAD SIGNAL > gathered file", "DEAD SIGNAL > set report preview",
             "DEAD SIGNAL > whole folder search, every line of one file",
             "ABYSSAL > file read", "ABYSSAL > confirm import",
             "ABYSSAL > a part read",
             "CROSSROADS > canon export", "CROSSROADS > review a branch", "ABYSSAL > citation report",
             "community catalog > bundle export"]
SAVED = [
    ("Shared Archive", ["Opening plan"]),
    ("Shared Archive > the saved note", ["# Opening plan Doors open at nine."]),
    ("World Directory", ["June · At ETERNAL TRANSIT", "Planned route: LIMINAL OS → ETERNAL TRANSIT → SOMNIA"]),
    ("World Directory > Journey log", ["June departed · LIMINAL OS", "June arrived · ETERNAL TRANSIT"]),
    ("World Directory > Plan a destination", ["Save an itinerary for You."]),
    ("World Directory > the finder", ["Page · POOLNET focus sanctuary", "Crew · June"]),
    ("World Directory > June chosen", ["At ETERNAL TRANSIT"]),
    ("carriage desk", ["Platform 4, window seat.", "#1 · Check the sample strings · done"]),
    ("SOMNIA > East Gardens", ["Moss bloom along the east wall, about two metres."]),
    ("SOMNIA > outpost planner", ["Active seed: harbor-17"]),
    ("SOMNIA > crew collaboration", ["#1 June · Cloud Commons · done"]),
    ("SOMNIA > outpost life", ["Day 1", "Gathered that morning: moon tea."]),
    ("AFTERHOURS floor", ["Creative · 1 tracked · June"]),
    ("AFTERHOURS > Creative", ["Signs for the east entrance are due on Friday."]),
    ("AFTERHOURS > Research", ["#1 Check the sample strings · Creative → Research"]),
    ("AFTERHOURS > assign crew", ["Wren · ", "Sable · "]),
    ("AFTERHOURS > HR Department", ["Wren · "]),
    ("AFTERHOURS > operations report", ["Linked work: 1 done · 0 queued · 0 running · 0 failed · 0 cancelled", "Handoffs: 1 sent · 0 received · 0 waiting for receipt",
                                         "Handoffs: 0 sent · 0 received · 1 waiting for receipt"]),
    ("DEAD SIGNAL terminal", ["Source label: src/app.gd"]),
    ("DEAD SIGNAL > report preview", ['"assignment_lines": 0,']),
    ("DEAD SIGNAL > chosen folder", ["DEAD SIGNAL · Review selected folder", "No folder has been read.", "List this folder's source files", "List every folder below it in one step",
                                      "Look for a word in every listed file"]),
    ("DEAD SIGNAL > whole folder asked", ["DEAD SIGNAL · List whole folder", "at most 64 folders, 256 file names and 8 folders down",
                                          "List the names in this folder and below", "Back to the selected folder"]),
    ("DEAD SIGNAL > whole folder listing", ["3 source files in 2 folders listed by name, in one step. Nothing has been opened.",
                                            "Every subfolder these listings offer was entered.", "Left out: 0 links, 1 other name.",
                                            "Selected folder: app.gd, notes.md", "vendor: kept.gd",
                                            "List the selected folder on its own", "List vendor on its own"]),
    ("DEAD SIGNAL > whole folder search asked", ["DEAD SIGNAL · Search whole folder", "Type one word or short phrase, 2 to 40 characters, and a second one in the second box if a line that holds either of the two should count.",
                                                 "as you choose", "Word to look for", "Second word, or leave empty", "Open the listed files and look for this word",
                                                 "Open the listed files and look for it as a whole word",
                                                 "Open the listed files and look for it as a pattern", "Back to the selected folder"]),
    ("DEAD SIGNAL > whole folder search", ["DEAD SIGNAL · Whole Folder Search", '"lamp" is on 2 lines, in 1 of the 3 files read in 2 folders.',
                                           "No line of a file is shown or kept.", "Every subfolder found was entered.",
                                           "app.gd: 2 lines (3, 6)", "List the selected folder on its own",
                                           "the typed characters may be anywhere in a line.", "Open the listed files again and show the lines that hold it",
                                           "Open the listed files again and count whole words only", "Look for another word"]),
    ("DEAD SIGNAL > whole folder search lines", ["DEAD SIGNAL · Whole Folder Search Lines", '"lamp" is on 2 lines, in 1 of the 3 files read in 2 folders. Both are shown below.',
                                                 "none is kept or saved.", "A line over 120 characters is cut to the 120 around the first place", "app.gd: 2 lines",
                                                 "line 3: # TODO wire the lamp timer", "line 6, characters 1 to 120 of 128: var notice :=",
                                                 "Open the listed files again and show line numbers only",
                                                 "Open the listed files again and show whole-word lines only", "Look for another word"]),
    ("DEAD SIGNAL > whole folder search, every line of one file", ["DEAD SIGNAL · Every Found Line",
                                                                  '"lamp" is on 2 of the 12 lines of this file, opened again on its own. Both are below, each whole.',
                                                                  "none is kept or saved.",
                                                                  "Shown: one row for each line, behind its number, however long the line is: the longest here has 128 characters",
                                                                  "line 3: # TODO wire the lamp timer line 6: var notice :=",
                                                                  "Open the listed files again and show the lines that hold it",
                                                                  "List the selected folder on its own", "Look for another word"]),
    ("DEAD SIGNAL > whole folder search by word", ["DEAD SIGNAL · Whole Folder Search Lines",
                                                   '"lamp" is a whole word on 2 lines, in 1 of the 3 files read in 2 folders. Both are shown below.',
                                                   "a place counts only where the typed characters are not part of a longer word of letters, digits and underscores.",
                                                   "Shown: each line without the spaces and control characters at its ends", "line 3: # TODO wire the lamp timer",
                                                   "Open the listed files again and show line numbers only",
                                                   "Open the listed files again and show lines that hold it anywhere", "Look for another word"]),
    ("DEAD SIGNAL > whole folder search by pattern", ["DEAD SIGNAL · Whole Folder Search Lines",
                                                      '"l?mp" matches as a pattern on 2 lines, in 1 of the 3 files read in 2 folders. Both are shown below.',
                                                      "in the typed pattern a ? stands for exactly one character and a * for any run of characters or none",
                                                      "Shown: each line without the spaces and control characters at its ends", "line 3: # TODO wire the lamp timer",
                                                      "line 6, characters 1 to 120 of 128: var notice :=",
                                                      "Open the listed files again and show line numbers only", "Look for another word"]),
    ("DEAD SIGNAL > whole folder search for either of two words", ["DEAD SIGNAL · Whole Folder Search Lines",
                                                                   '"lamp" or "tide" is on 3 lines, in 2 of the 3 files read in 2 folders. All 3 are shown below.',
                                                                   "Either: a line counts when it holds either of the two, each looked for the same way, and once when it holds both.",
                                                                   "Shown: each line without the spaces and control characters at its ends", "line 3: # TODO wire the lamp timer",
                                                                   "notes.md: 1 line", "line 1: Tide tables are posted by the door.",
                                                                   "Open the listed files again and show line numbers only",
                                                                   "Open the listed files again and show whole-word lines only", "Look for another word"]),
    ("DEAD SIGNAL > whole folder search at the end of a line", ["DEAD SIGNAL · Whole Folder Search Lines",
                                                                  '"timer" is at the end of 1 line, in 1 of the 3 files read in 2 folders. It is shown below.',
                                                                  "Where: only what is at the end of a line counts, once the spaces and control characters there are left out.",
                                                                  "line 3: # TODO wire the lamp timer"]),
    ("DEAD SIGNAL > subfolder listing", ["1 source file listed by name. Nothing has been opened.", "This is the subfolder vendor of the selected folder.",
                                         "Open kept.gd for review", "Back up to src"]),
    ("DEAD SIGNAL > folder listing", ["2 source files listed by name. Nothing has been opened.",
                                      "1 subfolder is offered by name. This listing did not enter it.", "Left out: 0 links, 1 other name.",
                                      "Open app.gd for review", "Open notes.md for review", "List subfolder vendor"]),
    ("DEAD SIGNAL > chosen file", ["DEAD SIGNAL · Review selected source file", "Read selected file for local review", "Back to the folder listing"]),
    ("DEAD SIGNAL > file read", ["DEAD SIGNAL · Source Snapshot", "Preview source review"]),
    ("DEAD SIGNAL > approve snapshot", ["DEAD SIGNAL · Approve Snapshot", "Source label: app.gd", "Add to a review of several files"]),
    ("DEAD SIGNAL > review set", ["DEAD SIGNAL · Review Set", "2 of 8 files gathered.", "Leave out notes.md", "Approve these exact files and count (2)"]),
    ("DEAD SIGNAL > gathered file", ["DEAD SIGNAL · Gathered File", "Back to the review set"]),
    ("DEAD SIGNAL > folder listing, set open", ["In the review set under the same name: app.gd", "Continue the review set (2 gathered)"]),
    ("DEAD SIGNAL > set report", ["Saved a redacted report of the gathered files.", "app.gd · 12 lines", "Headings · lines 1, 3, 4",
                                  "A secret-like name given a quoted value: line 7", "notes.md · 3 lines", "Nothing counted here.",
                                  "No line matches the four patterns."]),
    ("DEAD SIGNAL > set report preview", ['"files": [']),
    ("DEAD SIGNAL > check a file", ["DEAD SIGNAL · Check a File", "This file has not been read yet.", "Read selected file and compare"]),
    ("DEAD SIGNAL > file compared", ["The file was read and compared with the last report. Nothing was saved.",
                                     "The same text as when it was reviewed: app.gd."]),
    ("CROSSROADS depot", ["Harbor Lights"]),
    ("CROSSROADS > universe", ["canon · r1 · The lamp room", "draft · r1 · The night ferry"]),
    ("CROSSROADS > canon entry", ["The lamp is lit at dusk by whoever holds the brass key."]),
    ("CROSSROADS > draft entry", ["The last ferry leaves when the lamp is lit."]),
    ("CROSSROADS > character knowledge", ["Knowledge: Captain Ines", "canon · r1 · The lamp room"]),
    ("CROSSROADS > canon export", ['"canon": [']),
    ("CROSSROADS > previously shared revisions", ["r1 · The fog horn The horn sounds once for each boat still out.", "r1 · The harbor chart The chart marks the sandbar in red."]),
    ("CROSSROADS > name a branch", ["Name the alternate timeline", "Preview canon branch"]),
    ("CROSSROADS > review a branch", ["New universe: Ebb Tide", "Create this private branch"]),
    ("CROSSROADS > branch", ["canon · r2 · The lamp room", "canon · r1 · The tide bell", "Knowledge: Mate Oro", "Compare with the original…"]),
    ("CROSSROADS > branch > rewritten entry", ["The lamp is lit at dusk by the mate on watch.", "Prior approved revision 1 · The lamp room"]),
    ("CROSSROADS > compare branch", ["Low Tide, branched from Harbor Lights", "changed here · r2 · The lamp room", "changed in both · r2 · The fog horn",
                                     "new here · r1 · The tide bell", "The same in both · The brass key",
                                     "Changed only in the original, now r2 there · r1 · The harbor chart", "Only in the original · r1 · The winter berth"]),
    ("CROSSROADS > review return", ["Now in Harbor Lights", "r1 · The lamp room Fictional audience: Captain Ines", "After you approve",
                                    "r2 · The lamp room Fictional audience: Captain Ines", "Approve and bring this entry home"]),
    ("CROSSROADS > review return, changed in both", ["r2 · The fog horn Fictional audience: Captain Ines The horn sounds at", "r3 · The fog horn Fictional audience: Captain Ines",
                                                     "Both universes changed this entry since they last agreed.",
                                                     "The original's pending draft of this entry keeps its words"]),
    ("CROSSROADS > review return, new entry", ["This entry is not there yet.", "r1 · The tide bell Fictional audience: Captain Ines, Mate Oro",
                                               "Joins the original's fictional cast: Mate Oro"]),
    ("ABYSSAL archive", ["Doors open at nine."]),
    ("ABYSSAL > citation report", ['"claims": {']),
    ("ABYSSAL > chosen file", ["ABYSSAL · Review selected file", "Read selected source into preview",
                               "A longer file, up to 2 MiB, can be read once", "Read a longer file in parts", "Back without reading"]),
    ("ABYSSAL > file read", ["ABYSSAL · Import source", "Imported tide.txt", "Preview source import"]),
    ("ABYSSAL > confirm import", ["ABYSSAL · Confirm source import", "Review the exact text to be saved in the shared local Archive.",
                                  "Save source locally"]),
    ("ABYSSAL > more lines match", ["Line 1: ", "More lines match. Only the first 10 are listed; add words to narrow the search."]),
    ("ABYSSAL > parts of a longer file", ["ABYSSAL · Parts of a longer file", "This file was read once and is held in memory only.",
                                          "almanac.txt: 39500 bytes and 500 lines, in 2 parts cut at line ends.",
                                          "Review part 1 of 2 (lines 1 to 414)", "Review part 2 of 2 (lines 415 to 500)",
                                          "Let go of the held file", "Back to the Evidence Archive"]),
    ("ABYSSAL > a part read", ["ABYSSAL · Import source", "Imported almanac.txt, part 1 of 2",
                               "Part 1 of 2 of almanac.txt: lines 1 to 414 of the file. Line 1 of this note is line 1 of the file.",
                               "Day 001: the lamp was lit at dusk"]),
    ("ABYSSAL > a part saved", ["Part 1 of 2, lines 1 to 414, is saved as: Imported almanac.txt, part 1 of 2",
                                "Review part 2 of 2 (lines 415 to 500)", "Source saved locally. Text matches do not verify claims."]),
    ("ABYSSAL > parts of a much longer file", ["ABYSSAL · Parts of a longer file", "yearbook.txt: 280000 bytes and 3500 lines, in 9 parts cut at line ends.",
                                               "Find in the held file", "Review part 9 of 9 (lines 3273 to 3500)"]),
    ("ABYSSAL > found in the held file", ["ABYSSAL · Found in the held file", '"lamp" is on 3500 lines of yearbook.txt, in 9 of its 9 parts.',
                                          "Part 1, line 1 (line 1 of the file): Day 0001: the lamp was lit at dusk",
                                          "Only the first 10 lines are listed. The buttons below count every line.",
                                          "Review part 9 of 9 (lines 3273 to 3500, 228 lines found)", "Back to the parts"]),
    ("ABYSSAL archive > a file still held", ["Return to the held file (1 of 2 parts saved)"]),
    ("POOLNET sanctuary", [" · stopped · "]),
    ("POOLNET > writing room", ["The pool lights hum at two in the morning."]),
    ("Command Mode", ["#1  Check the sample strings · done", "#2  Count the opening plan · done", "#3  Recheck after the count · queued"]),
    ("Command Mode > task 1", ["Check the sample strings"]),
    ("Command Mode > task 2", ["Opening plan 18 words"]),
    ("Command Mode > task 3", ["Requires task #1 to finish."]),
    ("Command Mode > activity", ["Task #1 completed", "Task #3 queued"]),
    ("Command Mode > new task", ["Queue a Workbench task"]),
    ("Command Mode > usage limits", ["Ollama · local: 0/7 attempts"]),
    ("Crew Quarters", ["Wren", "Sable"]),
    ("Crew Memory", ["June · 1 references"]),
    ("Crew Memory > June", ["Decision: Opening plan (current)"]),
    ("Crew Memory > June > reference", ["# Opening plan Doors open at nine."]),
    ("crew identities", ["Wren", "Sable"]),
    ("crew identities > crew file", ["Crew Quarters · Electron Crew File", "Read this crew file", "Back without reading"]),
    ("crew identities > crew file list", ["Review Ada (Cartographer)", "Review Bram (Signal Keeper)", "Back without adding"]),
    ("crew identities > review identity", ["Name: Ada Profession in Electron: Cartographer (shown here, not saved)", "Add Ada as a local traveler",
                                           "Back to the crew file"]),
    ("crew identities > traveler added", ["Rename Ada", "Traveler added under its Electron ID. No permissions granted."]),
    ("crew identities > crew file list, one already here", ["Ada (Cartographer) is already on this roster as Ada.", "Review Bram (Signal Keeper)"]),
    ("community catalog", ["Quiet Room · version 1"]),
    ("community catalog > room", ["HYPERNET · Quiet Room"]),
    ("community catalog > tile layout", ["community-quiet"]),
    ("community catalog > bundle export", ['"id":"community-quiet"']),
    ("community catalog > bundle file", ["Read this bundle file", "Back without reading"]),
    ("community catalog > bundle file review", ["Package community-quiet, version 2. Color:", "Title and description, as its author wrote them:",
                                                "Quiet Room", "This replaces the existing tile layout.", "Approve bundle update",
                                                "Cancel without saving"]),
    ("latest receipt", ["Latest saved receipt"]),
    ("colony simulation", ["June · Archivist · at their job (Hydroponics)"]),
    ("furnished wing nook", ["Nook · Settee", "Furnished nooks · 1 in this seed"]),
] + [("district %02d" % number, []) for number in range(1, DISTRICTS + 1)] + [
    # Saved work this build cannot read, which the stage puts into the profile it holds in memory.
    ("community catalog, a room it cannot read", ["This build cannot read the tile room saved for Quiet Room, so it is not offered. "
                                                  "Approving a new layout replaces it."]),
    ("community catalog it cannot read", ["The saved community catalog uses a format this build cannot read. Nothing from it is listed or loaded, "
                                          "and nothing will be saved over it."]),
    ("DEAD SIGNAL terminal, a report it cannot read", ["This build cannot read the last report, so it is not shown. The next review replaces it."]),
    ("painted scene somnia", [])]
# What the saved outpost paints under the SOMNIA sign: six rooms, each name cut to thirteen letters.
SAVED_OUTPOST = 6


def chosen_files(folder):
    """The files a person would have picked in the system's chooser, made here so the screens that
    read them can be measured. Nothing in them is real: the address and the quoted value are samples."""
    source = folder / "src"
    (source / "vendor").mkdir(parents=True)
    (source / "vendor" / "kept.gd").write_text("extends Node\n", encoding="utf-8", newline="\n")
    (source / "logo.png").write_bytes(b"\x89PNG\r\n\x1a\n")
    (source / "app.gd").write_text("\n".join([
        "# Harbor lights", "extends Node", "# TODO wire the lamp timer", "# FIXME the bell rings twice", "speed = 4",
        "var notice := \"" + "The lamp is lit at dusk by whoever holds the brass key. " * 2 + "\"",
        "password = \"placeholder-value\"", "func tidy() -> void:", "\tOS.execute(\"ls\", [])",
        "var chart := \"http://example.org/chart\"", "verify=False", ""]), encoding="utf-8", newline="\n")
    (source / "notes.md").write_text("Tide tables are posted by the door.\nAsk the harbour office before noon.\n", encoding="utf-8", newline="\n")
    # Longer than one Archive note may be, so it can only be read in parts.
    (folder / "almanac.txt").write_text("".join("Day %03d: the lamp was lit at dusk and the tide was read from the harbour wall.\n" % day
                                                 for day in range(1, 501)), encoding="utf-8", newline="\n")
    # More parts than fit at a glance, so the held file can be looked through before any of it is saved.
    (folder / "yearbook.txt").write_text("".join("Day %04d: the lamp was lit at dusk and the tide was read from the harbour wall.\n" % day
                                                  for day in range(1, 3501)), encoding="utf-8", newline="\n")
    (folder / "tide.txt").write_text("".join("The tide turned at %d past the hour.\n" % minute for minute in range(1, 13)), encoding="utf-8", newline="\n")
    (folder / "crew.json").write_text(json.dumps({"format": "liminal-identity/1", "edition": "electron", "exportedAt": "2026-12-22T09:00:00.000Z", "identities": [
        {"id": "3f2b8c1e-5a47-4d09-9b6e-0c1d2e3f4a5b", "name": "Ada", "profession": "Cartographer"},
        {"id": "7a9d0e2f-1b3c-4e5d-8f60-a1b2c3d4e5f6", "name": "Bram", "profession": "Signal Keeper"}]}), encoding="utf-8", newline="\n")
    # A second version of the room the fill installed, so the review also says what it replaces.
    (folder / "quiet.json").write_text(json.dumps({"schema": 1, "manifest": {
        "schema": 1, "id": "community-quiet", "title": "Quiet Room", "description": "A local discovery, with a longer hall.",
        "accent": "#AACCEF", "version": 2, "dependencies": {}}, "layout": {"id": "community-quiet", "version": 2, "rows": ["######", "#S..E#", "######"]}}),
        encoding="utf-8", newline="\n")
    return folder


def wrapped_again(screens, large=False):
    """The screens that changed once under the measurement and have no wrapped read-only text known to do so."""
    known = {"saved > community catalog > bundle export"} | ({"saved > ABYSSAL > file read"} if large else set())
    return [screen["name"] for screen in screens if screen.get("rewrapped") and screen["name"] not in known]


def luminance(color):
    """Relative luminance of an sRGB colour given as three numbers from 0 to 1 (WCAG 2.2)."""
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in color]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def ratio(one, other):
    lighter, darker = sorted((luminance(one), luminance(other)), reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


def rgb(code):
    return [int(code[at:at + 2], 16) / 255 for at in (0, 2, 4)]


def judge(row):
    """The lowest contrast of one text against what is behind it, what it has to reach, and how
    far towards the colour asked for it is judged: 1.0, or the text's reach where it stops short."""
    assert row["pixels"] > 0 and row["behind"], f"no pixel of this text is on screen: {row}"
    wrong = f"the frame is not in the colour the application asked for: {row}"
    assert row["reach"] > 0 and 0 <= row["off"] <= OFF, wrong
    reached = 1.0 if row["reach"] >= REACH else row["reach"]
    # A disabled text is exempt from the ratio, so nothing else would notice one that is not as asked.
    assert reached == 1.0 or row["state"] != "disabled", wrong
    *ink, alpha = row["ink"]
    part = alpha * reached
    lowest = min(ratio([i * part + g * (1 - part) for i, g in zip(ink, rgb(ground))], rgb(ground)) for ground, pixels in row["behind"])
    return lowest, LARGE if row["px"] >= LARGE_FROM else NORMAL, reached


def private_display(folder):
    """Start an X server that only holders of a fresh cookie can reach. Returns it and its name."""
    xvfb = shutil.which("Xvfb")
    if not xvfb:
        raise SystemExit("Xvfb not found. This check only ever runs on its own virtual display.")
    cookie = folder / "xauthority"
    field = lambda data: len(data).to_bytes(2, "big") + data
    cookie.write_bytes((65535).to_bytes(2, "big") + field(b"") + field(b"") + field(b"MIT-MAGIC-COOKIE-1") + field(os.urandom(16)))
    cookie.chmod(0o600)
    reader, writer = os.pipe()
    server = subprocess.Popen([xvfb, "-displayfd", str(writer), "-screen", "0", "2000x1200x24", "-nolisten", "tcp", "-auth", str(cookie)],
                              pass_fds=[writer], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    os.close(writer)
    try:
        # The server writes the number and the line end separately, and dies if the pipe closes between.
        number = b""
        while not number.endswith(b"\n"):
            if not select.select([reader], [], [], 20)[0]:
                raise SystemExit("The private X server did not start within twenty seconds.")
            part = os.read(reader, 16)
            if not part:
                raise SystemExit("The private X server did not start.")
            number += part
        number = number.strip()
        if not number.isdigit():
            raise SystemExit("The private X server did not start.")
    except BaseException:
        server.kill()
        raise
    finally:
        os.close(reader)
    return server, ":" + number.decode(), cookie


def wanted(words, system):
    """Whether the large run is asked for, and then what `asked` reads. Only a display made for the run is that large."""
    large = words[:1] == ["--large"]
    kind, name, keep = asked(words[1:] if large else words, system)
    if large and kind != "X11":
        raise SystemExit("The large run needs a display made for it: Linux, without --wayland.")
    return large, kind, name, keep


def as_usual(found):
    """The sizes of the texts as they would be in the usual window. A larger window makes no text large in the sense of the rule."""
    grown = found["frame"][1] / WINDOW[1]
    return dict(found, rows=[dict(row, px=round(row["px"] / grown, 2)) for row in found["rows"]])


def asked(words, system):
    """The display, Godot and the folder to leave things in, from the command line."""
    wayland = words[:1] == ["--wayland"]
    words = words[1:] if wayland else words
    if system not in DISPLAYS or (wayland and system != "linux"):
        raise SystemExit("This source check runs on Linux (X11 or, with --wayland, Wayland), Windows and macOS.")
    if len(words) > 2 or any(word.startswith("-") for word in words):
        raise SystemExit("Usage: contrast_x11_smoke.py [--large | --wayland] [godot] [folder]")
    return "Wayland" if wayland else DISPLAYS[system], words[0] if words else "godot", words[1] if len(words) == 2 else None


def profile(kind, home):
    """What keeps one run's saved work in `home` and out of the person's own."""
    names = {"Windows": ("APPDATA", "LOCALAPPDATA"), "macOS": ("HOME", "CFFIXED_USER_HOME")}
    return {name: str(home) for name in names.get(kind, ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"))}


def right_size(kind, window, large=False):
    """A display made for the run has room for the window as it is. A person's screen can be smaller than that."""
    if kind in ("X11", "Wayland"):
        return window == (LARGE_WINDOW if large else WINDOW)
    return all(least <= found <= most for least, found, most in zip(SMALLEST, window, WINDOW))


def fall_short(rows):
    """The texts with less contrast than they need, each as one line."""
    lines = []
    for row in rows:
        lowest, needed, _ = judge(row)
        if lowest < needed and row["state"] != "disabled":
            lines.append(f"{lowest:.2f} to 1, needs {needed}: '{row['text']}' ({row['kind']}, {row['px']} px) on '{row['screen']}' over {row['behind']}")
    return lines


def signs_read(window, found):
    """In a window of this size every room's sign is on the mall floor and has its contrast."""
    assert found["window"] == window, (window, found["window"])
    signs = sorted(row["text"] for row in found["rows"] if row["kind"] == "painted" and row["screen"] == "mall floor")
    assert signs == sorted(ROOMS), (window, signs)
    short = fall_short(found["rows"])
    assert not short, "in a window of %s:\n%s" % (window, "\n".join(short))


def same_texts(window, found, rows):
    """In a window of another shape the first screen has the same texts, in a frame that is smaller by the two bars."""
    assert found["window"] == window, (window, found["window"])
    across, down = found["frame"]
    assert across <= window[0] and down <= window[1] and (across, down) != tuple(window), (window, found["frame"])
    # The clock goes on between two runs, and with it the name of the light. It only has to be there.
    clock = lambda text: re.sub(r"\d\d:\d\d:\d\d  ·  [A-Z]+", "the clock", text)
    said = lambda these: sorted((clock(row["text"]), row["kind"], row["state"]) for row in these if row["screen"] == FIRST)
    assert said(found["rows"]) and said(found["rows"]) == said(rows), (window, said(found["rows"]), said(rows))


@contextlib.contextmanager
def display(kind, folder):
    """The display one measurement runs on. Gives what a process needs in its environment to draw there."""
    env = {key: value for key, value in os.environ.items() if key not in ("WAYLAND_DISPLAY", "DISPLAY", "XAUTHORITY")}
    if kind == "X11":
        server, number, cookie = private_display(folder)
        try:
            yield dict(env, DISPLAY=number, XAUTHORITY=str(cookie), LIBGL_ALWAYS_SOFTWARE="1")
        finally:
            server.terminate()
            server.wait(timeout=20)
    elif kind == "Wayland":
        stopped = wayland_session.refusal(sys.platform, shutil.which)
        if stopped:
            raise SystemExit(stopped)
        with wayland_session.session(False) as desktop:
            # sway would stretch a lone window over the whole screen. This lets it keep its own size.
            desktop.tell('for_window [title=".*"] floating enable')
            yield dict(os.environ, LIBGL_ALWAYS_SOFTWARE="1")
    else:
        yield env


def main():
    large, kind, name, keep = wanted(sys.argv[1:], sys.platform)
    found = shutil.which(name)
    if not found:
        raise SystemExit("Godot executable not found. Usage: contrast_x11_smoke.py [--large | --wayland] [godot] [folder]")
    godot = [str(Path(found).resolve()), "--path", str(PROJECT), "--audio-driver", "Dummy", "--display-driver", kind.lower()]

    # The arithmetic first, against pairs whose answers are published.
    assert round(ratio(rgb("000000"), rgb("ffffff")), 2) == 21.0
    assert round(ratio(rgb("767676"), rgb("ffffff")), 2) == 4.54 and round(ratio(rgb("777777"), rgb("ffffff")), 2) == 4.48
    assert round(ratio(rgb("ff0000"), rgb("ffffff")), 2) == 4.0 and ratio(rgb("123456"), rgb("123456")) == 1.0

    # The stage finds painted text through one function. Nothing else in src may paint text.
    painters = {path.name: len(re.findall(r"\bdraw_(?:multiline_)?(?:string|char)(?:_outline)?\(", path.read_text(encoding="utf-8")))
                for path in sorted((PROJECT / "src").glob("*.gd"))}
    assert {name: count for name, count in painters.items() if count} == {"painted_text.gd": 1}, painters

    # Windows and macOS may still hold or fill the folder for a moment after the last process has ended.
    with tempfile.TemporaryDirectory(prefix="liminal-contrast-", ignore_cleanup_errors=True) as tmp:
        tmp = Path(tmp).resolve()
        kept = Path(keep).resolve() if keep else None
        out = kept or tmp / "out"
        with display(kind, tmp) as there:
            def run(home, script, *arguments, window=None):
                """One desktop process on that display, with its own profile folder."""
                size = ["--resolution", "%dx%d" % tuple(window)] if window else []
                (tmp / home).mkdir(exist_ok=True)
                done = subprocess.run(godot + size + ["--script", "res://tests/" + script, "--"] + list(arguments), env=dict(there, **profile(kind, tmp / home)),
                                      capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=900)
                output = done.stdout + done.stderr
                assert done.returncode == 0 and not any(line.startswith("SCRIPT ERROR") for line in output.splitlines()), output
                return output.splitlines(), output

            def measure(home, folder, *arguments, window=None):
                folder.mkdir(parents=True, exist_ok=True)
                logs, output = run(home, "contrast_x11_stage.gd", "--contrast-stage", folder.as_posix(), "--display", kind, *arguments, *(["--shots"] if kept else []), window=window)
                assert any(line.startswith("CONTRAST_STAGE_OK:") for line in logs), output
                found = json.loads((folder / "contrast.json").read_text(encoding="utf-8"))
                return as_usual(found) if large else found

            size, reading = (LARGE_WINDOW, ["--reading", str(LARGE_READING)]) if large else (None, [])
            measured = measure("home", out, *reading, window=size)
            # One screen again in windows of another shape. A display made for the run gives any size asked for.
            shaped = [measure("shape-home-%d" % turn, tmp / ("shape-%d" % turn), "--only", FIRST, window=shape) for turn, shape in enumerate(SHAPES)] if kind == "X11" and not large else []
            floors = [measure("floor-home-%d" % turn, tmp / ("floor-%d" % turn), "--only", "mall floor", window=floor) for turn, floor in enumerate(FLOORS)] if kind == "X11" and not large else []
            logs, output = run("saved-home", "contrast_x11_fill.gd", "--contrast-fill")
            assert "CONTRAST_FILL_OK" in logs, output
            saved = measure("saved-home", out / "saved", "--saved", "--chosen", chosen_files(tmp / "chosen").as_posix(), *reading, window=size)

    rows, screens = measured["rows"], measured["screens"]
    assert right_size(kind, measured["window"], large), measured["window"]
    assert measured["reading"] == saved["reading"] == (LARGE_READING if large else 100), (measured["reading"], saved["reading"])
    for asked_for, found in zip(SHAPES, shaped):
        same_texts(asked_for, found, rows)
    for asked_for, found in zip(FLOORS, floors):
        signs_read(asked_for, found)
    names = [screen["name"] for screen in screens]
    assert len(set(names)) == len(names) == sum(SCREENS.values()) and all(screen["texts"] > 0 for screen in screens), screens
    groups = [max((group for group in SCREENS if (name + " ").startswith(group + " ") or name.startswith(group + ",")), key=len) for name in names]
    assert {group: groups.count(group) for group in SCREENS} == SCREENS, groups
    assert sum(screen["texts"] for screen in screens) == len(rows)
    assert not [screen["name"] for screen in screens if screen.get("rewrapped")], screens

    # What must have been measured, whatever else was.
    def painted(screen, rows=rows):
        return sorted(row["text"] for row in rows if row["kind"] == "painted" and row["screen"] == screen)
    for light in ("Dawn", "Day", "Dusk", "Night"):
        names = painted(f"map, {light} light")
        assert len(names) == len(set(names)) == DISTRICTS, names
    assert painted("mall floor") == sorted(ROOMS), painted("mall floor")
    for low in ("", ", low effects"):
        for view, sign in zip(("eternal-transit", "somnia", "afterhours", "dead-signal", "crossroads", "abyssal", "poolnet"), SIGNS):
            assert painted(f"painted scene {view}{low}") == sorted([sign] + (OUTPOST if view == "somnia" else [])), (view, low)
    concourse = json.loads((PROJECT / "data" / "concourse.json").read_text(encoding="utf-8"))
    tags = sorted(str(entry["label"]) for entry in concourse["captions"] + list(concourse["interactions"].values()))
    for screen in ("concourse", "concourse > Read the directory", "concourse > Read the maintenance sign"):
        assert len(tags) >= 4 and painted(screen) == tags, (screen, painted(screen))
    kinds = {row["kind"] for row in rows}
    assert {"painted", "Label", "Button", "OptionButton", "CheckButton", "LineEdit", "TextEdit", "PopupMenu"} <= kinds, kinds
    assert {"", "pressed", "focus", "placeholder"} <= {row["state"] for row in rows}
    picker = [row for row in rows if row["kind"] == "PopupMenu"]
    assert len(picker) == DISTRICTS and [row["state"] for row in picker].count("focus") == 1, picker

    # The same for the screens that show saved work: every one of them, in order, with that work on it.
    kept_rows, kept_screens = saved["rows"], saved["screens"]
    assert saved["window"] == measured["window"], (measured["window"], saved["window"])
    assert [screen["name"] for screen in kept_screens] == ["saved > " + name for name, texts in SAVED], [screen["name"] for screen in kept_screens]
    assert all(screen["texts"] > 0 for screen in kept_screens) and sum(screen["texts"] for screen in kept_screens) == len(kept_rows)
    for name, texts in SAVED:
        shown = [row.get("said", row["text"]) for row in kept_rows if row["screen"] == "saved > " + name]
        missing = [text for text in texts if not any(text in line for line in shown)]
        assert not missing, f"'{name}' does not show {missing}; it shows {shown}"
    outpost = painted("saved > painted scene somnia", kept_rows)
    assert len(outpost) == len(set(outpost)) == SAVED_OUTPOST + 1 and SIGNS[1] in outpost and not set(outpost) & set(OUTPOST), outpost
    quoted = {row["screen"] for row in kept_rows if row["state"] == "read-only"}
    assert quoted == {"saved > " + name for name in READ_ONLY}, quoted
    # A wrapped read-only text that gains a scroll bar wraps once more on the first change of
    # theme. The stage measures from there and says so; only the texts named here may do it.
    moved = wrapped_again(kept_screens, large)
    failures = ["These screens changed once while they were measured: %s" % ", ".join(moved)] if moved else []
    for what, rows, screens in (("", rows, screens), (" with saved work", kept_rows, kept_screens)):
        exempt, judged, faint = [], [], []
        for row in rows:
            lowest, needed, reached = judge(row)
            if reached < 1:
                faint.append((reached, lowest, needed, row))
            if row["state"] == "disabled":
                exempt.append(lowest)
            else:
                judged.append((lowest / needed, lowest, needed, row))
        short = fall_short(rows)
        if short:
            failures.append("%d of %d texts%s fall short in a window of %s:\n%s" % (len(short), len(judged), what, measured["window"], "\n".join(short)))
            continue
        margin, lowest, needed, row = min(judged, key=lambda entry: entry[0])
        print("Contrast: %d texts on %d screens%s meet WCAG 1.4.3; the closest is %.2f to 1 where %s is needed ('%s' on '%s')."
              % (len(judged), len(screens), what, lowest, needed, row["text"], row["screen"]))
        print("Contrast: %d texts on disabled controls%s are exempt and were not judged%s."
              % (len(exempt), what, "; the lowest is %.2f to 1" % min(exempt) if exempt else ""))
        if faint:
            reached, lowest, needed, row = min(faint, key=lambda entry: entry[0])
            print("Contrast: %d of those texts%s stop short of the colour asked for and were judged at the colour they reach; the faintest gets %.3f of the way and has %.2f to 1 where %s is needed ('%s', %s, on '%s')."
                  % (len(faint), what, reached, lowest, needed, row["text"], row["kind"], row["screen"]))
    assert not failures, "\n".join(failures)
    print("GODOT_CONTRAST_%s_OK " % ("LARGE" if large else kind.upper()) + json.dumps({"reading": measured["reading"], "window": measured["window"], "frame": measured["frame"]}))


if __name__ == "__main__":
    main()
