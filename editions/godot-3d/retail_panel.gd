extends PanelContainer
## Original retail catalogue. Only the four already reviewed bundled city GLBs
## can be inspected, and only shared cosmetic layout state can be saved.
signal close_requested
signal expedition_requested

const Assets = preload("res://city_assets.gd")
var _city: Node3D
var _visitor: CharacterBody3D
var _room_choice: OptionButton
var _room_preview: Button
var _room_cancel: Button
var _room_baseline := "original"
var _choice: OptionButton
var _verify: Button
var _report: TextEdit
var _seed: LineEdit
var _preview: Button
var _save: Button
var _status: Label
var _close_button: Button
var _expedition_button: Button

func bind(city: Node3D, visitor: CharacterBody3D) -> void:
	_city = city
	_visitor = visitor

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	for side: String in ["left","top","right","bottom"]:
		margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var board := VBoxContainer.new()
	board.add_theme_constant_override("separation",8)
	margin.add_child(board)
	var heading := Label.new()
	heading.text = "Retail · Bundled City Kit"
	board.add_child(heading)
	var notice := Label.new()
	notice.text = "Fixed original design samples, not your files or cloud storage. Shelves are decorative. Verify a bundled sample or explicitly explore the separate bounded generated aisle."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	_choice = OptionButton.new()
	_choice.accessibility_name = "Reviewed bundled city asset"
	for id in Assets.ASSETS:
		_choice.add_item(id)
	_choice.item_selected.connect(func(_index: int) -> void: _clear_report())
	board.add_child(_choice)
	_verify = Button.new()
	_verify.text = "Verify selected bundled asset"
	_verify.pressed.connect(_verify_asset)
	board.add_child(_verify)
	_report = TextEdit.new()
	_report.accessibility_name = "Bundled asset verification result"
	_report.editable = false
	_report.tab_input_mode = false
	_report.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_report.custom_minimum_size.y = 100
	_report.size_flags_vertical = Control.SIZE_EXPAND_FILL
	board.add_child(_report)
	var explanation := Label.new()
	explanation.text = "Cosmetic seed (shared with City courtyard) changes shelf colors. Preview a fixed room furniture preset, then Save explicitly. Cancel or Close restores unsaved furniture; the seed preview stays session-only."
	explanation.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(explanation)
	_seed = LineEdit.new()
	_seed.keep_editing_on_text_submit = true
	# Retain an invalid fifth-character sentinel, never truncate to a valid four-digit seed.
	_seed.max_length = 5
	_seed.accessibility_name = "Shared city and retail cosmetic seed (0 to 9999)"
	_seed.placeholder_text = "Layout seed (0 to 9999)"
	_seed.text_submitted.connect(func(_text: String) -> void: _preview_seed())
	board.add_child(_seed)
	_preview = Button.new()
	_preview.text = "Preview cosmetic seed"
	_preview.pressed.connect(_preview_seed)
	board.add_child(_preview)
	_save = Button.new()
	_save.text = "Save current cosmetic preview"
	_save.pressed.connect(_save_preview)
	board.add_child(_save)
	var room_row := HBoxContainer.new()
	board.add_child(room_row)
	_room_choice = OptionButton.new()
	_room_choice.accessibility_name = "Retail room furniture preset"
	for label in _city.RETAIL_LAYOUT_LABELS: _room_choice.add_item(label)
	_room_choice.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	room_row.add_child(_room_choice)
	_room_preview = Button.new()
	_room_preview.text = "Preview room"
	_room_preview.pressed.connect(_preview_room)
	room_row.add_child(_room_preview)
	_room_cancel = Button.new()
	_room_cancel.text = "Cancel room preview"
	_room_cancel.pressed.connect(_cancel_room)
	room_row.add_child(_room_cancel)
	_status = Label.new()
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(_status)
	_close_button = Button.new()
	_close_button.text = "Close catalogue"
	_close_button.pressed.connect(func() -> void: close_requested.emit())
	var exit_row := HBoxContainer.new()
	board.add_child(exit_row)
	_close_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	exit_row.add_child(_close_button)
	_expedition_button = Button.new()
	_expedition_button.text = "Generated aisle expedition"
	_expedition_button.pressed.connect(func(): expedition_requested.emit())
	exit_row.add_child(_expedition_button)
	var ring: Array[Control] = [_choice,_verify,_report,_seed,_preview,_save,_room_choice,_room_preview,_room_cancel,_close_button,_expedition_button]
	for i in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])
	hide()

