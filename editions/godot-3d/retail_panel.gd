extends PanelContainer
## Original retail catalogue. Only the four already reviewed bundled city GLBs
## can be inspected, and only shared cosmetic layout state can be saved.
signal close_requested
signal expedition_requested(total: int)
signal recovery_requested

const Assets = preload("res://city_assets.gd")
const BlenderReceipt = preload("res://blender_receipt.gd")
const EvidenceReview = preload("res://research_panel.gd")
const Expedition = preload("res://retail_expedition.gd")
const SHARE_LIMIT := 128
const SHARE_OVERFLOW := "!"
var _catalogue_board: VBoxContainer
var _document_panel: Control
var _document_button: Button
var _recovery_button: Button
var _blender_receipt_button: Button
var _share_board: VBoxContainer
var _share_button: Button
var _share_export: TextEdit
var _share_input: TextEdit
var _share_refresh: Button
var _share_preview: Button
var _share_back: Button
var _share_notice: Label
var _import_expected: Dictionary = {}
var _import_prior: Dictionary = {}
var _city: Node3D
var _visitor: CharacterBody3D
var _room_choice: OptionButton
var _room_preview: Button
var _room_cancel: Button
var _room_baseline := "original"
var _choice: OptionButton
var _verify: Button
var _inspect: Button
var _report: TextEdit
var _seed: LineEdit
var _preview: Button
var _save: Button
var _status: Label
var _close_button: Button
var _expedition_button: Button
var _expedition_length: OptionButton
var _expedition_active := false

func bind(city: Node3D, visitor: CharacterBody3D) -> void:
	_city = city
	_visitor = visitor

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	for side: String in ["left","top","right","bottom"]:
		margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var outer := VBoxContainer.new()
	margin.add_child(outer)
	var board := VBoxContainer.new()
	_catalogue_board=board
	board.size_flags_vertical=Control.SIZE_EXPAND_FILL
	board.add_theme_constant_override("separation",8)
	outer.add_child(board)
	var title_row := HBoxContainer.new()
	board.add_child(title_row)
	var heading := Label.new()
	heading.text = "Retail · Bundled City Kit"
	heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title_row.add_child(heading)
	_document_button = Button.new()
	_document_button.text = "Review pasted text"
	_document_button.accessibility_name = "Review pasted plain text document (no file access)"
	_document_button.pressed.connect(_open_document)
	title_row.add_child(_document_button)
	var notice := Label.new()
	notice.text = "Fixed original design samples, not your files or cloud storage. Shelves are decorative. Verify a bundled sample or explicitly explore the separate bounded generated aisle."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	_choice = OptionButton.new()
	_choice.accessibility_name = "Reviewed bundled city asset"
	for id in Assets.ASSETS:
		_choice.add_item(id)
	_choice.item_selected.connect(func(_index: int) -> void: _clear_report())
	var asset_row:=HBoxContainer.new()
	board.add_child(asset_row)
	_choice.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	asset_row.add_child(_choice)
	_inspect=Button.new()
	_inspect.text="Inspect geometry"
	_inspect.accessibility_name="Inspect selected original bundled mesh geometry in asset-local metres"
	_inspect.tooltip_text="Fresh exact pin and transient mesh decode. Actual triangle/surface/mesh counts and local dimensions; no scene insertion, imported user asset or GPU claim."
	_inspect.pressed.connect(_inspect_geometry)
	asset_row.add_child(_inspect)
	_verify = Button.new()
	_verify.text = "Verify selected bundled asset"
	_verify.pressed.connect(_verify_asset)
	var verify_row:=HBoxContainer.new()
	board.add_child(verify_row)
	_verify.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	verify_row.add_child(_verify)
	_recovery_button=Button.new()
	_recovery_button.text="Notebook recovery"
	_recovery_button.accessibility_name="Open fixed local notebook recovery snapshot (no file chooser)"
	_recovery_button.pressed.connect(func(): recovery_requested.emit())
	verify_row.add_child(_recovery_button)
	_blender_receipt_button=Button.new()
	_blender_receipt_button.text="Paste Blender receipt"
	_blender_receipt_button.accessibility_name="Paste supplied Blender validation receipt and compare to original bundled City Kit"
	_blender_receipt_button.tooltip_text="Paste only the exact compact JSON receipt. Unsigned consistency check, no Blender launch or user file access."
	_blender_receipt_button.pressed.connect(_paste_blender_receipt)
	verify_row.add_child(_blender_receipt_button)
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
	var seed_row:=HBoxContainer.new()
	board.add_child(seed_row)
	_seed.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	seed_row.add_child(_seed)
	_expedition_length=OptionButton.new()
	_expedition_length.accessibility_name="Finite expedition length in aisles"
	_expedition_length.tooltip_text="Choose 12 standard, 24 extended, or 48 extended aisles. Three resident at a time; no profile change."
	for count in Expedition.SECTOR_COUNTS: _expedition_length.add_item("%d aisles"%count,count)
	_expedition_length.item_selected.connect(func(_index:int): _expedition_caption())
	seed_row.add_child(_expedition_length)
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
	_expedition_button.pressed.connect(_request_expedition)
	exit_row.add_child(_expedition_button)
	_share_button=Button.new()
	_share_button.text="Share layout"
	_share_button.accessibility_name="Share saved cosmetic layout and preview pasted layout"
	_share_button.pressed.connect(_open_share)
	exit_row.add_child(_share_button)
	_build_share(outer)
	_document_panel = EvidenceReview.new()
	_document_panel.review_heading = "Retail · Document review"
	_document_panel.review_notice = "Paste your chosen plain text (32 KiB max). Review the entered text, literal lines and SHA-256. This is not a file reader, storage or verified research. Nothing is saved or sent."
	_document_panel.dismiss_text = "Back"
	_document_panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
	outer.add_child(_document_panel)
	_document_panel.close_requested.connect(close_document)
	var ring: Array[Control] = [_choice,_verify,_inspect,_report,_seed,_preview,_save,_room_choice,_room_preview,_room_cancel,_close_button,_expedition_button,_share_button,_document_button,_expedition_length,_recovery_button,_blender_receipt_button]
	for i in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])
	hide()

