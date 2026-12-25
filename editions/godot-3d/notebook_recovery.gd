extends PanelContainer
## Owner-initiated data-only snapshot of the existing fixed 3D notebook.
## No arbitrary paths, clipboard calls, network, AI, or automatic writes.
signal close_requested
const Guard=preload("res://curtain_panel.gd")
const NAME := "archive-preview-v1.txt"
const NOTE := "user://"+NAME
const LIMIT := 8192
const SNAPSHOT_LIMIT := 11264
const SCHEMA := "liminal-notebook-recovery/1"
const BASE64_CHARS := "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
var _export: TextEdit
var _paste: TextEdit
var _preview: TextEdit
var _status: Label
var _read_button: Button
var _preview_button: Button
var _restore: Button
var _back: Button
var _expected: Dictionary={}
var _candidate: Dictionary={}
var _source_raw := ""
var _draft_guard: Callable
var _on_restored: Callable

func bind(draft_guard: Callable,on_restored: Callable) -> void:
	_draft_guard=draft_guard
	_on_restored=on_restored

static func encode(bytes: PackedByteArray) -> String:
	if not Guard._valid(bytes): return ""
	return JSON.stringify({"schema":SCHEMA,"bytes":bytes.size(),"sha256":bytes.get_string_from_utf8().sha256_text(),"textBase64":"" if bytes.is_empty() else Marshalls.raw_to_base64(bytes)})

static func decode(raw: String) -> Dictionary:
	if raw.is_empty() or raw.length()>SNAPSHOT_LIMIT or raw.to_utf8_buffer().size()>SNAPSHOT_LIMIT: return {}
	for i in raw.length():
		var c:=raw.unicode_at(i)
		if c<32 or c>126: return {}
	var parser:=JSON.new()
	if parser.parse(raw)!=OK: return {}
	var value: Variant=parser.data
	if not value is Dictionary or value.size()!=4 or value.get("schema")!=SCHEMA or not value.get("textBase64") is String or not value.get("sha256") is String: return {}
	var length: Variant=value.get("bytes")
	if not (length is int or length is float) or not is_finite(float(length)) or length<0 or length>LIMIT or length!=int(length): return {}
	var b64: String=value.textBase64
	if b64.length()!=ceili(float(length)/3.0)*4: return {}
	var padding:=posmod(3-posmod(int(length),3),3)
	for i in b64.length():
		if i>=b64.length()-padding:
			if b64[i]!="=": return {}
		elif not BASE64_CHARS.contains(b64[i]): return {}
	var bytes:=Marshalls.base64_to_raw(b64) if not b64.is_empty() else PackedByteArray()
	if bytes.size()!=int(length) or not Guard._valid(bytes) or encode(bytes)!=raw: return {}
	return {"bytes":bytes,"sha256":value.sha256}

## Display a reversible escaped representation, never visually apply
## authored format/bidi controls. The encoded bytes and digest stay exact.
## Literal backslashes are doubled so authored escape-shaped text is distinct.
static func preview_text(text: String) -> Dictionary:
	var controls:=RegEx.new()
	if controls.compile("\\p{Cf}|[\\x{2028}\\x{2029}]")!=OK: return {}
	var parts:=PackedStringArray()
	for i in text.length():
		var ch:=text[i]
		if ch=="\\":
			parts.append("\\\\")
		elif controls.search(ch)!=null:
			parts.append("\\u{%04X}"%text.unicode_at(i))
		else:
			parts.append(ch)
	return {"text":"".join(parts)}

static func observed() -> Dictionary:
	return Guard._read(DirAccess.open("user://"),NAME)

static func _same(a: Dictionary,b: Dictionary) -> bool:
	return not a.is_empty() and not b.is_empty() and a.exists==b.exists and a.bytes==b.bytes

# Only the existing fixed profile file and its fixed pending name. Same
# protocol as guarded reflection writer; no OS-level sandbox or cross-process lock.
static func restore_bytes(expected: Dictionary,bytes: PackedByteArray) -> bool:
	if not Guard._valid(bytes): return false
	var dir:=DirAccess.open("user://")
	if dir==null or not _same(expected,Guard._read(dir,NAME)): return false
	var pending:=NAME+".tmp"
	if dir.file_exists(pending) or dir.dir_exists(pending) or dir.is_link(pending): return false
	if expected.exists and expected.bytes==bytes: return true
	var file:=FileAccess.open("user://"+pending,FileAccess.WRITE)
	if file==null:return false
	file.store_buffer(bytes)
	file.flush()
	var ok:=file.get_error()==OK
	file.close()
	var checked:=Guard._read(dir,pending)
	ok=ok and not checked.is_empty() and checked.exists and checked.bytes==bytes
	if ok and _same(expected,Guard._read(dir,NAME)): ok=dir.rename(pending,NAME)==OK
	else: ok=false
	if not ok:
		if not checked.is_empty() and checked.exists and checked.bytes==bytes and not dir.is_link(pending): dir.remove(pending)
		return false
	var written:=Guard._read(dir,NAME)
	return not written.is_empty() and written.exists and written.bytes==bytes

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin:=MarginContainer.new()
	for edge in ["left","right","top","bottom"]: margin.add_theme_constant_override("margin_"+edge,16)
	add_child(margin)
	var board:=VBoxContainer.new()
	board.add_theme_constant_override("separation",6)
	margin.add_child(board)
	var title:=Label.new()
	title.text="3D notebook · Recovery snapshot"
	board.add_child(title)
	var notice:=Label.new()
	notice.text="Data-only local notebook (8 KiB). Export includes exact private note text; share carefully. Paste a snapshot, review its text and current saved revision, then explicitly restore. Unsaved drafts are never overwritten."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	_read_button=Button.new()
	_read_button.text="Read saved notebook snapshot"
	_read_button.pressed.connect(_read_saved)
	board.add_child(_read_button)
	_export=_field("Exact saved snapshot, selectable read-only text",false,56)
	board.add_child(_export)
	var paste_label:=Label.new()
	paste_label.text="Paste canonical recovery snapshot"
	board.add_child(paste_label)
	_paste=_field("Pasted notebook recovery snapshot",true,56)
	_paste.text_changed.connect(_changed)
	_paste.focus_entered.connect(_invalidate)
	board.add_child(_paste)
	_preview_button=Button.new()
	_preview_button.text="Preview recovery (not saved)"
	_preview_button.pressed.connect(_review)
	board.add_child(_preview_button)
	_preview=_field("Decoded notebook preview with visible escape markers, selectable read-only",false,72)
	_preview.text_direction=Control.TEXT_DIRECTION_LTR
	board.add_child(_preview)
	_status=Label.new()
	_status.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(_status)
	var row:=HBoxContainer.new()
	board.add_child(row)
	_restore=Button.new()
	_restore.text="Restore reviewed notebook"
	_restore.disabled=true
	_restore.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	_restore.pressed.connect(_commit)
	row.add_child(_restore)
	_back=Button.new()
	_back.text="Close recovery"
	_back.pressed.connect(func(): close_requested.emit())
	row.add_child(_back)
	var ring: Array[Control]=[_read_button,_export,_paste,_preview_button,_preview,_restore,_back]
	for i in ring.size():
		ring[i].focus_next=ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous=ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])
	hide()

