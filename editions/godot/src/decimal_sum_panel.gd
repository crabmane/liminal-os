extends VBoxContainer
## Transient calculator companion, one value per line. No save, import,
## clipboard access, networking, model or code execution.
signal back_requested
const Sum=preload("decimal_sum.gd")
const EMPTY:="No sum yet."
var source:TextEdit
var result:Label
var sum_button:Button
var clear_button:Button
var back_button:Button
var _rejected:=false
var _scrubbing:=false
var _live:=false
var _last_evaluated:=""
var _has_evaluated:=false

func _ready()->void:
	_live=true
	var title:=Label.new()
	title.text="Exact decimal SUM · scratchpad"
	add_child(title)
	var note:=Label.new()
	note.text="Enter up to 30 selected values, one per line. Blank lines are skipped; whitespace, formulas and nonnumeric text are refused. Up to 9 whole and 6 decimal digits per value. Exact decimal total, no save or spreadsheet file."
	note.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	add_child(note)
	source=TextEdit.new()
	source.accessibility_name="Selected decimal values, one per line"
	source.tab_input_mode=false
	source.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	source.custom_minimum_size.y=104
	add_child(source)
	result=Label.new()
	result.accessibility_name="Exact decimal SUM result"
	result.accessibility_live=AccessibilityServer.LIVE_POLITE
	result.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	result.text=EMPTY
	source.text_changed.connect(_edited)
	sum_button=Button.new()
	sum_button.text="Sum selected values"
	sum_button.pressed.connect(_sum)
	add_child(sum_button)
	add_child(result)
	clear_button=Button.new()
	clear_button.text="Clear sum draft"
	clear_button.pressed.connect(func():
		if not _current(): return
		_scrub()
		source.editable=true
		source.grab_focus())
	add_child(clear_button)
	back_button=Button.new()
	back_button.text="Back to calculator"
	back_button.pressed.connect(func():
		if _current(): back_requested.emit())
	add_child(back_button)
	var ring:Array[Control]=[source,sum_button,clear_button,back_button]
	for i:int in ring.size():
		var next:=ring[(i+1)%ring.size()]
		ring[i].focus_next=ring[i].get_path_to(next)
		next.focus_previous=next.get_path_to(ring[i])

func focus_input()->void:
	if _current(): source.grab_focus()

func _current()->bool:
	return _live and is_inside_tree() and is_visible_in_tree() and is_instance_valid(source) and source.get_parent()==self

func _edited()->void:
	if not _current() or _scrubbing: return
	if source.text.length()>Sum.MAX_TEXT_CHARS or source.text.to_utf8_buffer().size()>Sum.MAX_TEXT_BYTES:
		_scrub()
		_rejected=true
		result.text="Error: "+Sum.CELL_ERROR
		return
	if _has_evaluated and source.text==_last_evaluated: return
	_has_evaluated=false
	_last_evaluated=""
	if not source.text.is_empty(): _rejected=false
	result.text="Error: "+Sum.CELL_ERROR if _rejected else EMPTY

func _sum()->void:
	if not _current(): return
	if _rejected:
		result.text="Error: "+Sum.CELL_ERROR
		return
	var answer:=Sum.sum_lines(source.text)
	_last_evaluated=source.text
	_has_evaluated=true
	result.text="SUM: "+answer.value if answer.ok else "Error: "+answer.error

func _scrub()->void:
	_scrubbing=true
	source.clear()
	source.clear_undo_history()
	result.text=EMPTY
	_rejected=false
	_last_evaluated=""
	_has_evaluated=false
	_scrubbing=false

func close()->void:
	_live=false
	if is_instance_valid(source):
		_scrub()
		source.editable=false

func _exit_tree()->void: close()
