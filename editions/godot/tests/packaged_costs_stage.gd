extends "res://tests/packaged_somnia_stage.gd"
## The keyboard journey in fixtures/packaged-costs.json, on the real desktop scene: the somnia
## stage with this journey's word, so its own fixture, argument and printed lines.

func _word() -> String:
	return "costs"

# Every line, list and Remove… button of the page is told as a screen reader hears it, because each
# kind reads the same without that; a list with the entry it shows, too.
func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is Control and station.features.is_ancestor_of(at) and not at.accessibility_name.is_empty():
		if at is LineEdit: return "line: " + at.accessibility_name
		if at is OptionButton: return at.accessibility_name + ": " + at.get_item_text(maxi(at.selected,0))
		if at is Button and at.text == "Remove…": return at.accessibility_name
	return super(station)

# The three signs this journey types beside letters and digits. The engine names their keys in words.
func _letter(station: Node, letter: String) -> void:
	var signs := {",":KEY_COMMA,"-":KEY_MINUS,".":KEY_PERIOD}
	if not signs.has(letter):
		super(station,letter)
		return
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = signs[letter]
		event.unicode = letter.unicode_at(0)
		event.pressed = down
		station.get_viewport().push_input(event)
