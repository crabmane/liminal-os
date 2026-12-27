extends PanelContainer
## A session-only, local literal evidence finder. No source is read or saved by this control.

signal close_requested

const ClaimSource = preload("res://claim_source.gd")
const LiteratureScreening = preload("res://literature_screening.gd")
const SOURCE_LIMIT := 32768
const QUERY_LIMIT := 240
const MATCH_LIMIT := 24

var review_heading := "Research · Local Evidence Review"
var review_notice := "Paste plain text (32 KiB max). Only the entered session text is hashed, not an external file. Text matches are not fact verification. Nothing is saved or sent."
var dismiss_text := "Close"
var allow_claims := false
var allow_screening := false
var _screening_entry: Button
var _screening: LiteratureScreening
var _board: VBoxContainer
var _claims: VBoxContainer
var _claim_entry: Button
var _claim_a: ClaimSource
var _claim_b: ClaimSource
var _claim_paste_a: Button
var _claim_paste_b: Button
var _claim_result: TextEdit
var _claim_compare: Button
var _claim_back: Button
var _claim_clear: Button
var _claim_close: Button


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
	_board = board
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
	if allow_claims:
		_claim_entry = Button.new()
		_claim_entry.text = "Compare declared claims"
		_claim_entry.pressed.connect(_open_claims)
		board.add_child(_claim_entry)
		_build_claims(margin)
	if allow_screening:
		_screening_entry = Button.new()
		_screening_entry.text = "Screen supplied studies"
		_screening_entry.pressed.connect(_open_screening)
		board.add_child(_screening_entry)
		_screening = LiteratureScreening.new()
		margin.add_child(_screening)
		_screening.back_requested.connect(func() -> void:
			if _screening.is_visible_in_tree():
				_screening.hide()
				_board.show()
				_screening_entry.grab_focus())
		_screening.close_requested.connect(func() -> void:
			if _screening.is_visible_in_tree():
				close()
				close_requested.emit())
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
	if is_instance_valid(_claim_entry): ring.append(_claim_entry)
	if is_instance_valid(_screening_entry): ring.append(_screening_entry)
	for i: int in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i + 1) % ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i - 1 + ring.size()) % ring.size()])

func open() -> void:
	_reset_screening()
	if is_instance_valid(_claims):
		_clear_claims()
		_claims.hide()
		_board.show()
	show()
	if is_instance_valid(_source):
		_source.grab_focus()

func close() -> void:
	_reset_screening()
	_clear_claims()
	if is_instance_valid(_claims): _claims.hide()
	if is_instance_valid(_board): _board.show()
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

## Explicit declared numeric claims, not automatic extraction or verification.
## Two owner-supplied snippets are compared by an exact identifier, context
## and unit. Values are strings, never converted into floating-point numbers.
static func compare_claims(a: String,b: String) -> Dictionary:
	var first := _declared_claim(a)
	var second := _declared_claim(b)
	if not first.get("ok",false) or not second.get("ok",false):
		return {"ok":false,"error":"Each displayed source must contain exactly one well-formed declared claim line. No comparison was made."}
	var matching: bool = first.key == second.key and first.context == second.context and first.unit == second.unit
	return {"ok":true,"status":("equal" if first.value == second.value else "different") if matching else "not-comparable",
		"first":first,"second":second}

static func _declared_claim(source: String) -> Dictionary:
	var invalid := {"ok":false}
	if not ClaimSource.normalize(source).ok: return invalid
	var validated := review(source)
	if not validated.get("ok",false): return invalid
	var grammar := RegEx.new()
	if grammar.compile("^claim: ([A-Za-z0-9][A-Za-z0-9._-]{0,47})\\|([A-Za-z0-9][A-Za-z0-9._-]{0,47})\\|([A-Za-z0-9][A-Za-z0-9._-]{0,47})\\|([+-]?(?:0|[1-9][0-9]{0,23})(?:\\.[0-9]{1,12})?)$") != OK: return invalid
	var declaration: Dictionary = {}
	var lines := source.split("\n")
	for index: int in lines.size():
		var line := lines[index].trim_suffix("\r")
		if not line.strip_edges().to_lower().begins_with("claim:"): continue
		if not declaration.is_empty(): return invalid
		var found := grammar.search(line)
		if found == null or found.get_string() != line: return invalid
		var value := found.get_string(4)
		# Whole digits are already canonical by grammar, discard trailing
		# fractional zeroes and sign of exact zero (no numeric conversion).
		var minus := value.begins_with("-")
		if value.begins_with("+") or minus: value = value.substr(1)
		if value.contains("."):
			while value.ends_with("0"): value = value.trim_suffix("0")
			value = value.trim_suffix(".")
		if minus and value != "0": value = "-" + value
		declaration = {"ok":true,"key":found.get_string(1),"context":found.get_string(2),"unit":found.get_string(3),"value":value,"line":index+1,"digest":validated.digest}
	return declaration if not declaration.is_empty() else invalid

