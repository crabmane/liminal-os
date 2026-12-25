extends "res://tests/packaged_chosen_stage.gd"
## The keyboard journey in fixtures/packaged-sought.json, on the real desktop scene: the chosen stage
## with this journey's word, the boxes and the list of the search page told by name, and the three
## signs of a pattern.

const SIGNS := {"?":[KEY_QUESTION,true], "*":[KEY_ASTERISK,true], "\\":[KEY_BACKSLASH,false]}

func _word() -> String:
	return "sought"

# The two boxes read the same without their names, and the list without the entry it shows.
func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if _wrong.is_empty() and at is Control and station.title.text == "DEAD SIGNAL · Search whole folder":
		if at is LineEdit: return "line: " + at.accessibility_name
		if at is OptionButton: return at.accessibility_name + ": " + at.get_item_text(maxi(at.selected,0))
	return super(station)

func _letter(station: Node, letter: String) -> void:
	if not SIGNS.has(letter):
		super(station,letter)
		return
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = SIGNS[letter][0]
		event.shift_pressed = SIGNS[letter][1]
		event.unicode = letter.unicode_at(0)
		event.pressed = down
		station.get_viewport().push_input(event)
