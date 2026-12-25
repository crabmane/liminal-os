extends PanelContainer
## Manual session-only review of organization operations or scoped workforce counts.
signal close_requested
signal time_tracker_requested

const PortableCounts = preload("res://portable_counts_review.gd")
const PortableLink = preload("res://portable_counts_link.gd")
const BYTE_LIMIT := PortableCounts.BYTE_LIMIT

var _source: TextEdit
var _results: TextEdit
var _review: Button
var _rejected := false
var _board: VBoxContainer
var _link: Control
var _link_entry: Button
var _history_entry: Button

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	for side: String in ["left", "top", "right", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 16)
	add_child(margin)
	var board := VBoxContainer.new()
	_board=board
	board.add_theme_constant_override("separation", 8)
	margin.add_child(board)
	var top := HBoxContainer.new()
	board.add_child(top)
	var heading := Label.new()
	heading.text = "Enterprise · Operations / Workforce"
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
	notice.text = "Paste operation counts (8 KiB) or portable workforce counts (1 KiB) from Electron. Unverified historical snapshot, not live or authenticated. Counts can reveal activity. Nothing is saved or sent."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	_source = TextEdit.new()
	_source.accessibility_name = "Operations or workforce report JSON"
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
	_results.accessibility_name = "Historical operations or workforce report"
	_results.placeholder_text = "Reviewed historical counts"
	_results.editable = false
	_results.tab_input_mode = false
	_results.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_results.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_results.custom_minimum_size.y = 110
	board.add_child(_results)
	_link_entry=Button.new()
	_link_entry.text="Read approved local workforce URL"
	board.add_child(_link_entry)
	_link=PortableLink.new()
	margin.add_child(_link)
	_link.close_requested.connect(_back_from_link)
	_link_entry.pressed.connect(func():
		_clear()
		_board.hide()
		_link.open())
	_history_entry=Button.new()
	_history_entry.text="Close operations and review Time Tracker history"
	_history_entry.pressed.connect(func():
		if is_open() and _history_entry.is_visible_in_tree(): time_tracker_requested.emit())
	board.add_child(_history_entry)
	var ring: Array[Control] = [_source, _review, _results, reset, dismiss, _link_entry, _history_entry]
	for i: int in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i + 1) % ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i + ring.size() - 1) % ring.size()])
	hide()

func open() -> void:
	show()
	if is_instance_valid(_source): _source.grab_focus()

func close() -> void:
	_clear()
	_link.close()
	_board.show()
	hide()

func _back_from_link() -> void:
	_link.close()
	_board.show()
	_link_entry.grab_focus()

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
	_results.text = PortableCounts.format_review(result)
	_results.clear_undo_history()

static func review(source: String) -> Dictionary:
	return PortableCounts.review(source)