func open() -> void:
	if not is_instance_valid(_city): return
	_clear_report()
	_choice.select(0)
	_seed.text = str(_city.seed)
	_room_baseline = _city.retail_layout
	_city.begin_retail_preview(_visitor)
	_room_choice.select(_city.RETAIL_LAYOUTS.find(_room_baseline))
	_status.text = "Current preview seed %d · %s" % [_city.seed,_city.state_message]
	if not _city.retail_preview_ready(_visitor):
		_status.text = "Move clear of furniture first. Close and reopen the desk before changing room layout."
	show()
	_choice.grab_focus()

func close() -> void:
	if is_open() and is_instance_valid(_city) and is_instance_valid(_visitor):
		if _city.retail_layout != _room_baseline and not _city.restore_retail_preview(_visitor):
			_status.text = "Close refused: prior room could not be restored safely. Preview remains open; nothing saved."
			_room_cancel.grab_focus()
			return
		_city.end_retail_preview(_visitor)
	_clear_report()
	_status.text = ""
	hide()

func is_open() -> bool:
	return visible

func _clear_report() -> void:
	if not is_instance_valid(_report): return
	_report.deselect()
	_report.clear()
	_report.clear_undo_history()

func _verify_asset() -> void:
	if not is_open(): return
	_clear_report()
	var entry := Assets.verify_asset(_choice.get_item_text(_choice.selected))
	if entry.is_empty():
		_report.text = "Selected bundled asset unavailable or mismatched. No integrity or availability inferred."
	else:
		_report.text = "Verified exact reviewed bundled bytes\n%s\nBytes: %d\nSHA-256: %s\nOriginal city kit sample only; no user files inspected." % [entry.id,entry.bytes,entry.sha256]
	_report.clear_undo_history()

func _typed_seed() -> int:
	# No SpinBox expression evaluation, clamping, or deferred focus commit.
	var raw := _seed.text
	if raw.is_empty() or raw.length() > 4: return -1
	for i in raw.length():
		if raw.unicode_at(i) < 48 or raw.unicode_at(i) > 57: return -1
	return raw.to_int()

func _preview_seed() -> void:
	if not is_open() or not is_instance_valid(_city): return
	var seed := _typed_seed()
	if seed < 0:
		_status.text = "Invalid seed. Enter 0 to 9999 using digits only; previous preview unchanged."
		return
	if _city.preview_layout(seed):
		_seed.text = str(_city.seed)
		_status.text = "Preview seed %d. City and shelf palette updated; not saved." % _city.seed

func _preview_room() -> void:
	if not is_open() or not is_instance_valid(_visitor): return
	var index := _room_choice.selected
	if index < 0 or index >= _city.RETAIL_LAYOUTS.size(): return
	if _city.RETAIL_LAYOUTS[index] == _city.retail_layout:
		_status.text = "Room already active; no change." if _city.retail_preview_ready(_visitor) else "Room already active. Move clear of furniture first before changing layout."
		return
	if not _city.retail_preview_ready(_visitor):
		_status.text = "Move clear of furniture first. Close and reopen the desk; no room preview applied."
		return
	if _city.preview_retail_layout(_city.RETAIL_LAYOUTS[index],_visitor.global_position):
		_status.text = "Room preview: %s. Not saved; Cancel or Close restores previous furniture." % _city.RETAIL_LAYOUT_LABELS[index]
	else:
		_status.text = "Room preview refused: candidate furniture would obstruct the visitor or is unavailable."

func _cancel_room() -> void:
	if not is_open() or not is_instance_valid(_visitor): return
	if _city.restore_retail_preview(_visitor):
		_room_choice.select(_city.RETAIL_LAYOUTS.find(_room_baseline))
		_status.text = "Room preview cancelled. Prior furniture restored; no save."
	else:
		_status.text = "Room restore refused: candidate furniture would obstruct the visitor."

func _save_preview() -> void:
	if not is_open() or not is_instance_valid(_city): return
	if _typed_seed() != _city.seed:
		_status.text = "Save refused. Preview a valid entered seed first; existing layout unchanged."
		return
	if _room_choice.selected < 0 or _room_choice.selected >= _city.RETAIL_LAYOUTS.size() or _city.RETAIL_LAYOUTS[_room_choice.selected] != _city.retail_layout:
		_status.text = "Save refused. Preview the selected room first; existing layout unchanged."
		return
	if _city.save_layout():
		_room_baseline = _city.retail_layout
		_city.begin_retail_preview(_visitor)
		_status.text = "Saved cosmetic preview seed %d. No operational data changed." % _city.seed
	else:
		_status.text = "Save refused. Existing local layout and all operational data untouched."
