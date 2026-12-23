extends RefCounted

const Exact = preload("res://src/exact_text.gd")
const Store = preload("res://src/abyssal.gd")
const ScopedText = preload("res://src/scoped_text.gd")
var store: RefCounted
var profile: RefCounted
const ASSESSMENTS := {"unknown":"Unknown", "inferred":"Inferred by you", "confirmed_in_source":"Confirmed in source (exact quote)"}
const LONGER := "A longer file, up to 2 MiB, can be read once and cut at line ends into parts of at most 32 KiB. Only a line longer than that is cut inside. Each part is reviewed and saved as its own Archive note."
# A file in more parts than this is too long to look through one button at a time, so its parts can be
# searched, and the screen says that they may not all fit.
const PARTS_AT_A_GLANCE := 8
const ROOM := "All Archive notes share one save file of at most 1 MiB, so save only the parts you need."
const ACROSS := "This search looks inside each part. Words that run across a cut inside a line are not found."
# A longer file that was read in parts, kept in memory only: its name, its parts and which of them
# were saved in this sitting. Nothing of it is written anywhere until a part is saved as a note.
var held := {}

func _init(source: RefCounted) -> void:
	profile = source
	store = Store.new(profile)

func open(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Evidence Archive"
	ui.info.text = "Pin an Archive note revision to a claim you write. A current revision is not proof the claim is true."
	if store.unreadable(): ui.features.add_child(ui._label(Store.UNREADABLE))
	ui._btn("Review pasted source", _import_source.bind(ui,{}))
	ui._btn("Choose a local text source", _pick_source.bind(ui))
	if not held.is_empty():
		ui._btn("Return to the held file (%d of %d parts saved)" % [_saved_parts().size(), held.parts.size()], _parts.bind(ui))
	var notes: Array = profile.state.notes.keys()
	notes.sort()
	if not notes.is_empty():
		var pick := OptionButton.new()
		pick.accessibility_name = "Archive note"
		for note: String in notes: pick.add_item(note)
		ui.features.add_child(pick)
		var fragment := LineEdit.new()
		fragment.placeholder_text = "Find text in this source"
		fragment.max_length = 240
		ui.features.add_child(fragment)
		var matches: Label = ui._label("")
		ui._btn("Find source passages", func() -> void:
			var result: Dictionary = store.find_evidence(str(notes[pick.selected]), fragment.text)
			if not result.ok:
				matches.text = result.error
				return
			var lines := PackedStringArray()
			for row: Dictionary in result.matches:
				lines.append("Line %d: %s" % [row.line, row.excerpt])
			if result.more: lines.append("More lines match. Only the first %d are listed; add words to narrow the search." % Store.MATCH_LIMIT)
			matches.text = "No matches." if lines.is_empty() else "\n".join(lines))
		ui.features.add_child(matches)
		pick.item_selected.connect(func(_index: int) -> void: matches.text = "")
		var claim := TextEdit.new()
		claim.custom_minimum_size.y = 104
		claim.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
		claim.placeholder_text = "Write the claim, including any uncertainty."
		ui.features.add_child(claim)
		var assessment := OptionButton.new()
		assessment.accessibility_name = "Claim assessment"
		for key: String in ASSESSMENTS: assessment.add_item(ASSESSMENTS[key])
		ui.features.add_child(ui._label("Claim assessment"))
		ui.features.add_child(assessment)
		var line := SpinBox.new()
		line.accessibility_name = "Source line, 0 for none"
		line.get_line_edit().accessibility_name = "Source line, 0 for none"
		line.min_value = 0
		line.max_value = Store.NOTE_LIMIT + 1
		ui.features.add_child(ui._label("Source line (0 = none)"))
		ui.features.add_child(line)
		ui._btn("Preview citation",func() -> void:
			var result: Dictionary = store.preview(str(notes[pick.selected]), claim.text, ASSESSMENTS.keys()[assessment.selected], int(line.value))
			if result.get("ok",false): _approve(ui,result)
			else: ui.status.text = result.get("error","Unable to preview citation."))
	else:
		ui.features.add_child(ui._label("Create a source note in the shared Archive first."))
	var rows: Array = store.citations()
	if not rows.is_empty():
		ui._btn("Preview citation report", _report.bind(ui))
	for row: Dictionary in rows:
		ui.features.add_child(ui._label("[%s · %s] %s\nSource: %s · %s UTC" % [row.status, ASSESSMENTS[row.assessment], row.claim, row.note, row.utc]))
		ui._btn("Review removal of citation #%d" % int(row.id),_remove.bind(ui,row))
	ui._btn("Open shared Archive",ui._archive)
	ui._btn("Back to World Directory",ui._world_panel)

func _approve(ui: Control, preview: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Confirm citation"
	ui.info.text = "Only this source revision and your exact claim are linked. The source body is not copied."
	ui.features.add_child(ui._label("Claim: " + str(preview.claim)))
	ui.features.add_child(ui._label("Archive note: " + str(preview.note)))
	ui.features.add_child(ui._label("Assessment: " + str(ASSESSMENTS[preview.assessment])))
	if int(preview.line) > 0:
		var source_line := TextEdit.new()
		source_line.accessibility_name = "Reviewed source line %d" % int(preview.line)
		source_line.editable = false
		source_line.custom_minimum_size.y = 96
		source_line.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
		source_line.text = str(preview.excerpt)
		ui.features.add_child(ui._label("Reviewed source line %d" % int(preview.line)))
		ui.features.add_child(source_line)
	ui._btn("Save citation locally",func() -> void:
		var result: Dictionary = store.save_citation(preview.note, preview.claim, preview.fingerprint, preview.assessment, int(preview.line))
		ui.status.text = result.get("error","Local citation saved. No external verification performed.")
		if result.get("ok",false): open(ui))
	ui._btn("Back without saving",open.bind(ui))

func _remove(ui: Control, row: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Remove citation"
	ui.info.text = "The original Archive note is not changed."
	ui.features.add_child(ui._label(str(row.claim)))
	ui._btn("Remove citation #%d" % int(row.id),func() -> void:
		var result: Dictionary = store.remove_citation(int(row.id))
		ui.status.text = result.get("error","Citation removed; Archive note unchanged.")
		if result.get("ok",false): open(ui))
	ui._btn("Keep citation",open.bind(ui))

func _pick_source(ui: Control) -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.md, *.txt, *.json, *.csv ; Small UTF-8 text files"])
	chooser.use_native_dialog = true
	ui.add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		_review_selected(ui,path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

func _review_selected(ui: Control, path: String) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Review selected file"
	ui.info.text = "No file has been read. Continue to read only this selected UTF-8 text file, up to 32 KiB. Nothing is sent to a model or saved yet."
	ui.features.add_child(ui._label(path))
	ui._btn("Read selected source into preview",func() -> void:
		var source := ScopedText.read_selected_document(path)
		if source.has("error"): ui.status.text = source.error
		else: _import_source(ui,source))
	ui.features.add_child(ui._label(LONGER))
	ui._btn("Read a longer file in parts",func() -> void:
		var source := ScopedText.read_selected_document_parts(path)
		if source.has("error"): ui.status.text = source.error
		elif source.parts.size() == 1: _import_source(ui,{"name":source.name,"text":source.parts[0].text,"sha256":source.sha256})
		else:
			source["saved"] = {}
			held = source
			_parts(ui))
	ui._btn("Back without reading",open.bind(ui))

# The parts of the held file whose note is still in the Archive as it was saved from here.
func _saved_parts() -> Dictionary:
	var found := {}
	var notes: Variant = profile.state.get("notes")
	for index: Variant in held.get("saved",{}):
		var row: Dictionary = held.saved[index]
		var body: Variant = notes.get(row.note) if notes is Dictionary else null
		if body is String and body.sha256_text() == row.sha256: found[index] = row.note
	return found

func _parts(ui: Control) -> void:
	held["find"] = ""
	ui._clear_details()
	ui.title.text = "ABYSSAL · Parts of a longer file"
	ui.info.text = "This file was read once and is held in memory only. It will not be read again. Each part becomes its own Archive note when you save it."
	var count: int = held.parts.size()
	var saved := _saved_parts()
	var cut := "cut at line ends." if held.cuts == 0 else "cut at line ends, and %d %s inside a line longer than 32 KiB." % [held.cuts, "time" if held.cuts == 1 else "times"]
	ui.features.add_child(ui._label("%s: %d bytes and %s, in %d parts %s" % [held.name, held.bytes, _lines(held.lines), count, cut]))
	if count > PARTS_AT_A_GLANCE:
		ui.features.add_child(ui._label(ROOM))
		_finder(ui)
	for index: int in count: _part_row(ui, index, saved)
	ui._btn("Let go of the held file",func() -> void:
		held = {}
		ui.status.text = "The held file was let go. Saved notes are unchanged."
		open(ui))
	ui._btn("Back to the Evidence Archive",open.bind(ui))

# One part of the held file: a button that opens it for review, or the note it is saved as.
func _part_row(ui: Control, index: int, saved: Dictionary, found := "") -> void:
	var part: Dictionary = held.parts[index]
	var count: int = held.parts.size()
	if saved.has(index):
		ui.features.add_child(ui._label("Part %d of %d, lines %d to %d%s, is saved as: %s" % [index + 1, count, part.first_line, part.last_line, found, saved[index]]))
	else:
		ui._btn("Review part %d of %d (lines %d to %d%s)" % [index + 1, count, part.first_line, part.last_line, found],
			_import_source.bind(ui,{"name":held.name,"text":part.text,"part":index}))

func _finder(ui: Control, typed := "") -> void:
	var word := LineEdit.new()
	word.accessibility_name = "Text to find in the held file"
	word.placeholder_text = "Text to find in the held file"
	word.max_length = 240
	word.text = typed
	ui.features.add_child(word)
	ui._btn("Find in the held file",func() -> void:
		var found: Dictionary = store.find_in_parts(held.parts, word.text)
		if not found.ok: ui.status.text = found.error
		else: _found(ui, found))

# Which parts of the held file hold the typed text, so that only those need to be opened. The search
# reads what is held in memory; the file is not opened again and nothing is saved.
func _found(ui: Control, found: Dictionary) -> void:
	ui._clear_details()
	held["find"] = found.needle
	ui.title.text = "ABYSSAL · Found in the held file"
	ui.info.text = "Only the text held in memory was searched. The file was not read again, and nothing is saved."
	var count: int = held.parts.size()
	var total := 0
	for index: int in found.counts: total += int(found.counts[index])
	ui.features.add_child(ui._label("\"%s\" is on %s of %s, in %d of its %d parts." % [Exact.shown(found.needle), _lines(total), Exact.shown(held.name), found.counts.size(), count]))
	if held.cuts > 0: ui.features.add_child(ui._label(ACROSS))
	var rows := PackedStringArray()
	for row: Dictionary in found.matches:
		rows.append("Part %d, line %d (line %d of the file): %s" % [row.part + 1, row.line, row.file_line, row.excerpt])
	if not rows.is_empty():
		ui._warn("\n".join(rows))
		ui.features.add_child(ui._quote(Exact.shown("\n".join(rows))))
	if total > found.matches.size(): ui.features.add_child(ui._label("Only the first %d lines are listed. The buttons below count every line." % found.matches.size()))
	var saved := _saved_parts()
	for index: int in found.counts: _part_row(ui, index, saved, ", " + _lines(found.counts[index]) + " found")
	_finder(ui, found.needle)
	ui._btn("Back to the parts", _parts.bind(ui))

# After a part is saved or left: back to what was found, if a search led to it, or to all the parts.
func _parts_again(ui: Control) -> void:
	var found: Dictionary = store.find_in_parts(held.parts, held.get("find",""))
	if found.ok: _found(ui, found)
	else: _parts(ui)

func _lines(count: int) -> String:
	return "%d line%s" % [count, "" if count == 1 else "s"]

func _import_source(ui: Control, file: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Import source"
	ui.info.text = "Review this captured text. Saving creates a new local Archive note; the original file will not be read again." if not file.is_empty() else "Paste a plain-text excerpt you have permission to keep. It is stored on this device only if you approve."
	var name := LineEdit.new()
	name.placeholder_text = "New Archive title"
	name.max_length = 240
	var part := int(file.get("part",-1))
	if not file.is_empty(): name.text = "Imported " + str(file.name).left(36)
	if part >= 0:
		var piece: Dictionary = held.parts[part]
		name.text += ", part %d of %d" % [part + 1, held.parts.size()]
		var first := "the rest of line" if piece.inside else "line"
		var where := "Part %d of %d of %s: lines %d to %d of the file. Line 1 of this note is %s %d of the file." % [part + 1, held.parts.size(), held.name, piece.first_line, piece.last_line, first, piece.first_line]
		if part + 1 < held.parts.size() and held.parts[part + 1].inside: where += " Its last line goes on in part %d." % (part + 2)
		ui.features.add_child(ui._label(where))
	ui.features.add_child(name)
	var body := TextEdit.new()
	body.custom_minimum_size.y = 110
	body.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	body.placeholder_text = "Paste source text here (up to 32 KiB)"
	if not file.is_empty():
		body.text = str(file.text)
		body.editable = false
	ui.features.add_child(body)
	ui._btn("Preview source import", func() -> void:
		var scope: Dictionary = store.preview_import(name.text, body.text)
		if not scope.ok:
			ui.status.text = scope.error
			return
		_confirm_import(ui, scope, part))
	ui._btn("Back without saving", (_parts_again if part >= 0 else open).bind(ui))

func _confirm_import(ui: Control, scope: Dictionary, part: int = -1) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Confirm source import"
	ui.info.text = "Review the exact text to be saved in the shared local Archive."
	ui.features.add_child(ui._label(Exact.shown(scope.note)))
	var source := TextEdit.new()
	source.accessibility_name = "Source text to import"
	source.editable = false
	source.custom_minimum_size.y = 140
	source.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	source.text = Exact.shown(scope.body)
	ui._warn(str(scope.note) + "\n" + str(scope.body))
	ui.features.add_child(source)
	ui._btn("Save source locally", func() -> void:
		var result: Dictionary = store.save_import(scope.note, scope.body, scope.fingerprint)
		ui.status.text = result.get("error", "Source saved locally. Text matches do not verify claims.")
		if result.ok and part >= 0:
			held.saved[part] = {"note":scope.note, "sha256":str(scope.body).sha256_text()}
			_parts_again(ui)
		elif result.ok: open(ui))
	ui._btn("Back without saving", (_parts_again if part >= 0 else open).bind(ui))

func _report(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Review citation report"
	ui.info.text = "This report includes your claims and source titles. A quote you entered is part of your claim; the app does not add the surrounding source text."
	var payload := Exact.json(store.report(), "  ")
	var preview := TextEdit.new()
	preview.accessibility_name = "Citation report as it would be saved"
	preview.editable = false
	preview.custom_minimum_size.y = 192
	preview.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	preview.text = payload
	ui.features.add_child(preview)
	ui._btn("Copy this report as JSON", func() -> void:
		if DisplayServer.get_name() == "headless": return
		if Exact.json(store.report(), "  ") != payload:
			ui.status.text = "Citations changed. Review a fresh report."
			return
		DisplayServer.clipboard_set(payload)
		ui.status.text = "Citation report copied.")
	var save: Button = ui._btn("Save this report locally as JSON", func() -> void:
		var result: Dictionary = store.save_report(payload)
		ui.status.text = result.get("error", "Citation report saved locally.")
		if result.ok: ui.info.text = "Keep this file private if it contains sensitive claims or source titles. Saved to: " + str(result.path))
	save.disabled = profile.read_only or not profile.load_error.is_empty()
	ui._btn("Back without copying", open.bind(ui))
