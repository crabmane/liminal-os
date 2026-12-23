extends "res://tests/packaged_staff_stage.gd"
## The keyboard journey in fixtures/packaged-teams.json, on the real desktop scene: the staff
## stage with this journey's word, so its own fixture, argument and printed lines.

func _word() -> String:
	return "teams"

# The lists of new leads and new owners are told with the name they show, and the button that
# changes somebody's lead as a screen reader hears it, because every one of them reads the same.
func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is OptionButton and at.accessibility_name in ["New lead","New owner"]:
		return _numberless(station,at.accessibility_name.to_lower() + ": " + at.get_item_text(maxi(at.selected,0)))
	if at is Button and at.accessibility_name.begins_with("Change the lead of "):
		return _numberless(station,at.accessibility_name)
	return super(station)

# The status line names a sub-agent who was moved, or who has a task now, with their number.
func _status(station: Node) -> String:
	return _numberless(station,super(station))

func _numberless(station: Node, told: String) -> String:
	for row: Dictionary in station.multiverse.roster.members():
		told = told.replace(str(row.id).right(8),"its own number")
	return told