func open() -> void:
	if not is_instance_valid(_city): return
	_import_expected.clear()
	_import_prior.clear()
	_set_import_lock(false)
	_close_share(false)
	_close_document(false)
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
	_close_document(false)
	if is_open() and not _import_expected.is_empty():
		if not _restore_import(): return
	if is_open() and is_instance_valid(_city) and is_instance_valid(_visitor):
		if _city.retail_layout != _room_baseline and not _city.restore_retail_preview(_visitor):
			_status.text = "Close refused: prior room could not be restored safely. Preview remains open; nothing saved."
			_room_cancel.grab_focus()
			return
		_city.end_retail_preview(_visitor)
	_close_share(false)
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
	if not is_open() or not _catalogue_board.is_visible_in_tree() or not _verify.is_visible_in_tree() or _verify.disabled: return
	_clear_report()
	if _choice.selected<0 or _choice.selected>=_choice.item_count: return
	var entry := Assets.verify_asset(_choice.get_item_text(_choice.selected))
	if entry.is_empty():
		_report.text = "Selected bundled asset unavailable or mismatched. No integrity or availability inferred."
	else:
		_report.text = "Verified exact reviewed bundled bytes\n%s\nBytes: %d\nSHA-256: %s\nOriginal city kit sample only; no user files inspected." % [entry.id,entry.bytes,entry.sha256]
	_report.clear_undo_history()

func _blender_receipt_current() -> bool:
	return is_open() and _catalogue_board.is_visible_in_tree() and _blender_receipt_button.is_visible_in_tree() and not _blender_receipt_button.disabled and not share_is_open() and not document_is_open()

