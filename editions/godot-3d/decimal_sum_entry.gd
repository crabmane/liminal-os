extends TextEdit
## A typed-only numeric draft. The engine's native editable TextEdit
## removes standalone CRs before the application can see them. Keep the
## engine read-only and render our own validated single-key input instead.
signal draft_changed
signal input_refused
const Sum=preload("decimal_sum.gd")
var _draft:=""
var _locked:=false

func _ready()->void:
	editable=false
	context_menu_enabled=false
	drag_and_drop_selection_enabled=false
	middle_mouse_paste_enabled=false
	empty_selection_clipboard_enabled=false
	tab_input_mode=false
	wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY

func draft()->String: return _draft
func intact()->bool: return text==_draft and not _locked

func reset()->void:
	_draft=""
	_locked=false
	_render()
	draft_changed.emit()

func refuse()->void:
	_draft=""
	_locked=true
	_render()
	input_refused.emit()

func _render()->void:
	text=_draft
	clear_undo_history()
	set_caret_line(get_line_count()-1)
	set_caret_column(get_line(get_line_count()-1).length())

## Only this validated single-character path inserts text. Enter is
## represented by a literal LF; CR or arbitrary multi-character input never
## reaches the engine's text normalization.
func push_character(value:String)->void:
	if _locked: return
	if text!=_draft or value.length()!=1 or not (value in ["+","-",".","\n"] or (value.unicode_at(0)>=48 and value.unicode_at(0)<=57)):
		refuse()
		return
	if _draft.length()>=Sum.MAX_TEXT_CHARS or (value!="\n" and _draft.length()-_draft.rfind("\n")-1>=Sum.MAX_UNITS):
		refuse()
		return
	_draft+=value
	_render()
	draft_changed.emit()

func _remove_last()->void:
	if _locked: return
	if text!=_draft:
		refuse()
		return
	if not _draft.is_empty():
		_draft=_draft.left(-1)
		_render()
		draft_changed.emit()

func _gui_input(event:InputEvent)->void:
	if event is InputEventMouseButton and event.pressed and event.button_index==MOUSE_BUTTON_LEFT:
		grab_focus()
		return
	if not event is InputEventKey or not event.pressed: return
	var command:bool=event.ctrl_pressed or event.meta_pressed
	if (command and event.keycode in [KEY_V,KEY_X,KEY_C]) or (event.shift_pressed and event.keycode==KEY_INSERT):
		accept_event()
		refuse()
		return
	if command or event.alt_pressed:
		if event.unicode>0:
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
		if event.unicode in [43,45,46] or (event.unicode>=48 and event.unicode<=57):
			push_character(char(event.unicode))
		else: refuse()

# Belt-and-suspenders virtual hooks: no native clipboard reads, edits,
# content drops, or alternate Unicode insertion even if invoked directly.
func _handle_unicode_input(_unicode_char:int,_caret_index:int)->void: refuse()
func _paste(_caret_index:int)->void: refuse()
func _paste_primary_clipboard(_caret_index:int)->void: refuse()
func _cut(_caret_index:int)->void: refuse()
func _copy(_caret_index:int)->void: refuse()
func _can_drop_data(_position:Vector2,_data:Variant)->bool: return false
func _drop_data(_position:Vector2,_data:Variant)->void: refuse()
func _get_drag_data(_position:Vector2)->Variant: return null
