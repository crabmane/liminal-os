extends PanelContainer
## Session-only calculator. Rebuild on every open so no previous expression,
## output, undo state or callback can gain authority in a new review.
signal close_requested
const Calculator = preload("res://calculator.gd")
const DecimalSumPanel=preload("res://decimal_sum_panel.gd")
var _board: MarginContainer
var source: LineEdit
var result: Label
var calculate_button: Button
var clear_button: Button
var close_button: Button
var sum_entry:Button
var sum_panel:Control
var _last_evaluated := ""

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hide()

func is_open() -> bool:
	return visible

func open() -> void:
	if is_open() or is_instance_valid(_board): return
	var margin := MarginContainer.new()
	_board = margin
	for side: String in ["left","top","right","bottom"]:
		margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var board := VBoxContainer.new()
	board.add_theme_constant_override("separation",8)
	margin.add_child(board)
	var heading := Label.new()
	heading.text = "Calculator · local arithmetic"
	heading.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(heading)
	var notice := Label.new()
	notice.text = "Offline personal calculator. Nothing is saved or sent. Use decimals, + − * / × ÷ and parentheses, up to 256 characters and 32 levels. Ordinary binary floating-point rounding; not exact financial arithmetic. Magnitude limited to 1e100."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	var field := LineEdit.new()
	source = field
	field.accessibility_name = "Arithmetic expression"
	field.placeholder_text = "Arithmetic expression"
	field.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	# Permit one over-limit character to refuse an overlong input rather than
	# silently calculate its truncated valid prefix.
	field.max_length = Calculator.MAX_CHARS+1
	field.keep_editing_on_text_submit = true
	board.add_child(field)
	var output := Label.new()
	result = output
	output.text = "No calculation yet."
	output.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	output.accessibility_live = AccessibilityServer.LIVE_POLITE
	board.add_child(output)
	var actions := HBoxContainer.new()
	board.add_child(actions)
	var current := func() -> bool:
		return visible and _board == margin and is_instance_valid(field) and is_instance_valid(output) and source == field and result == output and margin.get_parent() == self
	var run := func() -> void:
		if not current.call(): return
		_last_evaluated = field.text
		var answer := Calculator.calculate(_last_evaluated)
		output.text = "Result: " + JSON.stringify(answer.value,"",true,true) if answer.ok else "Error: " + answer.error
	field.text_changed.connect(func(_changed: String) -> void:
		if current.call() and field.text != _last_evaluated:
			_last_evaluated = ""
			output.text = "No calculation yet.")
	field.text_submitted.connect(func(_submitted: String) -> void: run.call())
	calculate_button = Button.new()
	calculate_button.text = "Calculate"
	calculate_button.pressed.connect(run)
	actions.add_child(calculate_button)
	clear_button = Button.new()
	clear_button.text = "Clear"
	clear_button.pressed.connect(func() -> void:
		if not current.call(): return
		_last_evaluated = ""
		field.clear()
		output.text = "No calculation yet."
		field.grab_focus())
	actions.add_child(clear_button)
	close_button = Button.new()
	close_button.text = "Back"
	close_button.pressed.connect(func() -> void:
		if current.call(): close_requested.emit())
	actions.add_child(close_button)
	sum_entry=Button.new()
	sum_entry.text="Exact decimal SUM scratchpad"
	sum_entry.pressed.connect(func():
		if current.call(): _open_sum())
	board.add_child(sum_entry)
	var ring: Array[Control] = [field,calculate_button,clear_button,close_button,sum_entry]
	for i: int in ring.size():
		var next := ring[(i+1)%ring.size()]
		ring[i].focus_next = ring[i].get_path_to(next)
		next.focus_previous = next.get_path_to(ring[i])
	show()
	field.grab_focus()

func _open_sum()->void:
	close()
	var margin:=MarginContainer.new()
	_board=margin
	for side:String in ["left","top","right","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	sum_panel=DecimalSumPanel.new()
	var tool:=sum_panel
	margin.add_child(tool)
	tool.back_requested.connect(func():
		if sum_panel==tool and is_open():
			close()
			open())
	show()
	tool.focus_input()

func close() -> void:
	hide()
	if is_instance_valid(sum_panel):
		sum_panel.close()
		sum_panel=null
	var old := _board
	_board = null
	_last_evaluated = ""
	if is_instance_valid(source):
		source.clear()
		source.editable = false
	if is_instance_valid(result): result.text = "No calculation yet."
	source = null
	result = null
	calculate_button = null
	clear_button = null
	close_button = null
	sum_entry=null
	if is_instance_valid(old):
		remove_child(old)
		old.queue_free()
