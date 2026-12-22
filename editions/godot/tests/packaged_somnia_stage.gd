extends "res://tests/packaged_keys_stage.gd"
## The keyboard journey in fixtures/packaged-somnia.json, on the real desktop scene, one engine
## process for each list. After each step the focus, the screen's title, the status line and
## the saved profile are printed for the driver, which checks them. "count:<list>" takes the
## same journey but presses each Tab stretch until the focus named by the fixture is reached and
## prints how many presses that took, so a changed screen shows its new counts.

const SOMNIA := "res://tests/fixtures/packaged-somnia.json"

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(SOMNIA))
	var list := "" if args.size() != 2 else args[1].trim_prefix("count:")
	if core == null or args.size() != 2 or args[0] != "--packaged-somnia-stage" or core.profile.read_only or not plan is Dictionary or not plan.get(list) is Array:
		printerr("Packaged SOMNIA stage needs one list name, the fixture, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	for step: Dictionary in plan[list]:
		var times := int(step.times)
		if args[1].begins_with("count:") and step.key.ends_with("Tab"):
			times = 0
			while times == 0 or (_where(station) != step.focus and times < 90):
				_key(station,step.key)
				await process_frame
				times += 1
		elif step.key == "type":
			for letter: String in step.text: _letter(station,letter)
		else:
			for press in times:
				_key(station,step.key)
				# A list that a key opened is there to take the next key one frame later.
				await process_frame
		await process_frame
		await process_frame
		var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(PROFILE)) if FileAccess.file_exists(PROFILE) else null
		print("PACKAGED_SOMNIA_SEEN:" + JSON.stringify({"name":step.name, "times":times, "focus":_where(station), "title":station.title.text,
			"status":station.status.text, "saved":saved}))
	print("PACKAGED_SOMNIA_STAGE_OK:" + args[1])
	quit(0)

# The base stage's keys, and Down for a picker's open list.
func _key(station: Node, name: String) -> void:
	if name != "Down":
		super(station,name)
		return
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = KEY_DOWN
		event.pressed = down
		station.get_viewport().push_input(event)

func _letter(station: Node, letter: String) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = OS.find_keycode_from_string(letter.to_upper())
		event.unicode = letter.unicode_at(0)
		event.pressed = down
		station.get_viewport().push_input(event)

# A room picker is told with the room it shows, so that one crew member's is not taken for another's.
func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is OptionButton and at.item_count > 0 and at.get_item_text(0) == "No room":
		return "rooms: " + at.get_item_text(maxi(at.selected,0))
	return super(station)