func _build_claims(margin: MarginContainer) -> void:
	_claims = VBoxContainer.new()
	_claims.add_theme_constant_override("separation",8)
	margin.add_child(_claims)
	var heading := Label.new()
	heading.text = "Research · Compare declared claims"
	_claims.add_child(heading)
	var notice := Label.new()
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	notice.text = "Enter one claim line per displayed source: claim: inventory-count|2026-12-27|items|125 . Omit the final punctuation. Identifiers, context and unit must match exactly. Conflicting supplied values do not establish a verified contradiction or truth. Type at the end or use the Paste source buttons (replace the draft). Keyboard paste is not supported here. CRLF becomes LF; lone CR/control input is refused. Hashes cover displayed session text only; nothing is saved or sent."
	_claims.add_child(notice)
	_claim_a = _claim_text("First source","First displayed source")
	_claim_b = _claim_text("Second source","Second displayed source")
	var paste := HBoxContainer.new()
	_claims.add_child(paste)
	_claim_paste_a = Button.new()
	_claim_paste_a.text = "Paste first source"
	_claim_paste_a.pressed.connect(_paste_claim.bind(_claim_a))
	paste.add_child(_claim_paste_a)
	_claim_paste_b = Button.new()
	_claim_paste_b.text = "Paste second source"
	_claim_paste_b.pressed.connect(_paste_claim.bind(_claim_b))
	paste.add_child(_claim_paste_b)
	var tools := HBoxContainer.new()
	_claims.add_child(tools)
	_claim_compare = Button.new()
	_claim_compare.text = "Compare"
	_claim_compare.pressed.connect(_run_claims)
	tools.add_child(_claim_compare)
	_claim_clear = Button.new()
	_claim_clear.text = "Clear"
	_claim_clear.pressed.connect(func() -> void:
		if _claims.is_visible_in_tree() and is_visible_in_tree():
			_clear_claims()
			_claim_a.grab_focus())
	tools.add_child(_claim_clear)
	_claim_back = Button.new()
	_claim_back.text = "Back to evidence"
	_claim_back.pressed.connect(func() -> void:
		if _claims.is_visible_in_tree() and is_visible_in_tree():
			_clear_claims()
			_claims.hide()
			_board.show()
			_claim_entry.grab_focus())
	tools.add_child(_claim_back)
	_claim_close = Button.new()
	_claim_close.text = "Close"
	_claim_close.pressed.connect(func() -> void:
		if _claims.is_visible_in_tree() and is_visible_in_tree():
			close()
			close_requested.emit())
	tools.add_child(_claim_close)
	_claim_result = TextEdit.new()
	_claim_result.accessibility_name = "Declared claim comparison results"
	_claim_result.editable = false
	_claim_result.tab_input_mode = false
	_claim_result.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_claim_result.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_claim_result.custom_minimum_size.y = 100
	_claims.add_child(_claim_result)
	var ring: Array[Control] = [_claim_a,_claim_b,_claim_compare,_claim_result,_claim_clear,_claim_back,_claim_close,_claim_paste_a,_claim_paste_b]
	for i: int in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])
	_claims.hide()

func _claim_text(label_text: String,placeholder: String) -> ClaimSource:
	var editor := ClaimSource.new()
	editor.accessibility_name = label_text
	editor.placeholder_text = placeholder
	editor.custom_minimum_size.y = 65
	editor.size_flags_vertical = Control.SIZE_EXPAND_FILL
	editor.focus_entered.connect(_invalidate_claims)
	editor.draft_changed.connect(_invalidate_claims)
	editor.text_changed.connect(func() -> void:
		if editor.text != editor.draft(): _invalidate_claims())
	editor.input_refused.connect(func() -> void:
		_invalidate_claims()
		if is_instance_valid(_claim_result): _claim_result.text = "Source refused. Use Clear or explicitly paste a valid source.")
	_claims.add_child(editor)
	return editor

func _paste_claim(editor: ClaimSource) -> void:
	if not is_visible_in_tree() or not _claims.is_visible_in_tree() or editor not in [_claim_a,_claim_b]: return
	# Explicit button only; never poll or read clipboard via automatic focus.
	editor.grab_focus()
	var pasted := DisplayServer.clipboard_get()
	if pasted.is_empty(): editor.refuse()
	else: editor.replace_source(pasted)

func _invalidate_claims() -> void:
	if not is_instance_valid(_claim_result): return
	_claim_result.deselect()
	_claim_result.clear()
	_claim_result.clear_undo_history()

func _clear_claims() -> void:
	if not is_instance_valid(_claim_a): return
	for editor: ClaimSource in [_claim_a,_claim_b]: editor.reset()
	_invalidate_claims()

func _open_claims() -> void:
	if not allow_claims or not is_visible_in_tree() or not _board.is_visible_in_tree() or not is_instance_valid(_claims): return
	_invalidate_results()
	_clear_claims()
	_board.hide()
	_claims.show()
	_claim_a.grab_focus()

func _run_claims() -> void:
	if not is_instance_valid(_claims) or not is_visible_in_tree() or not _claims.is_visible_in_tree(): return
	_claim_compare.grab_focus()
	_invalidate_claims()
	if not _claim_a.intact() or not _claim_b.intact():
		_claim_result.text = "Source refused. Use Clear or explicitly paste a valid source."
		return
	var result := compare_claims(_claim_a.draft(),_claim_b.draft())
	if not result.ok:
		_claim_result.text = result.error
		return
	var messages := {"equal":"Equal declared values for matching key, context and unit.","different":"Conflicting supplied claims for matching key, context and unit. Not verified truth or contradiction.","not-comparable":"Not comparable: declared key, context or unit differs."}
	var message: String = messages[result.status]
	for label_text: String in ["first","second"]:
		var row: Dictionary = result[label_text]
		message += "\n%s · line %d · %s | %s | %s | %s\nSHA-256 (displayed text): %s" % [label_text.capitalize(),row.line,row.key,row.context,row.unit,row.value,row.digest]
	_claim_result.text = message
	_claim_result.clear_undo_history()

func _reset_screening() -> void:
	if is_instance_valid(_screening):
		_screening.reset()
		_screening.hide()
	if is_instance_valid(_board): _board.show()

func _open_screening() -> void:
	if not allow_screening or not is_visible_in_tree() or not _board.is_visible_in_tree() or not is_instance_valid(_screening): return
	# A distinct private review: do not retain the older hidden literal draft.
	_clear()
	_clear_claims()
	_board.hide()
	_screening.open()
