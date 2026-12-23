extends "res://tests/packaged_traveler_stage.gd"
## The keyboard journey in fixtures/packaged-evidence.json, on the real desktop scene: the
## traveler stage with this journey's word, with Delete, and with the list of assessments told
## with what it shows.

func _word() -> String:
	return "evidence"

func _key(station: Node, name: String) -> void:
	if name != "Delete":
		super(station,name)
		return
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = KEY_DELETE
		event.pressed = down
		station.get_viewport().push_input(event)

func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is OptionButton and at.accessibility_name == "Claim assessment":
		return at.accessibility_name + ": " + at.get_item_text(maxi(at.selected,0))
	# The number box has a line of its own class to type in.
	return "LineEdit" if at is LineEdit else super(station)
