extends PanelContainer
## User-authored local reflection, never agent memory or an operational receipt.
signal close_requested
signal dream_requested(seed: int)
signal dream_return_requested
const JOURNAL := "curtain-journal-v1.txt"
const MAX_BYTES := 8192
var editor: TextEdit
var save_button: Button
var close_button: Button
var dream_seed: LineEdit
var dream_button: Button
var dream_status: Label
var dream_active := false
var status: Label
var baseline := PackedByteArray()
var existed := false
var loaded := false
var refused := false

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	for side in ["left","right","top","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var board := VBoxContainer.new()
	board.add_theme_constant_override("separation",8)
	margin.add_child(board)
	var heading := Label.new()
	heading.text = "Curtain Archive · Personal reflection"
	board.add_child(heading)
	var notice := Label.new()
	notice.text = "Optional fictional theatre. Write your own dream or reflection (8 KiB UTF-8). This is a local personal note, not AI memory, task evidence, or an automatic interpretation."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	editor = TextEdit.new()
	editor.accessibility_name = "Personal reflection journal text"
	editor.tab_input_mode = false
	editor.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	editor.size_flags_vertical = Control.SIZE_EXPAND_FILL
	editor.custom_minimum_size.y = 120
	editor.text_changed.connect(_show_status)
	board.add_child(editor)
	status = Label.new()
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(status)
	save_button = Button.new()
	save_button.text = "Save reflection locally"
	save_button.pressed.connect(_save)
	board.add_child(save_button)
	close_button = Button.new()
	close_button.text = "Close reflection"
	close_button.pressed.connect(func() -> void:
		close()
		close_requested.emit())
	board.add_child(close_button)
	var dream_row:=HBoxContainer.new()
	board.add_child(dream_row)
	dream_seed=LineEdit.new()
	dream_seed.max_length=5
	dream_seed.keep_editing_on_text_submit=true
	dream_seed.placeholder_text="Dream seed 0–9999"
	dream_seed.accessibility_name="Optional fictional dream corridor seed, zero through 9999"
	dream_seed.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	dream_row.add_child(dream_seed)
	dream_button=Button.new()
	dream_button.text="Enter dream"
	dream_button.pressed.connect(_dream_action)
	dream_row.add_child(dream_button)
	dream_status=Label.new()
	dream_status.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(dream_status)
	var ring: Array[Control] = [editor,save_button,close_button,dream_seed,dream_button]
	for i in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])
	hide()

static func _valid(bytes: PackedByteArray) -> bool:
	if bytes.size() > MAX_BYTES: return false
	var decoded := bytes.get_string_from_utf8()
	if decoded.to_utf8_buffer() != bytes: return false
	for i in decoded.length():
		var c := decoded.unicode_at(i)
		if c < 32 and c not in [9,10]: return false
		if c >= 127 and c < 160: return false
	return true

static func _read(dir: DirAccess, name: String) -> Dictionary:
	if dir == null or dir.is_link(name) or dir.dir_exists(name): return {}
	if not dir.file_exists(name): return {"exists":false,"bytes":PackedByteArray()}
	var file := FileAccess.open("user://"+name,FileAccess.READ)
	if file == null: return {}
	var length := file.get_length()
	if length > MAX_BYTES:
		file.close()
		return {}
	var bytes := file.get_buffer(length)
	var exact := bytes.size() == length and file.get_length() == length
	file.close()
	if not exact or not _valid(bytes): return {}
	return {"exists":true,"bytes":bytes}

func _dirty() -> bool:
	return loaded and editor.editable and editor.text.to_utf8_buffer() != baseline

func _load() -> void:
	var observed := _read(DirAccess.open("user://"),JOURNAL)
	loaded = true
	refused = observed.is_empty()
	editor.editable = not refused
	save_button.disabled = refused
	baseline = observed.get("bytes",PackedByteArray())
	existed = observed.get("exists",false)
	editor.text = baseline.get_string_from_utf8()
	editor.clear_undo_history()

func _show_status() -> void:
	if refused:
		status.text = "Existing reflection unavailable or invalid; kept unchanged. Save refused."
	elif _dirty():
		status.text = "Unsaved draft. Retained until you quit; Save is explicit."
	else:
		status.text = "No unsaved changes." if existed else "No reflection saved yet."

func open() -> void:
	if not _dirty(): _load()
	_show_status()
	show()
	editor.grab_focus()

func close() -> void:
	dream_seed.clear()
	editor.deselect()
	hide()

func is_open() -> bool:
	return visible

func _prior_unchanged(dir: DirAccess) -> bool:
	if refused or not loaded: return false
	var observed := _read(dir,JOURNAL)
	return not observed.is_empty() and observed.exists == existed and observed.bytes == baseline

func _save() -> void:
	if not is_open() or not editor.editable: return
	var bytes := editor.text.to_utf8_buffer()
	if not _valid(bytes):
		status.text = "Refused: use up to 8 KiB of valid UTF-8 reflection text. Draft retained."
		return
	var dir := DirAccess.open("user://")
	if not _prior_unchanged(dir):
		status.text = "Save refused: existing reflection changed or is unsafe. Draft retained."
		return
	if existed and bytes == baseline:
		status.text = "Already saved locally; no write needed."
		return
	var pending := JOURNAL+".tmp"
	if dir.file_exists(pending) or dir.dir_exists(pending) or dir.is_link(pending):
		status.text = "Save refused: pending reflection file already exists. Draft retained."
		return
	var file := FileAccess.open("user://"+pending,FileAccess.WRITE)
	if file == null:
		status.text = "Could not open local reflection storage. Draft retained."
		return
	file.store_buffer(bytes)
	file.flush()
	var ok := file.get_error() == OK
	file.close()
	var checked := _read(dir,pending)
	ok = ok and not checked.is_empty() and checked.exists and checked.bytes == bytes
	if ok and _prior_unchanged(dir): ok = dir.rename(pending,JOURNAL) == OK
	else: ok = false
	if not ok:
		# Remove only our still-ordinary pending file; same-user filesystem races
		# are outside this Godot data-only boundary.
		if not checked.is_empty() and checked.exists and checked.bytes == bytes and not dir.is_link(pending): dir.remove(pending)
		status.text = "Save refused or failed. Draft retained."
		return
	var written := _read(dir,JOURNAL)
	if written.is_empty() or not written.exists or written.bytes != bytes:
		status.text = "Save verification failed. Draft retained."
		return
	baseline = bytes
	existed = true
	editor.clear_undo_history()
	status.text = "Saved local reflection. No agent or project data changed."

func configure_dream(active: bool) -> void:
	dream_active=active
	dream_seed.editable=not active
	dream_seed.clear()
	dream_button.text="Return from dream" if active else "Enter dream"
	dream_status.text="Fictional session only. Two bounded waiting rooms; Esc returns and clears when walking." if active else "Optional dream corridor: enter a seed and choose Enter dream. No journal save, agents or real work."

func _dream_action() -> void:
	if not is_open(): return
	if dream_active:
		dream_return_requested.emit()
		return
	var raw:=dream_seed.text
	if raw.is_empty() or raw.length()>4:
		dream_status.text="Enter a seed from 0 to 9999 using digits only."
		return
	for i in raw.length():
		if raw.unicode_at(i)<48 or raw.unicode_at(i)>57:
			dream_status.text="Enter a seed from 0 to 9999 using digits only."
			return
	dream_requested.emit(raw.to_int())
