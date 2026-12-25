extends PanelContainer
## Session-only historical review; separate from operations/workforce URL.
signal close_requested
const Review = preload("res://time_tracker_review.gd")
const HistoryLink = preload("res://time_history_link.gd")
var _board: MarginContainer
var _link: Control
var local_button: Button
var source: TextEdit
var result: Label
var review_button: Button
var clear_button: Button
var close_button: Button
var _reviewed_digest := ""
var _rejected := false

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hide()

func is_open() -> bool:
	return visible

func open() -> void:
	if is_open() or is_instance_valid(_board): return
	var margin := MarginContainer.new()
	_board=margin
	for side: String in ["left","top","right","bottom"]:
		margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var board := VBoxContainer.new()
	board.add_theme_constant_override("separation",8)
	margin.add_child(board)
	var heading := Label.new()
	heading.text="Time Tracker · historical counts"
	heading.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(heading)
	var notice := Label.new()
	notice.text="Manually paste the canonical Electron owner preview (256 UTF-8 bytes max). Counts can disclose activity. No running timer, live sync, authentication, URL, network, save or clipboard access."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	var field := TextEdit.new()
	source=field
	field.accessibility_name="Pasted Time Tracker history JSON"
	field.tab_input_mode=false
	field.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	field.custom_minimum_size.y=90
	field.size_flags_vertical=Control.SIZE_EXPAND_FILL
	board.add_child(field)
	var output := Label.new()
	result=output
	output.text="No historical counts reviewed."
	output.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	output.accessibility_live=AccessibilityServer.LIVE_POLITE
	board.add_child(output)
	var current := func() -> bool:
		return visible and board.visible and _board==margin and is_instance_valid(field) and is_instance_valid(output) and source==field and result==output and margin.get_parent()==self
	field.focus_entered.connect(func():
		if current.call():
			_reviewed_digest=""
			output.text="No historical counts reviewed.")
	field.text_changed.connect(func():
		if not current.call(): return
		if field.text.length()>Review.BYTE_LIMIT or field.text.to_utf8_buffer().size()>Review.BYTE_LIMIT:
			field.clear()
			field.clear_undo_history()
			_rejected=true
			_reviewed_digest=""
			output.text="Report exceeds 256 bytes. Enter a smaller report."
		elif not field.text.is_empty():
			_rejected=false
			if field.text.sha256_text()!=_reviewed_digest:
				_reviewed_digest=""
				output.text="No historical counts reviewed."
		elif not _rejected:
			_reviewed_digest=""
			output.text="No historical counts reviewed.")
	var row := HBoxContainer.new()
	board.add_child(row)
	review_button=Button.new()
	review_button.text="Review historical counts"
	review_button.pressed.connect(func():
		if not current.call(): return
		if field.text.length()>Review.BYTE_LIMIT or field.text.to_utf8_buffer().size()>Review.BYTE_LIMIT:
			field.clear()
			field.clear_undo_history()
			_rejected=true
			_reviewed_digest=""
			output.text="Not reviewed: malformed, inconsistent or oversized canonical Time Tracker counts."
			return
		var report:=Review.review(field.text)
		_reviewed_digest=field.text.sha256_text()
		output.text=Review.format_review(report) if report.ok and not _rejected else "Not reviewed: malformed, inconsistent or oversized canonical Time Tracker counts.")
	row.add_child(review_button)
	clear_button=Button.new()
	clear_button.text="Clear pasted history"
	clear_button.pressed.connect(func():
		if not current.call(): return
		field.clear()
		field.clear_undo_history()
		_rejected=false
		_reviewed_digest=""
		output.text="No historical counts reviewed."
		field.grab_focus())
	row.add_child(clear_button)
	close_button=Button.new()
	close_button.text="Back"
	close_button.pressed.connect(func():
		if current.call(): close_requested.emit())
	row.add_child(close_button)
	local_button=Button.new()
	local_button.text="Read approved local Time Tracker URL"
	board.add_child(local_button)
	var local:=local_button
	local.pressed.connect(func():
		if not current.call(): return
		# Entering the separate receiver never carries pasted history or undo.
		field.clear()
		field.clear_undo_history()
		_reviewed_digest=""
		_rejected=false
		output.text="No historical counts reviewed."
		board.hide()
		_link=HistoryLink.new()
		var link:=_link
		margin.add_child(link)
		link.close_requested.connect(func():
			if _board!=margin or _link!=link or not visible: return
			link.close()
			_link=null
			margin.remove_child(link)
			link.queue_free()
			board.show()
			local.grab_focus())
		link.open())
	var ring: Array[Control]=[field,review_button,clear_button,close_button,local]
	for i: int in ring.size():
		var next:=ring[(i+1)%ring.size()]
		ring[i].focus_next=ring[i].get_path_to(next)
		next.focus_previous=next.get_path_to(ring[i])
	show()
	field.grab_focus()

func close() -> void:
	if is_instance_valid(_link):
		_link.close()
		_link=null
	hide()
	var old:=_board
	_board=null
	_reviewed_digest=""
	_rejected=false
	if is_instance_valid(source):
		source.clear()
		source.clear_undo_history()
		source.editable=false
	if is_instance_valid(result): result.text="No historical counts reviewed."
	source=null
	result=null
	review_button=null
	clear_button=null
	close_button=null
	local_button=null
	if is_instance_valid(old):
		remove_child(old)
		old.queue_free()
