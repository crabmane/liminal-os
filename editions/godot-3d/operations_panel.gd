extends PanelContainer
## Manual, session-only review of an organization_operations/1 MCP result.
signal close_requested

const BYTE_LIMIT := 8192
const COUNT_LIMIT := 1000000
const SCHEMA := {
	"format":"liminal-organization-operations/1", "edition":"electron", "scope":"selected-original-world",
	"projects":{"total":0,"withUnfinishedTasks":0,"withPendingToolApprovals":0},
	"tasks":{"total":0,"queued":0,"running":0,"approval":0,"waiting":0,"done":0,"failed":0,"cancelled":0},
	"toolApprovals":{"total":0,"pending":0,"approved":0,"denied":0,"used":0,"void":0},
	"workflowApprovals":{"waitingSteps":0}
}

var _source: TextEdit
var _results: TextEdit
var _review: Button
var _rejected := false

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
	heading.text = "Enterprise · Operations Review"
	heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(heading)
	var reset := Button.new()
	reset.text = "Clear"
	reset.pressed.connect(_clear)
	top.add_child(reset)
	var dismiss := Button.new()
	dismiss.text = "Close"
	dismiss.pressed.connect(func() -> void:
		close()
		close_requested.emit())
	top.add_child(dismiss)
	var notice := Label.new()
	notice.text = "Paste the separately approved organization_operations result JSON (8 KiB max). Manually supplied, unverified historical snapshot; not live or authenticated. Nothing is saved or sent."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	_source = TextEdit.new()
	_source.accessibility_name = "Operations report JSON"
	_source.placeholder_text = "Paste counts-only result JSON"
	_source.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_source.custom_minimum_size.y = 110
	_source.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_source.tab_input_mode = false
	_source.text_changed.connect(_source_changed)
	_source.focus_entered.connect(_invalidate_results)
	board.add_child(_source)
	_review = Button.new()
	_review.text = "Review snapshot"
	_review.pressed.connect(_run)
	board.add_child(_review)
	_results = TextEdit.new()
	_results.accessibility_name = "Historical operations report"
	_results.placeholder_text = "Reviewed historical counts"
	_results.editable = false
	_results.tab_input_mode = false
	_results.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_results.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_results.custom_minimum_size.y = 110
	board.add_child(_results)
	var ring: Array[Control] = [_source, _review, _results, reset, dismiss]
	for i: int in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i + 1) % ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i + ring.size() - 1) % ring.size()])
	hide()

func open() -> void:
	show()
	if is_instance_valid(_source): _source.grab_focus()

func close() -> void:
	_clear()
	hide()

func is_open() -> bool:
	return visible

func _clear() -> void:
	if not is_instance_valid(_source): return
	_source.clear()
	_source.clear_undo_history()
	_invalidate_results()
	_rejected = false

func _invalidate_results() -> void:
	# Drop any old selectable snapshot synchronously on source focus,
	# before deferred TextEdit change signals or batched navigation.
	if not is_instance_valid(_results): return
	_results.deselect()
	_results.clear()
	_results.clear_undo_history()

func _source_changed() -> void:
	_invalidate_results()
	if _source.text.to_utf8_buffer().size() > BYTE_LIMIT:
		_source.clear()
		_source.clear_undo_history()
		_rejected = true
		_results.text = "Report exceeds 8 KiB. Enter a smaller report."
	elif not _source.text.is_empty():
		_rejected = false

func _run() -> void:
	_review.grab_focus()
	_invalidate_results()
	var result := review(_source.text)
	if not result.ok or _rejected:
		_results.text = "Not reviewed: malformed, incompatible, inconsistent or oversized counts-only report."
		_results.clear_undo_history()
		return
	var report: Dictionary = result.report
	var message := "Manually supplied, unverified historical snapshot — NOT live or authenticated.\nScope: selected original Electron world (as supplied).\nSHA-256 of entered text: %s\nUTF-8 bytes: %d\n" % [result.digest, result.bytes]
	message += "\nPROJECTS\nTotal: %d\nWith unfinished tasks: %d\nWith pending tool approvals: %d\n" % [report.projects.total, report.projects.withUnfinishedTasks, report.projects.withPendingToolApprovals]
	message += "\nTASKS\n"
	for key: String in SCHEMA.tasks:
		message += "%s: %d\n" % [key, report.tasks[key]]
	message += "\nTOOL APPROVALS\n"
	for key: String in SCHEMA.toolApprovals:
		message += "%s: %d\n" % [key, report.toolApprovals[key]]
	message += "\nWORKFLOW APPROVALS\nWaiting steps: %d\n" % report.workflowApprovals.waitingSteps
	_results.text = message
	_results.clear_undo_history()

