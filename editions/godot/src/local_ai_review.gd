extends RefCounted
## Explicit offline advisory only. No provider requests, permission or profile changes.
const ReviewMath = preload("res://src/local_ai_review_math.gd")
const ServerRoom = preload("res://src/server_room.gd")
static func open(ui: Control, back: Callable) -> void:
	ui._clear_details(false,true)
	ui.features.add_child(ui._label("Local AI · hardware-fit review",19))
	ui.features.add_child(ui._label("Offline, manual advisory. Review reads host RAM and processor threads only when you press the button. No daemon is contacted. Optional model name and byte size must come from your own trusted local inventory; neither is verified, saved or sent."))
	var tag := LineEdit.new()
	tag.accessibility_name = "Optional exact local model tag"
	tag.placeholder_text = "Optional model tag (name:version)"
	tag.max_length = 124
	ui.features.add_child(tag)
	var bytes := LineEdit.new()
	bytes.accessibility_name = "Optional reported model size in bytes"
	bytes.placeholder_text = "Optional exact size in bytes"
	bytes.max_length = 17
	ui.features.add_child(bytes)
	var gaming := CheckBox.new()
	gaming.text = "Reserve more RAM for games"
	ui.features.add_child(gaming)
	var output: Label = ui._label(ReviewMath.EMPTY)
	output.accessibility_name = "Local AI advisory results"
	var run: Button = ui._btn("Review this device",func() -> void:
		if not output.is_inside_tree(): return
		var host := ServerRoom.host_memory()
		output.text = ReviewMath.report(host,ReviewMath.review(host,tag.text,bytes.text,gaming.button_pressed)))
	ui.features.add_child(output)
	var invalidate := func(_value: Variant) -> void:
		if output.is_inside_tree(): output.text = ReviewMath.EDITED
	tag.text_changed.connect(invalidate)
	bytes.text_changed.connect(invalidate)
	gaming.toggled.connect(invalidate)
	ui._btn("Back to comfort settings",back)
	run.grab_focus()
