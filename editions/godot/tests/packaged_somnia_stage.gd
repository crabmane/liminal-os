extends "res://tests/packaged_keys_stage.gd"
## The keyboard journey in fixtures/packaged-somnia.json, on the real desktop scene, one engine
## process for each list. After each step the focus, the screen's title, the status line and
## the saved profile are printed for the driver, which checks them. "count:<list>" takes the
## same journey but presses each Tab stretch until the focus named by the fixture is reached and
## prints how many presses that took, so a changed screen shows its new counts. A step with
## "wait" sends no key: the stage waits for the profile file to change, which the app does by
## itself when a ride is due. A step with "late" sends no key either: an answer nobody waits for
## any more is let come, and the stage watches for a second.
## packaged_afterhours_stage.gd is this stage with another word, and so another fixture.

# The journey's word: it names the fixture, the argument and the lines printed.
func _word() -> String:
	return "somnia"

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	var tag := "PACKAGED_%s_" % _word().to_upper()
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/packaged-%s.json" % _word()))
	var list := "" if args.size() != 2 else args[1].trim_prefix("count:")
	if core == null or args.size() != 2 or args[0] != "--packaged-%s-stage" % _word() or core.profile.read_only or not plan is Dictionary or not plan.get(list) is Array:
		printerr("Packaged %s stage needs one list name, the fixture, and must own the profile." % _word())
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	for step: Dictionary in plan[list]:
		var times := int(step.get("times",0))
		if step.has("wait"):
			# The app saves an arrival by itself once the ride is due; give it twice the ride.
			_answer()
			var before := _raw()
			var tries := 0
			while _raw() == before and tries < 96:
				await create_timer(0.25).timeout
				tries += 1
		elif step.has("late"):
			_answer()
			await create_timer(1.0).timeout
		elif args[1].begins_with("count:") and step.key.ends_with("Tab"):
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
		await _asked(step)
		var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(PROFILE)) if FileAccess.file_exists(PROFILE) else null
		print(tag + "SEEN:" + JSON.stringify({"name":step.name, "times":times, "focus":_where(station), "title":station.title.text,
			"status":_status(station), "saved":saved, "shows":step.get("shows",[]).filter(func(words: String) -> bool: return words in _shown(station.features))}))
	print(tag + "STAGE_OK:" + args[1])
	quit(0)

# For a journey whose stand-in holds its answers: let one go, and see that a step's request has come.
func _answer() -> void:
	pass

func _asked(_step: Dictionary) -> void:
	pass

# The status line, for a journey whose own holds something drawn at random.
func _status(station: Node) -> String:
	return station.status.text

# The words on the screen's page, for the few steps whose fixture names some.
func _shown(page: Node) -> String:
	var words := ""
	for child: Node in page.get_children():
		words += "\n" + str(child.text) if "text" in child else ""
		words += _shown(child)
	return words

# The profile file as it is on disk; empty where there is none.
func _raw() -> String:
	return FileAccess.get_file_as_string(PROFILE) if FileAccess.file_exists(PROFILE) else ""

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
