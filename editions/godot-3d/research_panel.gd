extends PanelContainer
## A session-only, local literal evidence finder. No source is read or saved by this control.

signal close_requested

const SOURCE_LIMIT := 32768
const QUERY_LIMIT := 240
const MATCH_LIMIT := 24

var review_heading := "Research · Local Evidence Review"
var review_notice := "Paste plain text (32 KiB max). Only the entered session text is hashed, not an external file. Text matches are not fact verification. Nothing is saved or sent."
var dismiss_text := "Close"

var _source: TextEdit
var _query: LineEdit
var _results: TextEdit
var _reset: Button
var _dismiss: Button
var _find: Button

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	for side: String in ["left", "top", "right", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 16)
	add_child(margin)
	var board := VBoxContainer.new()
	board.add_theme_constant_override("separation", 8)
	margin.add_child(board)
	var top := HBoxContainer.new()
	board.add_child(top)
	var heading := Label.new()
	heading.text = review_heading
	heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(heading)
	_reset = Button.new()
	_reset.text = "Clear"
	_reset.pressed.connect(_clear)
	top.add_child(_reset)
	_dismiss = Button.new()
	_dismiss.text = dismiss_text
	_dismiss.pressed.connect(func() -> void:
		close()
		close_requested.emit())
	top.add_child(_dismiss)
	var notice := Label.new()
	notice.text = review_notice
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	_source = TextEdit.new()
	_source.accessibility_name = "Source text"
	_source.tab_input_mode = false
	_source.placeholder_text = "Paste or type source text"
	_source.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_source.custom_minimum_size.y = 110
	_source.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_source.text_changed.connect(_source_changed)
	_source.focus_entered.connect(_invalidate_results)
	board.add_child(_source)
	var tools := HBoxContainer.new()
	board.add_child(tools)
	_add_query(tools)
	_find = Button.new()
	_find.text = "Review / Find"
	_find.pressed.connect(_run)
	tools.add_child(_find)
	_results = TextEdit.new()
	_results.accessibility_name = "Evidence review results"
	_results.tab_input_mode = false
	_results.placeholder_text = "Review results"
	_results.editable = false
	_results.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_results.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_results.custom_minimum_size.y = 110
	board.add_child(_results)
	_wire_focus()
	hide()

func _add_query(tools: HBoxContainer) -> void:
	_query = LineEdit.new()
	_query.accessibility_name = "Literal search query"
	_query.placeholder_text = "Find one line of literal text (optional)"
	_query.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_query.focus_entered.connect(_invalidate_results)
	_query.text_changed.connect(func(value: String) -> void:
		_invalidate_results()
		if value.to_utf8_buffer().size() > QUERY_LIMIT:
			_query.text = ""
			_results.text = "Query exceeds 240 UTF-8 bytes. Enter a smaller query.")
	_query.text_submitted.connect(func(_value: String) -> void: _run())
	tools.add_child(_query)
	tools.move_child(_query, 0)

func _wire_focus() -> void:
	var ring: Array[Control] = [_source, _query, _find, _results, _reset, _dismiss]
	for i: int in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i + 1) % ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i - 1 + ring.size()) % ring.size()])

func open() -> void:
	show()
	if is_instance_valid(_source):
		_source.grab_focus()

func close() -> void:
	_clear()
	hide()

func is_open() -> bool:
	return visible

func _clear() -> void:
	if not is_instance_valid(_source):
		return
	_source.clear()
	_source.clear_undo_history()
	var query_row := _query.get_parent() as HBoxContainer
	query_row.remove_child(_query)
	_query.free()
	_add_query(query_row)
	_wire_focus()
	_invalidate_results()

func _invalidate_results() -> void:
	# TextEdit.text_changed may be deferred. Entering an editable field
	# immediately drops the previous selection and result before any edits
	# or batched navigation can expose stale evidence.
	if not is_instance_valid(_results): return
	_results.deselect()
	_results.clear()
	_results.clear_undo_history()

func _source_changed() -> void:
	_invalidate_results()
	if _source.text.to_utf8_buffer().size() > SOURCE_LIMIT:
		_source.clear()
		_source.clear_undo_history()
		_results.text = "Source exceeds 32 KiB. Paste a smaller source."

func _run() -> void:
	_find.grab_focus()
	_invalidate_results()
	var result := review(_source.text, _query.text)
	if not result.ok:
		_results.text = result.error
		_results.clear_undo_history()
		return
	var message := "SHA-256: %s\nUTF-8 bytes: %d · Lines: %d\n" % [result.digest, result.bytes, result.lines]
	if result.searched:
		message += "\nMatching lines (case-insensitive literal):\n"
		if result.matches.is_empty():
			message += "No matches. This does not disprove a claim."
		for match_row: Dictionary in result.matches:
			message += "Line %d: %s\n" % [match_row.line, match_row.excerpt]
		if result.more:
			message += "More matches omitted."
	_results.text = message
	_results.clear_undo_history()

static func review(source: String, query: String = "") -> Dictionary:
	var bytes := source.to_utf8_buffer().size()
	if bytes == 0 or bytes > SOURCE_LIMIT:
		return {"ok":false, "error":"Provide source text between 1 byte and 32 KiB."}
	if not _plain_text(source, true):
		return {"ok":false, "error":"Provide plain text without invalid or control characters."}
	var needle := query
	if needle.to_utf8_buffer().size() > QUERY_LIMIT or not _plain_text(needle, false):
		return {"ok":false, "error":"Enter one line of literal text within 240 bytes, without control characters."}
	var lines := source.split("\n")
	var matches: Array[Dictionary] = []
	var more := false
	if not needle.is_empty():
		for i: int in lines.size():
			var line := lines[i].trim_suffix("\r")
			var offset := line.findn(needle)
			if offset < 0:
				continue
			if matches.size() == MATCH_LIMIT:
				more = true
				break
			var first := maxi(0, offset - 60)
			matches.append({"line":i + 1, "excerpt":line.substr(first, offset - first + needle.length() + 60)})
	return {"ok":true, "digest":source.sha256_text(), "bytes":bytes, "lines":lines.size(),
		"searched":not needle.is_empty(), "matches":matches, "more":more}


static func _plain_text(value: String, multiline: bool) -> bool:
	for i: int in value.length():
		var code := value.unicode_at(i)
		if code < 32 and not (multiline and code in [9, 10, 13]):
			return false
		if code == 13 and (i + 1 == value.length() or value.unicode_at(i + 1) != 10):
			return false
		if code in [1564, 8206, 8207, 8232, 8233] or (code >= 127 and code <= 159) or (code >= 8234 and code <= 8238) or (code >= 8294 and code <= 8303) or code == 65533 or (code >= 55296 and code <= 57343):
			return false
	return true
