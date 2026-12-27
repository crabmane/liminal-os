extends VBoxContainer
## Transient calculator companion, one value per line. No save, import,
## clipboard access, networking, model or code execution.
signal back_requested
const Sum=preload("decimal_sum.gd")
const Entry=preload("decimal_sum_entry.gd")
const EMPTY:="No sum yet."
var source:Control
var result:Label
var sum_button:Button
var clear_button:Button
var back_button:Button
var _rejected:=false
var _live:=false
var _last_evaluated:=""
var _has_evaluated:=false

func _ready()->void:
	_live=true
	var title:=Label.new()
	title.text="Exact decimal SUM · scratchpad"
	add_child(title)
	var note:=Label.new()
	note.text="Type up to 30 values using digits, signs, a decimal point and Enter. Blank lines are skipped. Backspace removes the last character; Clear resets. Paste, drag/drop, IME editing and other text input are disabled to avoid silently changing values. Exact decimal total, no save or spreadsheet file."
	note.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	add_child(note)
	source=Entry.new()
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
	source.draft_changed.connect(_edited)
	source.input_refused.connect(_refuse_input)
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
	if not _current(): return
	_rejected=false
	_has_evaluated=false
	_last_evaluated=""
	result.text=EMPTY

func _refuse_input()->void:
	if not _current(): return
	_rejected=true
	_last_evaluated=""
	_has_evaluated=false
	result.text="Input refused. Type values only; Clear sum draft to continue."

func _sum()->void:
	if not _current(): return
	if _rejected or not source.intact():
		source.refuse()
		return
	var answer:=Sum.sum_lines(source.draft())
	_last_evaluated=source.draft()
	_has_evaluated=true
	result.text="SUM: "+answer.value if answer.ok else "Error: "+answer.error

func _scrub()->void:
	source.reset()
	result.text=EMPTY
	_rejected=false
	_last_evaluated=""
	_has_evaluated=false

func close()->void:
	_live=false
	if is_instance_valid(source):
		_scrub()
		source.editable=false

func _exit_tree()->void: close()
