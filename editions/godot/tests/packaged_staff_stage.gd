extends "res://tests/packaged_crew_stage.gd"
## The keyboard journey in fixtures/packaged-staff.json, on the real desktop scene: the crew
## stage with this journey's word, so its own fixture, argument and printed lines.

func _word() -> String:
	return "staff"

# The HR Department's list of leads is told with the lead it shows. The World Directory's
# list of riders is the picker, as everywhere, and is told with its rider once that is
# someone other than You. The rest, a sub-agent's own number among it, is the crew stage's.
func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is OptionButton and at.item_count > 0 and at.get_item_text(0) == "Reports to June":
		return "lead: " + at.get_item_text(maxi(at.selected,0))
	if at is OptionButton and at.item_count > 0 and at.get_item_text(0) == "You" and at.selected > 0:
		return "picker: " + at.get_item_text(at.selected)
	return super(station)
