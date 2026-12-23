extends "res://tests/packaged_crew_stage.gd"
## The keyboard journey in fixtures/packaged-traveler.json, on the real desktop scene: the crew
## stage with this journey's word, and with Space and Ctrl+M, the engine's own key for letting
## Tab leave a text box.

func _word() -> String:
	return "traveler"

func _key(station: Node, name: String) -> void:
	if name not in ["space","ctrl+m"]:
		super(station,name)
		return
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = KEY_SPACE if name == "space" else KEY_M
		event.ctrl_pressed = name == "ctrl+m"
		event.pressed = down
		station.get_viewport().push_input(event)

# The two lists this journey uses are told with what they show.
func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is OptionButton and at.accessibility_name in ["Kind of task","Archive note"]:
		return at.accessibility_name + ": " + at.get_item_text(maxi(at.selected,0))
	return super(station)