func _paste_blender_receipt() -> void:
	if not _blender_receipt_current(): return
	# Explicit button only. Never automatically read, edit, copy or retain
	# the OS clipboard, and never display the untrusted pasted receipt.
	_review_blender_receipt(DisplayServer.clipboard_get() if DisplayServer.has_feature(DisplayServer.FEATURE_CLIPBOARD) else "")

func _review_blender_receipt(raw: String) -> void:
	if not _blender_receipt_current(): return
	_clear_report()
	_report.text=BlenderReceipt.render(BlenderReceipt.compare_receipt(raw))
	_report.clear_undo_history()

func _inspect_geometry() -> void:
	if not is_open() or not _catalogue_board.is_visible_in_tree() or not _inspect.is_visible_in_tree() or _inspect.disabled or share_is_open() or document_is_open(): return
	_clear_report()
	var selected: int = _choice.selected
	if selected<0 or selected>=_choice.item_count: return
	var id := _choice.get_item_text(selected)
	var facts := Assets.inspect_asset_geometry(id)
	# A refused decode never uses a prior renderer cache or partial metrics.
	if facts.is_empty():
		_report.text = "Selected bundled geometry unavailable or mismatched. No geometry inferred."
	else:
		var bounds: AABB=facts.bounds
		_report.text = "Geometry inspected from exact reviewed bundled bytes\n%s\nBytes: %d · SHA-256: %s\nTriangle count: %d · Mesh instances: %d · Surfaces: %d\nAsset-local AABB size (metres), X/Y/Z: %.3f / %.3f / %.3f\nAsset-local min X/Y/Z (m): %.3f / %.3f / %.3f\nOriginal City Kit · MIT (documented source license). Not a GPU, screen, collision or performance measurement." % [facts.id,facts.bytes,facts.sha256,facts.triangles,facts.meshes,facts.surfaces,bounds.size.x,bounds.size.y,bounds.size.z,bounds.position.x,bounds.position.y,bounds.position.z]
	_report.clear_undo_history()

func _typed_seed() -> int:
	# No SpinBox expression evaluation, clamping, or deferred focus commit.
	var raw := _seed.text
	if raw.is_empty() or raw.length() > 4: return -1
	for i in raw.length():
		if raw.unicode_at(i) < 48 or raw.unicode_at(i) > 57: return -1
	return raw.to_int()

func _preview_seed() -> void:
	if not is_open() or not is_instance_valid(_city) or not _import_expected.is_empty(): return
	var seed := _typed_seed()
	if seed < 0:
		_status.text = "Invalid seed. Enter 0 to 9999 using digits only; previous preview unchanged."
		return
	if _city.preview_layout(seed):
		_seed.text = str(_city.seed)
		_status.text = "Preview seed %d. City and shelf palette updated; not saved." % _city.seed

func _preview_room() -> void:
	if not is_open() or not is_instance_valid(_visitor) or not _import_expected.is_empty(): return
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
	if not _import_expected.is_empty():
		_restore_import()
		return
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
	if not _import_expected.is_empty():
		if not _city.retail_preview_ready(_visitor) or _city.seed!=_import_expected.seed or _city.decor!=_import_expected.decor or _city.retail_layout!=_import_expected.retail:
			_status.text="Save refused: shared preview no longer matches the confirmed values or visitor. Cancel it before retrying."
			return
	if _city.save_layout():
		_import_expected.clear()
		_import_prior.clear()
		_set_import_lock(false)
		_room_baseline = _city.retail_layout
		_city.begin_retail_preview(_visitor)
		_status.text = "Saved cosmetic preview seed %d. No operational data changed." % _city.seed
	else:
		_status.text = "Save refused. Existing local layout and all operational data untouched."


