extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and presses its own buttons. The native file chooser
## has no window headless, so its answer is given for it: a path from the command line. What the
## answer leads to, and the read itself, are still the screen's own.
## The later stages review sources that the four fixed defensive checks match: the terminal and the
## report name line numbers only, a saved report file is the previewed report, and a saved report
## whose check results this version could not have written is not shown.

const Station = preload("res://Main.tscn")
const TERMINAL := "DEAD SIGNAL local review terminal"
const REVIEW := "DEAD SIGNAL · Local Review"
const NOTE := "Review target"
const SNAPSHOT := "DEAD SIGNAL · Source Snapshot"
const SET := "DEAD SIGNAL · Review Set"
const ADD := "Add to a review of several files"
const LABEL_HELP := "Enter a relative source label such as src/app.gd. No hidden folders, spaces or absolute paths."
const NO_COUNTS_NOTE := "These are local text counts, not vulnerabilities or verified secrets. The report stores no source text."
const SNIPPET := "# PASTE_MARKER_91 config\ntoken = \"PASTE_MARKER_91\"\n# TODO rotate"
const CHECK_HELP := "Four fixed text patterns, checked one line at a time. A line number is a place for a person to read, not a confirmed problem, and no match is not proof that the source is safe."
const APPROVAL := "Review exactly this text. Approving saves only the source label, snapshot hash, UTC time, counts and their line numbers, and the line numbers that four fixed text patterns match. No source text is saved."
const SET_HELP := "Each file was checked against four fixed text patterns, one line at a time. A line number is a place for a person to read, not a confirmed problem, and no match is not proof that a file is safe."
const SET_APPROVAL := "4 of 8 files gathered. Their text is kept only while this window is open. One approval counts them all and checks each against the four fixed text patterns."
const NO_MATCH := "No line matches the four patterns."
const PREVIEW := "DEAD SIGNAL · Report Preview"
const CLEAN := ["none","none","none","none"]
const REVIEWED := ["lines 2, 4","lines 9, 11, 13","line 5","line 8"]
const MANY := 70

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 2 or args.size() > 6 or args[0] != "--dead-signal-desktop-stage" or core.profile.read_only:
		printerr("Dead signal desktop stage needs one stage name, up to four paths, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var path := args[2] if args.size() > 2 else ""
	var ok := false
	match args[1]:
		"prepare": ok = _prepare(station)
		"transfer": ok = _transfer(station)
		"note": ok = _note(station)
		"refused": ok = _refused(station)
		"source": ok = _source(station)
		"file": ok = _file(station,path)
		"gather": ok = await _gather(station,args.slice(2))
		"forgotten": ok = _terminal(station) and not _mentions_button(station,"Continue the review set")
		"set": ok = _count_set(station,args.slice(2))
		"trace": ok = _trace(station,args.slice(2))
		"eight": ok = _eight(station,args.slice(2))
		"names": ok = _names(station,args.slice(2))
		"glance": ok = _glance(station)
		"reopened": ok = _reopened(station)
		"many": ok = _many(station)
		"checks": ok = _reviewed(station,path)
		"shown": ok = _shown(station)
		"tampered": ok = _tampered(station)
	if ok: print("DEAD_SIGNAL_DESKTOP_OK:" + args[1])
	else: printerr("Dead signal desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# At the mall: write one Archive note to review, see that the terminal is offered here too, board.
func _prepare(station: Node) -> bool:
	station._archive()
	var heading := _line(station)
	var body := _text(station)
	if heading == null or body == null: return false
	heading.text = NOTE
	body.text = "\n".join(["# Plan","## Steps","TODO: wire the door","FIXME later, and one more TODO here",
		"name = \"lantern\"","export LIMIT = 3","x".repeat(101),"plain line"])
	if not _press(station,"Save note") or station.status.text != "Saved note: " + NOTE: return false
	station._world_panel()
	if not _button(station,TERMINAL) or not _press(station,"Board to " + _name(station,"eternal-transit")): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == "eternal-transit"

# Reopened at the station after the first ride: the terminal is offered here too; board the second train.
func _transfer(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "eternal-transit" or not you.ride.is_empty(): return false
	station._world_panel()
	if not _button(station,TERMINAL) or not _press(station,"Board to " + _name(station,"dead-signal")): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == "dead-signal"

# Reopened in DEAD SIGNAL: the terminal is offered here as it was at the mall and has no report. Review the one note.
func _note(station: Node) -> bool:
	if not _terminal(station) or _last(station) or _button(station,"Preview report for copying"): return false
	if not _press(station,"Preview one-note review") or not _shows(station,"Approve an offline text count"): return false
	if not _mentions(station,"Selected note: " + NOTE) or not _mentions(station,"No text or credentials are copied into the report."): return false
	if not _press(station,"Approve exact revision and count") or station.status.text != "Saved a redacted local report.": return false
	if _mentions(station,"Four fixed text patterns"): return false
	return station.title.text == REVIEW and _last(station) and _shows(station,_counts(8,2,1,2,1,2)) and _shows(station,NO_COUNTS_NOTE)

# After a restart the note report is still shown. Labels that are not plain relative names, an
# empty paste and a cancelled paste save nothing.
func _refused(station: Node) -> bool:
	if not _terminal(station) or not _shows(station,_counts(8,2,1,2,1,2)): return false
	for label: String in ["../notes.txt","/etc/passwd","src/.env","my file.gd","src//app.gd",""]:
		if not _paste(station,label,SNIPPET) or station.title.text != SNAPSHOT or station.status.text != LABEL_HELP: return false
		if not _press(station,"Cancel and discard paste") or station.title.text != REVIEW: return false
	if not _paste(station,"src/app.gd","") or station.status.text != "Paste one nonempty text snapshot up to 32 KiB.": return false
	if not _press(station,"Cancel and discard paste"): return false
	# A valid paste, previewed and then cancelled on the approval screen.
	if not _paste(station,"src/app.gd",SNIPPET) or station.title.text != "DEAD SIGNAL · Approve Snapshot": return false
	if not _press(station,"Cancel and discard paste") or station.title.text != REVIEW: return false
	return _shows(station,_counts(8,2,1,2,1,2)) and not _button(station,"Preview report for copying")

# Review one pasted snapshot under a relative label. The report names the label and the hash only.
func _source(station: Node) -> bool:
	if not _terminal(station) or not _paste(station,"src/app.gd",SNIPPET): return false
	var named := "Source label: src/app.gd\nSnapshot SHA-256: " + SNIPPET.sha256_text()
	if station.title.text != "DEAD SIGNAL · Approve Snapshot" or not _shows(station,named) or station.info.text != APPROVAL: return false
	var exact := _text(station)
	if exact == null or exact.editable or exact.text != SNIPPET: return false
	if not _press(station,"Approve exact source and count") or station.status.text != "Saved a redacted local source report.": return false
	if station.title.text != REVIEW or not _shows(station,_counts(3,2,0,1,0,1)) or not _shows(station,named): return false
	# The one line that gives a secret-like name a quoted value is named by its number only.
	if not _shows(station,_checks(["line 2","none","none","none"])) or not _shows(station,NO_COUNTS_NOTE): return false
	# The report offered for copying is the saved report and holds none of the reviewed text.
	if not _press(station,"Preview report for copying") or station.title.text != PREVIEW: return false
	var shown := _text(station)
	if shown == null or shown.editable or "PASTE_MARKER_91" in shown.text: return false
	var report: Variant = JSON.parse_string(shown.text)
	if not report is Dictionary or report.get("source_label") != "src/app.gd" or report.get("source_sha256") != SNIPPET.sha256_text(): return false
	if report.size() != 12 or int(report.get("line_count",0)) != 3 or shown.text != JSON.stringify(station.dead_signal.latest(),"  "): return false
	return _press(station,"Back to Local Review") and station.title.text == REVIEW

# Review one explicitly selected file: files that are too large, hidden or of another kind are
# refused before anything is read into the review; the selected file is read only on confirmation.
func _file(station: Node, path: String) -> bool:
	if path.is_empty() or not _terminal(station): return false
	var folder := path.get_base_dir()
	var refusals := {"big.gd":"This file is larger than the 8 KiB review limit.",
		".hidden.txt":"Choose one non-hidden file with a supported text extension.",
		"tool.sh":"Choose one non-hidden file with a supported text extension.",
		"missing.gd":"This file could not be opened."}
	for other: String in refusals:
		if not _choose(station,"Choose one local source file",folder.path_join(other)): return false
		station.status.text = ""
		if not _press(station,"Read selected file for local review") or station.status.text != refusals[other]: return false
		if station.title.text != "DEAD SIGNAL · Review selected source file" or not _press(station,"Back without reading"): return false
	if not _choose(station,"Choose one local source file",path) or not _shows(station,path) or not _press(station,"Read selected file for local review") or station.title.text != SNAPSHOT: return false
	var label := _line(station)
	var captured := _text(station)
	if label == null or captured == null or label.text != path.get_file() or captured.editable: return false
	var digest := captured.text.sha256_text()
	if not _press(station,"Preview source review") or not _shows(station,"Source label: %s\nSnapshot SHA-256: %s" % [path.get_file(),digest]): return false
	if not _press(station,"Approve exact source and count") or station.status.text != "Saved a redacted local source report.": return false
	return station.title.text == REVIEW and _shows(station,_counts(4,1,0,0,1,1)) and _shows(station,_checks(CLEAN))

# After a restart the file report is still the one shown, and the Archive note is as written.
func _reopened(station: Node) -> bool:
	if not _terminal(station) or not _shows(station,_counts(4,1,0,0,1,1)) or not _mentions(station,"Source label: door.gd"): return false
	if not _shows(station,_checks(CLEAN)): return false
	station._archive()
	if not _press(station,NOTE): return false
	var body := _text(station)
	return body != null and body.text.begins_with("# Plan\n## Steps\nTODO: wire the door") and body.text.ends_with("plain line")

# More matching lines than a report lists: the count is exact, the list stops at its cap, and the
# terminal says both.
func _many(station: Node) -> bool:
	var lines := PackedStringArray()
	for index: int in MANY: lines.append("eval(x)")
	if not _terminal(station) or not _paste(station,"src/many.py","\n".join(lines)) or station.info.text != APPROVAL: return false
	if not _press(station,"Approve exact source and count") or station.status.text != "Saved a redacted local source report.": return false
	var shown := "lines 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 and 58 more (the report lists the first 64)"
	if not _shows(station,_counts(MANY,0,0,0,0,0)) or not _shows(station,_checks(["none",shown,"none","none"])): return false
	if not _press(station,"Preview report for copying") or _text(station) == null: return false
	var report: Variant = JSON.parse_string(_text(station).text)
	if not report is Dictionary or not report.get("checks") is Dictionary: return false
	var found: Dictionary = report.checks.runs_commands
	return int(found.count) == MANY and found.lines.size() == 64 and int(found.lines[0]) == 1 and int(found.lines[63]) == 64

# One selected file that holds each kind of line the four checks look for, beside lines that
# only look alike. The terminal names line numbers; the saved file is the previewed report.
func _reviewed(station: Node, path: String) -> bool:
	if path.is_empty() or not _terminal(station): return false
	station._dead_signal_review_file(path)
	if not _press(station,"Read selected file for local review") or station.title.text != SNAPSHOT: return false
	if not _press(station,"Preview source review") or station.info.text != APPROVAL: return false
	if not _press(station,"Approve exact source and count") or station.status.text != "Saved a redacted local source report.": return false
	if not _shows(station,_counts(14,1,0,0,0,8)) or not _shows(station,_checks(REVIEWED)): return false
	if not _press(station,"Preview report for copying") or station.title.text != PREVIEW: return false
	var shown := _text(station)
	if shown == null or shown.editable or "CHECK_MARKER_63" in shown.text or shown.text != JSON.stringify(station.dead_signal.latest(),"  "): return false
	# The driver finds the saved file and holds it against the text that was on this screen.
	print("DEAD_SIGNAL_DESKTOP_SEEN:" + JSON.stringify({"preview_sha256":shown.text.sha256_text()}))
	return _press(station,"Save this report locally as JSON") and station.status.text == "Report saved locally."

# After a restart the same line numbers are shown and the report can still be previewed.
func _shown(station: Node) -> bool:
	if not _terminal(station) or not _shows(station,_counts(14,1,0,0,0,8)) or not _shows(station,_checks(REVIEWED)): return false
	if not _mentions(station,"Source label: review.py") or not _press(station,"Preview report for copying"): return false
	var shown := _text(station)
	return shown != null and not shown.editable and not ("CHECK_MARKER_63" in shown.text) and _button(station,"Save this report locally as JSON")

# A saved report whose check results this version could not have written is not shown at all:
# no counts, no line numbers and nothing to copy or save. The terminal says that it cannot read it.
func _tampered(station: Node) -> bool:
	if not _terminal(station) or _last(station) or _mentions(station,"Four fixed text patterns") or _mentions(station,"Source label"): return false
	if not _mentions(station,"This build cannot read the last report, so it is not shown."): return false
	return not _button(station,"Preview report for copying") and station.dead_signal.latest().is_empty() and _button(station,"Review pasted source snapshot")

# Gather files one by one, each shown exactly before it is added. Two files cannot share a label.
# Look at one again, leave one out, then discard the rest.
func _gather(station: Node, paths: Array) -> bool:
	if paths.size() != 3 or not _terminal(station) or not _collect(station,paths[0],"src/door.gd"): return false
	if station.title.text != SET or station.status.text != "Gathered src/door.gd. Nothing was counted or saved.": return false
	if not _collect(station,paths[1],"src/door.gd") or station.status.text != "Two files have the label src/door.gd. Give each its own." or station.title.text != "DEAD SIGNAL · Approve Snapshot": return false
	if not _press(station,"Cancel and discard paste") or not _press(station,"Continue the review set (1 gathered)") or station.title.text != SET: return false
	if not _collect(station,paths[1],"notes.txt") or not _press(station,"Look at notes.txt again") or station.title.text != "DEAD SIGNAL · Gathered File": return false
	var shown := _text(station)
	if shown == null or shown.editable or shown.text != FileAccess.get_file_as_string(paths[1]).replace("\r\n","\n"): return false
	if not _press(station,"Back to the review set") or not await _focused("Look at notes.txt again"): return false
	if not _press(station,"Leave out src/door.gd") or station.status.text != "Left out src/door.gd." or not await _focused("Leave out notes.txt"): return false
	if _button(station,"Look at src/door.gd again") or not _button(station,"Look at notes.txt again"): return false
	# Eight at most.
	for number in 7:
		if not _press(station,"Add a pasted snapshot"): return false
		_line(station).text = "part-%d.gd" % number
		_text(station).text = "part"
		if not _press(station,"Preview source review") or not _press(station,ADD): return false
	if _button(station,"Add a pasted snapshot") or _button(station,"Add a local source file") or not _button(station,"Approve these exact files and count (8)"): return false
	if not _press(station,"Discard the gathered files") or station.title.text != REVIEW or _mentions_button(station,"Continue the review set"): return false
	# What no button offers, the store refuses too: a ninth file, and text other than what was reviewed.
	var nine := range(9).map(func(number: int) -> Dictionary: return {"label":"n%d.gd" % number,"body":"part"})
	var one := [{"label":"n.gd","body":"part"}]
	var reviewed: Dictionary = station.dead_signal.preview_set(one)
	if station.dead_signal.preview_set(nine).ok or not reviewed.ok or station.dead_signal.run_set(one,"").ok: return false
	if station.dead_signal.run_set([{"label":"n.gd","body":"other"}],reviewed.fingerprint).ok or station.dead_signal.run_set([{"label":"m.gd","body":"part"}],reviewed.fingerprint).ok: return false
	# Gathered again and left there: closing the app forgets it.
	return _collect(station,paths[0],"src/door.gd") and _press(station,"Back to Local Review") and _button(station,"Continue the review set (1 gathered)")

func _count_set(station: Node, paths: Array) -> bool:
	if paths.size() != 4 or not _terminal(station): return false
	var labels := ["src/door.gd","notes.txt","long.py","review.py"]
	for index in 4:
		if not _collect(station,paths[index],labels[index]): return false
	# What one approval does is said before it is given.
	if station.title.text != SET or station.info.text != SET_APPROVAL: return false
	if not _press(station,"Approve these exact files and count (4)") or station.status.text != "Saved a redacted report of the gathered files.": return false
	return station.title.text == REVIEW and not _mentions_button(station,"Continue the review set") and _located(station)

func _trace(station: Node, paths: Array) -> bool:
	if paths.size() != 3 or not _terminal(station) or not _located(station) or not _button(station,"Check a file against this report"): return false
	var folder: String = paths[0].get_base_dir()
	for expected: Array in [[paths[0],"The same text as when it was reviewed: src/door.gd."],[paths[2],"Not the text that was reviewed as long.py.","\n"],
			[folder.path_join("missing.gd"),"This file could not be opened."],[folder.path_join("big.gd"),"This file is larger than the 8 KiB review limit."]]:
		if not _checked(station,expected[0],expected[1],expected[2] if expected.size() == 3 else ""): return false
	if not _press(station,"Preview report for copying"): return false
	var shown := _text(station)
	if shown == null or "MARKER" in shown.text or JSON.parse_string(shown.text) == null: return false
	if not _press(station,"Save this report locally as JSON") or station.status.text != "Report saved locally.": return false
	var saved := FileAccess.get_file_as_string(station.info.text.trim_prefix("Saved to: "))
	return not saved.is_empty() and saved == shown.text

# Until the button is pressed nothing is read: a file changed before that is judged as changed.
func _checked(station: Node, path: String, answer: String, added: String = "") -> bool:
	if not _choose(station,"Check a file against this report",path): return false
	if station.title.text != "DEAD SIGNAL · Check a File" or not _shows(station,path) or station.status.text != "This file has not been read yet.": return false
	if not added.is_empty():
		var file := FileAccess.open(path,FileAccess.READ_WRITE)
		file.seek_end()
		file.store_string(added)
		file.close()
	if not _press(station,"Read selected file and compare") or station.status.text != answer: return false
	if station.info.text.begins_with("No file has been read") == FileAccess.file_exists(path) and not answer.contains("larger than"): return false
	return _press(station,"Back to Local Review") and station.title.text == REVIEW

func _glance(station: Node) -> bool:
	if not _terminal(station): return false
	var seen := {"labels":[], "buttons":[]}
	for control: Node in station.features.get_children():
		if control is Label: seen.labels.append(control.text)
		elif control is Button and not control is OptionButton: seen.buttons.append(control.text)
	print("DEAD_SIGNAL_DESKTOP_SEEN:" + JSON.stringify(seen))
	return true

# A full set: two files of one name, one text pasted from a file with Windows line ends, five more.
func _eight(station: Node, paths: Array) -> bool:
	if paths.size() != 3 or not _terminal(station) or not _collect(station,paths[0],"a/util.py") or not _collect(station,paths[1],"b/util.py"): return false
	if not _press(station,"Add a pasted snapshot"): return false
	_line(station).text = "win/notes.txt"
	_text(station).insert_text_at_caret(FileAccess.get_file_as_string(paths[2]))
	if not _press(station,"Preview source review") or not _press(station,ADD): return false
	for number in 5:
		if not _press(station,"Add a pasted snapshot"): return false
		_line(station).text = "part-%d.gd" % number
		_text(station).text = "part = %d" % number
		if not _press(station,"Preview source review") or not _press(station,ADD): return false
	return _press(station,"Approve these exact files and count (8)") and station.title.text == REVIEW

# After a restart all eight are shown, and the file checks say no more than they know.
func _names(station: Node, paths: Array) -> bool:
	if paths.size() != 3 or not _terminal(station): return false
	for shown: String in ["a/util.py · 1 lines","b/util.py · 1 lines","win/notes.txt · 6 lines","part-0.gd · 1 lines","part-4.gd · 1 lines"]:
		if not _shows(station,shown) or _matched(station,shown) != NO_MATCH: return false
	if not _shows(station,SET_HELP): return false
	return (_checked(station,paths[2],"The same text as when it was reviewed, apart from its line ends: win/notes.txt.")
		and _checked(station,paths[0],"Not the text that was reviewed as a/util.py or b/util.py.","# changed")
		and _checked(station,paths[1],"The same text as when it was reviewed: b/util.py."))

# What the four patterns matched in one file of a set: the label that closes that file's part of
# the report, after its heading, its hash and where its counted things are.
func _matched(station: Node, heading: String) -> String:
	var labels: Array = station.features.get_children().filter(func(control: Node) -> bool: return control is Label)
	for index in labels.size() - 3:
		if labels[index].text == heading: return labels[index + 3].text
	return ""

# What the terminal says of the four files, line by line. The patterns are named once, and each
# file says what they matched in it: three files nothing, one file each of the four.
func _located(station: Node) -> bool:
	var first_forty := ", ".join(PackedStringArray(range(1,41).map(str)))
	if not _shows(station,SET_HELP) or _mentions(station,"Four fixed text patterns"): return false
	for clean: String in ["src/door.gd · 4 lines","notes.txt · 6 lines","long.py · 48 lines"]:
		if _matched(station,clean) != NO_MATCH: return false
	if not _shows(station,"review.py · 14 lines") or not _shows(station,"Headings · line 1\nAssignment-like lines · lines 2, 3, 5, 6, 7, 10, 11, 12"): return false
	if _matched(station,"review.py · 14 lines") != "\n".join(["A secret-like name given a quoted value: lines 2, 4",
			"Runs a command or evaluates text as code: lines 9, 11, 13",
			"Address that starts with http:// (not this computer): line 5",
			"Turns off certificate checking: line 8"]): return false
	return (_shows(station,"src/door.gd · 4 lines") and _shows(station,"Headings · line 2\nFIXME · line 2\nAssignment-like lines · line 4")
		and _shows(station,"notes.txt · 6 lines") and _shows(station,"Headings · line 1\nTODO · line 2\nLong lines · line 4")
		and _shows(station,"long.py · 48 lines")
		and _shows(station,"Headings · lines %s (at most 40 are kept)\nTODO · lines %s (at most 40 are kept)\nAssignment-like lines · line 46" % [first_forty,first_forty]))

# Choose a file, read it, name it and add it to the set.
func _collect(station: Node, path: String, label: String) -> bool:
	if not _choose(station,"Add a local source file" if station.title.text == SET else "Choose one local source file",path): return false
	if not _press(station,"Read selected file for local review") or station.title.text != SNAPSHOT: return false
	_line(station).text = label
	return _press(station,"Preview source review") and _press(station,ADD)

# Press a button that opens the file chooser, and answer the chooser with this path.
func _choose(station: Node, caption: String, path: String) -> bool:
	if not _press(station,caption): return false
	for child: Node in station.get_children():
		if child is FileDialog and not child.is_queued_for_deletion():
			child.file_selected.emit(path)
			return true
	return false

func _focused(caption: String) -> bool:
	await process_frame
	await process_frame
	var owner := root.gui_get_focus_owner()
	return owner is Button and owner.text == caption

func _mentions_button(station: Node, start: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and control.text.begins_with(start): return true
	return false

func _terminal(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "dead-signal" or not you.ride.is_empty(): return false
	station._world_panel()
	return _press(station,TERMINAL) and station.title.text == REVIEW

# Open the paste screen, fill its two fields and ask for the preview.
func _paste(station: Node, label: String, body: String) -> bool:
	station.status.text = ""
	if not _press(station,"Review pasted source snapshot") or station.title.text != SNAPSHOT: return false
	var name_field := _line(station)
	var source := _text(station)
	if name_field == null or source == null or not source.editable: return false
	name_field.text = label
	source.text = body
	return _press(station,"Preview source review")

func _counts(lines: int, headings: int, long: int, todos: int, fixmes: int, assignments: int) -> String:
	return "Lines: %d · headings: %d · long lines: %d\nTODO: %d · FIXME: %d · assignment-like lines: %d" % [
		lines,headings,long,todos,fixmes,assignments]

# The one label the terminal shows for the four fixed checks, in their fixed order.
func _checks(found: Array) -> String:
	return "\n".join([CHECK_HELP,"A secret-like name given a quoted value: " + found[0],
		"Runs a command or evaluates text as code: " + found[1],
		"Address that starts with http:// (not this computer): " + found[2],
		"Turns off certificate checking: " + found[3]])

func _last(station: Node) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text.begins_with("Last report · "): return true
	return false

func _mentions(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and copy in control.text: return true
	return false

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

func _line(station: Node) -> LineEdit:
	for control: Node in station.features.get_children():
		if control is LineEdit: return control
	return null

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _button(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.text == caption: return true
	return false

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
