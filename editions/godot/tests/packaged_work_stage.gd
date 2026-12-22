extends "res://tests/packaged_keys_stage.gd"
## The keyboard journey in fixtures/packaged-work.json, on the real desktop scene, one engine
## process for each list. After each step the focus, the screen's title, the status line, the
## saved profile and the number of saved reports are printed for the driver, which checks them. "count:<list>" takes the
## same journey but presses each Tab stretch until the focus named by the fixture is reached and
## prints how many presses that took, so a changed screen shows its new counts.

const WORK := "res://tests/fixtures/packaged-work.json"

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(WORK))
	var list := "" if args.size() != 2 else args[1].trim_prefix("count:")
	if core == null or args.size() != 2 or args[0] != "--packaged-work-stage" or core.profile.read_only or not plan is Dictionary or not plan.get(list) is Array:
		printerr("Packaged work stage needs one list name, the fixture, and must own the profile.")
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
			for press in times: _key(station,step.key)
		await process_frame
		await process_frame
		var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(PROFILE)) if FileAccess.file_exists(PROFILE) else null
		var folders := DirAccess.get_directories_at("user://")
		print("PACKAGED_WORK_SEEN:" + JSON.stringify({"name":step.name, "times":times, "focus":_where(station), "title":station.title.text,
			"status":station.status.text, "saved":saved, "reports":Array(folders).filter(func(folder: String) -> bool: return folder.begins_with("afterhours-report-")).size()}))
	print("PACKAGED_WORK_STAGE_OK:" + args[1])
	quit(0)

func _letter(station: Node, letter: String) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = OS.find_keycode_from_string(letter.to_upper())
		event.unicode = letter.unicode_at(0)
		event.pressed = down
		station.get_viewport().push_input(event)
