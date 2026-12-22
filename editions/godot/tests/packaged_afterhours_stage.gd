extends "res://tests/packaged_somnia_stage.gd"
## The keyboard journey in fixtures/packaged-afterhours.json, on the real desktop scene: the
## SOMNIA stage with this journey's word, so its own fixture, argument and printed lines.

func _word() -> String:
	return "afterhours"

# A department picker is told with its crew member and the department it shows.
func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is OptionButton and at.accessibility_name.begins_with("Department for "):
		return at.accessibility_name + ": " + at.get_item_text(maxi(at.selected,0))
	return super(station)
