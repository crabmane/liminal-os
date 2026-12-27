extends PanelContainer
## One explicit hardware review. Same bounded arithmetic as 2D; no provider,
## profile, permission or dispatch operations. Never read on ordinary open.
signal close_requested
signal inventory_requested
const ReviewMath=preload("res://local_ai_review_math.gd")
const Resources=preload("res://device_resources.gd")
var _board: MarginContainer
var model_tag: LineEdit
var model_bytes: LineEdit
var gaming: CheckBox
var result: Label
var review_button: Button
var close_button: Button
var inventory_button: Button

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hide()

func is_open() -> bool:
	return visible

func open() -> void:
	if is_open() or is_instance_valid(_board): return
	var margin:=MarginContainer.new()
	_board=margin
	for side:String in ["left","top","right","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var scroll:=ScrollContainer.new()
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus=true
	margin.add_child(scroll)
	var board:=VBoxContainer.new()
	board.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	board.add_theme_constant_override("separation",8)
	scroll.add_child(board)
	var title:=Label.new()
	title.text="Local AI · hardware-fit review"
	title.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(title)
	var notice:=Label.new()
	notice.text="Offline, manual advisory. Review reads host RAM and processor threads only when pressed. No daemon is contacted. Optional exact metadata must come from your own trusted local inventory; it is not verified, saved or sent."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	var tag:=LineEdit.new()
	model_tag=tag
	tag.accessibility_name="Optional exact local model tag"
	tag.placeholder_text="Optional model tag (name:version)"
	tag.max_length=124
	board.add_child(tag)
	var bytes:=LineEdit.new()
	model_bytes=bytes
	bytes.accessibility_name="Optional reported model size in bytes"
	bytes.placeholder_text="Optional exact size in bytes"
	bytes.max_length=17
	board.add_child(bytes)
	var reserve:=CheckBox.new()
	gaming=reserve
	reserve.text="Reserve more RAM for games"
	board.add_child(reserve)
	var output:=Label.new()
	result=output
	output.text=ReviewMath.EMPTY
	output.accessibility_name="Local AI advisory results"
	output.accessibility_live=AccessibilityServer.LIVE_POLITE
	output.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	var current:=func()->bool:
		return is_visible_in_tree() and _board==margin and margin.get_parent()==self and result==output
	review_button=Button.new()
	review_button.text="Review this device"
	review_button.pressed.connect(func():
		if not current.call(): return
		# Existing counter service's host-only projection; don't add swap or engine memory.
		var counters:=Resources.measure_host()
		var host:Dictionary={"threads":counters.logical_cpus,"total":counters.physical_bytes,"free":counters.free_physical_bytes}
		output.text=ReviewMath.report(host,ReviewMath.review(host,tag.text,bytes.text,reserve.button_pressed)))
	board.add_child(review_button)
	board.add_child(output)
	var invalidate:=func(_value:Variant):
		if current.call(): output.text=ReviewMath.EDITED
	tag.text_changed.connect(invalidate)
	bytes.text_changed.connect(invalidate)
	reserve.toggled.connect(invalidate)
	close_button=Button.new()
	close_button.text="Back to directory"
	close_button.pressed.connect(func():
		if current.call(): close_requested.emit())
	board.add_child(close_button)
	inventory_button=Button.new()
	inventory_button.text="Review installed local model metadata…"
	inventory_button.pressed.connect(func():
		if current.call(): inventory_requested.emit())
	board.add_child(inventory_button)
	var ring:Array[Control]=[tag,bytes,reserve,review_button,close_button,inventory_button]
	for i:int in ring.size():
		var next:=ring[(i+1)%ring.size()]
		ring[i].focus_next=ring[i].get_path_to(next)
		next.focus_previous=next.get_path_to(ring[i])
	show()
	review_button.grab_focus()

func close() -> void:
	hide()
	var old:=_board
	_board=null
	for field:LineEdit in [model_tag,model_bytes]:
		if is_instance_valid(field):
			field.text = ""
			field.editable=false
	if is_instance_valid(result): result.text=ReviewMath.EMPTY
	model_tag=null
	model_bytes=null
	gaming=null
	result=null
	review_button=null
	close_button=null
	inventory_button=null
	if is_instance_valid(old):
		remove_child(old)
		old.queue_free()
