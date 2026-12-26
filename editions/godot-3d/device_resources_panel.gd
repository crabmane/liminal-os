extends PanelContainer
## Explicit one-shot local measurement; no read on open or background polling.
signal close_requested
const Resources=preload("res://device_resources.gd")
var _board: MarginContainer
var measure_button: Button
var close_button: Button
var result: Label
var last_sample: Dictionary={}
var measured_at: String=""

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hide()

func is_open() -> bool:
	return visible

func open() -> void:
	if is_open() or is_instance_valid(_board): return
	last_sample.clear()
	measured_at=""
	var margin:=MarginContainer.new()
	_board=margin
	for side: String in ["left","top","right","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var board:=VBoxContainer.new()
	board.add_theme_constant_override("separation",8)
	margin.add_child(board)
	var title:=Label.new()
	title.text="Technology · local device resources"
	title.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(title)
	var notice:=Label.new()
	notice.text="Optional one-time read of OS-visible CPU and memory counters. A VM or container may report different values than its physical host. No identities, utilization, GPU, network, process inspection or monitoring."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	var output:=Label.new()
	result=output
	output.text="Not measured. Choose Measure local resources."
	output.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	output.accessibility_live=AccessibilityServer.LIVE_POLITE
	board.add_child(output)
	var meaning:=Label.new()
	meaning.text="Memory including swap is not free RAM. Godot static allocation is an engine debug counter, not total app or process memory. Nothing is saved or sent."
	meaning.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(meaning)
	var current:=func()->bool: return visible and _board==margin and is_instance_valid(output) and result==output and margin.get_parent()==self
	measure_button=Button.new()
	measure_button.text="Measure local resources"
	measure_button.pressed.connect(func():
		if not current.call(): return
		last_sample=Resources.measure()
		measured_at=Time.get_datetime_string_from_system(true,true)
		output.text="Read at %s UTC. One snapshot, not live monitoring.\n%s" % [measured_at,Resources.describe(last_sample)])
	board.add_child(measure_button)
	close_button=Button.new()
	close_button.text="Back to CORE report"
	close_button.pressed.connect(func():
		if current.call(): close_requested.emit())
	board.add_child(close_button)
	measure_button.focus_next=measure_button.get_path_to(close_button)
	measure_button.focus_previous=measure_button.get_path_to(close_button)
	close_button.focus_next=close_button.get_path_to(measure_button)
	close_button.focus_previous=close_button.get_path_to(measure_button)
	show()
	measure_button.grab_focus()

func close() -> void:
	hide()
	var old:=_board
	_board=null
	last_sample.clear()
	measured_at=""
	if is_instance_valid(result): result.text="Not measured. Choose Measure local resources."
	result=null
	measure_button=null
	close_button=null
	if is_instance_valid(old):
		remove_child(old)
		old.queue_free()