func _field(name: String,editable: bool,height: int) -> TextEdit:
	var field:=TextEdit.new()
	field.accessibility_name=name
	field.editable=editable
	field.tab_input_mode=false
	field.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	field.custom_minimum_size.y=height
	field.size_flags_vertical=Control.SIZE_EXPAND_FILL
	return field

func open() -> void:
	_clear()
	show()
	_read_button.grab_focus()

func close() -> void:
	_clear()
	hide()

func is_open() -> bool:
	return visible

func _clear_text(field: TextEdit) -> void:
	field.deselect()
	field.clear()
	field.clear_undo_history()

func _clear() -> void:
	_clear_text(_export)
	_clear_text(_paste)
	_invalidate()
	_status.text="No snapshot read or previewed."

func _invalidate() -> void:
	_expected.clear()
	_candidate.clear()
	_source_raw=""
	_clear_text(_preview)
	_clear_text(_export)
	_restore.disabled=true
	_status.text=""
	_preview.focus_next=_preview.get_path_to(_back)
	_back.focus_previous=_back.get_path_to(_preview)

func _changed() -> void:
	_invalidate()
	if _paste.text.length()>SNAPSHOT_LIMIT or _paste.text.to_utf8_buffer().size()>SNAPSHOT_LIMIT:
		_paste.text="!"
		_paste.clear_undo_history()
		_status.text="Snapshot exceeds bounded input; paste a complete smaller record."

func _read_saved() -> void:
	if not is_open(): return
	_invalidate()
	_clear_text(_export)
	var current:=observed()
	if current.is_empty() or not current.exists:
		_status.text="No readable saved notebook snapshot. Unsaved drafts are not exported."
		return
	_export.text=encode(current.bytes)
	_export.clear_undo_history()
	_status.text="Saved notebook verified at this read, %d bytes. Contains private note text."%current.bytes.size()

func _review() -> void:
	if not is_open():return
	_preview_button.grab_focus()
	_invalidate()
	var candidate:=decode(_paste.text)
	if candidate.is_empty():
		_status.text="Invalid or noncanonical recovery snapshot. Nothing changed."
		return
	var safe_preview:=preview_text(candidate.bytes.get_string_from_utf8())
	if safe_preview.is_empty():
		_status.text="Control-safe preview unavailable. Restore refused."
		return
	var current:=observed()
	if current.is_empty():
		_status.text="Current notebook is invalid or unavailable. Restore refused."
		return
	_preview.text=safe_preview.text
	_preview.clear_undo_history()
	_candidate=candidate
	_expected=current
	_source_raw=_paste.text
	var revision: String=current.bytes.get_string_from_utf8().sha256_text() if current.exists else "absent"
	_status.text="Incoming %d bytes · SHA-256 %s\nCurrent saved revision: %s. Preview only. Backslashes and format/line controls visibly escaped; digest is exact bytes."%[candidate.bytes.size(),candidate.sha256,revision]
	if not _draft_guard.is_valid() or not _draft_guard.call():
		_status.text+=" Unsaved notebook draft; restore refused."
		return
	_restore.disabled=false
	_preview.focus_next=_preview.get_path_to(_restore)
	_back.focus_previous=_back.get_path_to(_restore)

func _commit() -> void:
	if not is_open() or _restore.disabled or _candidate.is_empty(): return
	if _paste.text!=_source_raw or not _draft_guard.is_valid() or not _draft_guard.call():
		_invalidate()
		_status.text="Restore refused: preview or unsaved draft changed. No write."
		return
	var candidate:=decode(_paste.text)
	if candidate.is_empty() or candidate!=_candidate:
		_invalidate()
		_status.text="Restore refused: reviewed snapshot changed. No write."
		return
	if not restore_bytes(_expected,candidate.bytes):
		_invalidate()
		_status.text="Restore refused or failed: saved revision or pending file changed. Review again."
		return
	if _on_restored.is_valid(): _on_restored.call(candidate.bytes.get_string_from_utf8())
	_clear()
	_status.text="Verified local notebook restore. No other profile state changed."
	_read_button.grab_focus()