func _build_share(parent: VBoxContainer) -> void:
	_share_board=VBoxContainer.new()
	_share_board.size_flags_vertical=Control.SIZE_EXPAND_FILL
	_share_board.add_theme_constant_override("separation",8)
	parent.add_child(_share_board)
	var title:=Label.new()
	title.text="Share saved cosmetic layout"
	_share_board.add_child(title)
	var notice:=Label.new()
	notice.text="Only saved seed, decoration and furniture preset. Select the verified saved snapshot text; no automatic copy, file or network transfer. Paste exact compact canonical layout JSON (v1, v2 or v3) to preview, then Save from the catalogue."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	_share_board.add_child(notice)
	_share_export=TextEdit.new()
	_share_export.editable=false
	_share_export.tab_input_mode=false
	_share_export.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	_share_export.custom_minimum_size.y=84
	_share_export.size_flags_vertical=Control.SIZE_EXPAND_FILL
	_share_export.accessibility_name="Verified saved layout snapshot, selectable read-only text"
	_share_board.add_child(_share_export)
	_share_refresh=Button.new()
	_share_refresh.text="Refresh verified saved snapshot"
	_share_refresh.pressed.connect(_refresh_share)
	_share_board.add_child(_share_refresh)
	var paste_label:=Label.new()
	paste_label.text="Pasted layout (max 128 UTF-8 bytes)"
	_share_board.add_child(paste_label)
	_share_input=TextEdit.new()
	_share_input.tab_input_mode=false
	_share_input.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	_share_input.custom_minimum_size.y=84
	_share_input.size_flags_vertical=Control.SIZE_EXPAND_FILL
	_share_input.accessibility_name="Paste exact canonical layout JSON to review"
	_share_input.text_changed.connect(_limit_share_input)
	_share_board.add_child(_share_input)
	_share_notice=Label.new()
	_share_notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	_share_board.add_child(_share_notice)
	_share_preview=Button.new()
	_share_preview.text="Preview pasted layout (not saved)"
	_share_preview.pressed.connect(_preview_shared)
	_share_board.add_child(_share_preview)
	_share_back=Button.new()
	_share_back.text="Back to catalogue"
	_share_back.pressed.connect(func(): close_share())
	_share_board.add_child(_share_back)
	var ring: Array[Control]=[_share_export,_share_refresh,_share_input,_share_preview,_share_back]
	for i in ring.size():
		ring[i].focus_next=ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous=ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])
	_share_board.hide()

func share_is_open() -> bool:
	return is_open() and _share_board.visible

func _open_share() -> void:
	if not is_open() or document_is_open(): return
	_clear_report()
	_clear_share_fields()
	_catalogue_board.hide()
	_share_board.show()
	_refresh_share()
	_share_export.grab_focus()

func close_share() -> void:
	_close_share(true)

func _close_share(focus: bool) -> void:
	_clear_share_fields()
	_share_board.hide()
	_catalogue_board.show()
	if focus and is_open(): _share_button.grab_focus()

func _clear_share_fields() -> void:
	for field in [_share_export,_share_input]:
		field.deselect()
		field.clear()
		field.clear_undo_history()
	_share_notice.text=""

func _refresh_share() -> void:
	if not share_is_open(): return
	_share_export.deselect()
	_share_export.text=_city.saved_layout_share()
	_share_export.clear_undo_history()
	_share_notice.text="No current verified saved layout to share. Unsaved, invalid or stale local data is not exported." if _share_export.text.is_empty() else "Saved snapshot verified at this read. Refresh to recheck. Preview changes are not exported."

func _limit_share_input() -> void:
	var raw:=_share_input.text
	# TextEdit preserves raw line breaks; never trim or normalize into a
	# valid record. Keep an invalid sentinel rather than a valid prefix.
	if raw.length()>SHARE_LIMIT or raw.to_utf8_buffer().size()>SHARE_LIMIT:
		_share_input.text=SHARE_OVERFLOW
		_share_input.clear_undo_history()
		if share_is_open(): _share_notice.text="Input exceeded 128 UTF-8 bytes. Paste a complete bounded layout again."

