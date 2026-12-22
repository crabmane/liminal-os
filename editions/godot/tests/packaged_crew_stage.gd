extends "res://tests/packaged_somnia_stage.gd"
## The keyboard journey in fixtures/packaged-crew.json, on the real desktop scene: the SOMNIA
## stage with this journey's word, so its own fixture, argument and printed lines.

func _word() -> String:
	return "crew"

# The base stage's keys, and End for the caret in a name that is already there.
func _key(station: Node, name: String) -> void:
	if name != "End":
		super(station,name)
		return
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = KEY_END
		event.pressed = down
		station.get_viewport().push_input(event)

# A department picker is told with its crew member and the department it shows, and the task
# form's crew list with the crew member it shows. A made traveler's buttons carry the last
# eight characters of an identity the app drew at random: those are told as "its own number",
# so that the fixture can name the button.
func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	var told := super(station)
	if at is OptionButton and at.accessibility_name.begins_with("Department for "):
		told = at.accessibility_name + ": " + (at.get_item_text(at.selected) if at.selected >= 0 else "none")
	elif at is OptionButton and at.item_count > 0 and at.get_item_text(0) == "June":
		told = "crew: " + at.get_item_text(maxi(at.selected,0))
	for row: Dictionary in station.multiverse.roster.members():
		told = told.replace(str(row.id).right(8),"its own number")
	return told
