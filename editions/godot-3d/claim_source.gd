extends TextEdit
## Exact draft before Godot's editable TextEdit can erase standalone CRs.
## Clipboard access is exclusively an explicit owner-clicked Paste source
## button. This readonly view never reads the clipboard itself.
signal draft_changed
signal input_refused
const LIMIT := 32768
var _draft := ""
var _locked := false

func _ready() -> void:
	editable=false
	context_menu_enabled=false
	drag_and_drop_selection_enabled=false
	middle_mouse_paste_enabled=false
	empty_selection_clipboard_enabled=false
	tab_input_mode=false
	wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY

static func normalize(value: String) -> Dictionary:
	if value.length()>LIMIT or value.to_utf8_buffer().size()>LIMIT: return {"ok":false}
	for i: int in value.length():
		var code:=value.unicode_at(i)
		if code==13 and (i+1==value.length() or value.unicode_at(i+1)!=10): return {"ok":false}
		if code<32 and code not in [9,10,13] or (code>=127 and code<=159) or code==65533: return {"ok":false}
	var hidden:=RegEx.new()
	if hidden.compile("[\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}]")!=OK or hidden.search(value)!=null: return {"ok":false}
	return {"ok":true,"text":value.replace("\r\n","\n")}

func draft() -> String: return _draft
func intact() -> bool: return not _locked and text==_draft

func reset() -> void:
	_draft=""
	_locked=false
	_render()
	draft_changed.emit()

func refuse() -> void:
	_draft=""
	_locked=true
	_render()
	input_refused.emit()

func replace_source(value: String) -> bool:
	var checked:=normalize(value)
	if not checked.ok:
		refuse()
		return false
	_draft=checked.text
	_locked=false
	_render()
	draft_changed.emit()
	return true

func _render() -> void:
	text=_draft
	clear_undo_history()
	set_caret_line(get_line_count()-1)
	set_caret_column(get_line(get_line_count()-1).length())

func push_character(value: String) -> void:
	if _locked: return
	if text!=_draft or value.length()!=1 or value=="\r":
		refuse()
		return
	# Validate before insertion; never pass raw source through the widget.
	var combined:=_draft+value
	if not normalize(combined).ok:
		refuse()
		return
	_draft=combined
	_render()
	draft_changed.emit()

func _remove_last() -> void:
	if _locked: return
	if not intact():
		refuse()
		return
	if not _draft.is_empty(): _draft=_draft.left(-1)
	_render()
	draft_changed.emit()

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index==MOUSE_BUTTON_LEFT:
		grab_focus()
		return
	if not event is InputEventKey or not event.pressed: return
	var command: bool=event.ctrl_pressed or event.meta_pressed
	if (command and event.keycode in [KEY_V, KEY_X]) or (event.shift_pressed and event.keycode==KEY_INSERT):
		accept_event()
		refuse()
		return
	if command or event.alt_pressed:
		if event.unicode>0 and event.keycode!=KEY_A and event.keycode!=KEY_C:
			accept_event()
			refuse()
		return
	if event.keycode in [KEY_ENTER,KEY_KP_ENTER]:
		accept_event()
		push_character("\n")
	elif event.keycode==KEY_BACKSPACE:
		accept_event()
		_remove_last()
	elif event.unicode>0:
		accept_event()
		push_character(char(event.unicode))

func _handle_unicode_input(_unicode_char: int,_caret_index: int) -> void: refuse()
func _paste(_caret_index: int) -> void: refuse()
func _paste_primary_clipboard(_caret_index: int) -> void: refuse()
func _cut(_caret_index: int) -> void: refuse()
func _can_drop_data(_position: Vector2,_data: Variant) -> bool: return false
func _drop_data(_position: Vector2,_data: Variant) -> void: refuse()
func _get_drag_data(_position: Vector2) -> Variant: return null