static func review(source: String) -> Dictionary:
	var bytes := source.to_utf8_buffer().size()
	if bytes == 0 or bytes > BYTE_LIMIT: return _failure()
	# Only ASCII JSON tokens used by this closed data contract are valid.
	# Avoid Godot's permissive parser (duplicate keys, trailing commas, floats).
	var lex := RegEx.create_from_string("[ \\t\\r\\n]+|\\\"[A-Za-z0-9/\\-]+\\\"|[0-9]+|[{}:,]")
	var tokens: Array[String] = []
	var offset := 0
	for hit: RegExMatch in lex.search_all(source):
		if hit.get_start() != offset: return _failure()
		offset = hit.get_end()
		var token := hit.get_string()
		if token.strip_edges().is_empty(): continue
		tokens.append(token)
		if tokens.size() > 140: return _failure()
	if offset != source.length(): return _failure()
	var parsed := _parse_object(SCHEMA, tokens, 0)
	if not parsed.ok or parsed.next != tokens.size(): return _failure()
	var report: Dictionary = parsed.value
	var tasks: Dictionary = report.tasks
	var approvals: Dictionary = report.toolApprovals
	var projects: Dictionary = report.projects
	var unfinished: int = tasks.queued + tasks.running + tasks.approval + tasks.waiting
	if tasks.total != unfinished + tasks.done + tasks.failed + tasks.cancelled: return _failure()
	if approvals.total != approvals.pending + approvals.approved + approvals.denied + approvals.used + approvals.void: return _failure()
	if projects.withUnfinishedTasks > mini(projects.total, unfinished): return _failure()
	if projects.withPendingToolApprovals > mini(projects.total, approvals.pending): return _failure()
	if (projects.withUnfinishedTasks == 0) != (unfinished == 0): return _failure()
	if (projects.withPendingToolApprovals == 0) != (approvals.pending == 0): return _failure()
	if projects.total == 0 and (tasks.total != 0 or approvals.total != 0 or report.workflowApprovals.waitingSteps != 0): return _failure()
	if tasks.total == 0 and approvals.total != 0: return _failure()
	return {"ok":true,"digest":source.sha256_text(),"bytes":bytes,"report":report}

static func _token(tokens: Array[String], index: int) -> String:
	return tokens[index] if index < tokens.size() else ""

static func _parse_object(schema: Dictionary, tokens: Array[String], index: int) -> Dictionary:
	if _token(tokens, index) != "{": return _failure()
	index += 1
	var result := {}
	for _i in range(schema.size()):
		var raw := _token(tokens, index)
		if not raw.begins_with('"') or not raw.ends_with('"'): return _failure()
		var key := raw.substr(1, raw.length() - 2)
		if not schema.has(key) or result.has(key) or _token(tokens, index + 1) != ":": return _failure()
		index += 2
		var value: Variant = schema[key]
		if value is Dictionary:
			var nested := _parse_object(value, tokens, index)
			if not nested.ok: return _failure()
			result[key] = nested.value
			index = nested.next
		elif value is String:
			if _token(tokens, index) != '"' + value + '"': return _failure()
			result[key] = value
			index += 1
		else:
			var number := _token(tokens, index)
			if number.is_empty() or number.length() > 7 or (number.length() > 1 and number.begins_with("0")) or not number.is_valid_int(): return _failure()
			var count := number.to_int()
			if count < 0 or count > COUNT_LIMIT: return _failure()
			result[key] = count
			index += 1
		if _i < schema.size() - 1:
			if _token(tokens, index) != ",": return _failure()
			index += 1
	if _token(tokens, index) != "}": return _failure()
	return {"ok":true,"next":index + 1,"value":result}

static func _failure() -> Dictionary:
	return {"ok":false,"error":"Invalid counts-only report."}