func _set_import_lock(active: bool) -> void:
	_seed.editable=not active
	_room_choice.disabled=active
	_preview.disabled=active
	_room_preview.disabled=active
	_room_cancel.text="Cancel shared preview" if active else "Cancel room preview"

func _preview_shared() -> void:
	if not share_is_open() or not is_instance_valid(_visitor): return
	_limit_share_input()
	if not _import_expected.is_empty():
		_share_notice.text="Save or cancel the current shared preview before previewing another."
		return
	if _city.retail_layout!=_room_baseline:
		_share_notice.text="Save or cancel the current room furniture preview first."
		return
	var prior: Dictionary={"seed":_city.seed,"decor":_city.decor,"retail":_city.retail_layout}
	var found: Dictionary=_city.preview_shared_layout(_share_input.text,_visitor)
	if found.has("error"):
		_share_notice.text=found.error+" No preview or save changed."
		return
	_import_prior=prior
	_import_expected=found
	_seed.text=str(found.seed)
	_room_choice.select(_city.RETAIL_LAYOUTS.find(found.retail))
	_set_import_lock(true)
	_close_share(false)
	_status.text="Shared preview (NOT SAVED): seed %d · decor %s · furniture %s. Save or Cancel this exact preview." % [found.seed,found.decor,found.retail]
	_save.grab_focus()

func _restore_import() -> bool:
	if _import_expected.is_empty(): return true
	if not _city.restore_retail_preview(_visitor):
		_status.text="Shared preview rollback refused: prior room could not be restored safely. Nothing saved."
		_close_share(false)
		_room_cancel.grab_focus()
		return false
	_city.preview_layout(_import_prior.seed)
	_city.preview_decor(_import_prior.decor)
	_seed.text=str(_city.seed)
	_room_choice.select(_city.RETAIL_LAYOUTS.find(_city.retail_layout))
	_import_expected.clear()
	_import_prior.clear()
	_set_import_lock(false)
	_status.text="Shared preview cancelled. Prior session seed, decoration and furniture restored; nothing saved."
	return true

func document_is_open() -> bool:
	return is_open() and _document_panel.is_open()

func _open_document() -> void:
	if not is_open() or share_is_open() or document_is_open(): return
	_clear_report()
	_catalogue_board.hide()
	_document_panel.open()

func close_document() -> void:
	_close_document(true)

func _close_document(focus: bool) -> void:
	if not is_instance_valid(_document_panel): return
	if _document_panel.is_open(): _document_panel.close()
	if not share_is_open(): _catalogue_board.show()
	if focus and is_open(): _document_button.grab_focus()

func configure_expedition(running: bool,total: int) -> void:
	_expedition_active=running
	var index:=Expedition.SECTOR_COUNTS.find(total if running else Expedition.COUNT)
	_expedition_length.select(index if index>=0 else 0)
	_expedition_length.disabled=running
	_document_button.focus_next=_document_button.get_path_to(_recovery_button if running else _expedition_length)
	_choice.focus_previous=_choice.get_path_to(_blender_receipt_button)
	_recovery_button.focus_previous=_recovery_button.get_path_to(_document_button if running else _expedition_length)
	_expedition_caption()

func _expedition_caption() -> void:
	if _expedition_active:
		_expedition_button.text="Return to Retail sample room"
	elif _expedition_length.get_selected_id()==Expedition.COUNT:
		_expedition_button.text="Generated aisle expedition"
	else:
		_expedition_button.text="Explore %d aisles"%_expedition_length.get_selected_id()

func _request_expedition() -> void:
	if not is_open(): return
	var total:=_expedition_length.get_selected_id()
	if total in Expedition.SECTOR_COUNTS: expedition_requested.emit(total)
