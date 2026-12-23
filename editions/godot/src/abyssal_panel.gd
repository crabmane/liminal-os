extends RefCounted

const Exact = preload("res://src/exact_text.gd")
const Store = preload("res://src/abyssal.gd")
const ScopedText = preload("res://src/scoped_text.gd")
var store: RefCounted
var profile: RefCounted
const ASSESSMENTS := {"unknown":"Unknown", "inferred":"Inferred by you", "confirmed_in_source":"Confirmed in source (exact quote)"}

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
	ui.info.text = "No file has been read. Continue to read only this selected UTF-8 text file, up to 8 KiB. Nothing is sent to a model or saved yet."
	ui.features.add_child(ui._label(path))
	ui._btn("Read selected source into preview",func() -> void:
		var source := ScopedText.read_selected(path)
		if source.has("error"): ui.status.text = source.error
		else: _import_source(ui,source))
	ui._btn("Back without reading",open.bind(ui))

func _import_source(ui: Control, file: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Import source"
	ui.info.text = "Review this captured text. Saving creates a new local Archive note; the original file will not be read again." if not file.is_empty() else "Paste a plain-text excerpt you have permission to keep. It is stored on this device only if you approve."
	var name := LineEdit.new()
	name.placeholder_text = "New Archive title"
	name.max_length = 240
	if not file.is_empty(): name.text = "Imported " + str(file.name).left(36)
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
		_confirm_import(ui, scope))
	ui._btn("Back without saving", open.bind(ui))

func _confirm_import(ui: Control, scope: Dictionary) -> void:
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
		if result.ok: open(ui))
	ui._btn("Back without saving", open.bind(ui))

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
