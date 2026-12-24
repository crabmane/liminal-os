extends "res://tests/screen_reader_x11_stage.gd"
## The tour of fixtures/saved-work.json for tests/saved_work_told_x11_smoke.py, which puts the fixture's
## profile in place before it starts this, because the core reads it before any script here runs. Each
## page is opened by the captions the tour names. The stage writes down what can be seen there and waits
## while the check asks from outside. It judges nothing.

func _run() -> void:
	out = OS.get_cmdline_user_args()[1]
	if DisplayServer.get_name() != "X11" or not AccessibilityServer.is_supported() or not FileAccess.file_exists("user://colony-v1.json"):
		printerr("Saved work stage: X11, accessibility support and the saved profile are needed.")
		quit(2)
		return
	var fixture: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/saved-work.json"))
	var lost := PackedStringArray()
	var before := FileAccess.get_file_as_bytes("user://colony-v1.json")
	if not root.get_node("LiminalCore").profile.load_error.is_empty(): lost.append(root.get_node("LiminalCore").profile.load_error)
	station = Station.instantiate()
	root.add_child(station)
	Input.warp_mouse(Vector2(3, 3))
	for frame in 6: await process_frame
	for stop: Dictionary in fixture.tour:
		station._world_panel()
		for caption: String in stop.press:
			if not _press(caption): break
			await process_frame
		if problem.is_empty(): await _look(stop.screen)
		else:
			# The other pages are still looked at, so that one run tells all that is wrong.
			lost.append("%s: %s, among %s" % [stop.screen, problem, station.features.get_children().filter(
				func(control: Node) -> bool: return control is Button).map(func(button: Node) -> String: return button.text)])
			problem = ""
	problem = "\n".join(lost)
	if problem.is_empty() and FileAccess.get_file_as_bytes("user://colony-v1.json") != before: problem = "looking changed the saved profile"
	if problem.is_empty(): print("SAVED_WORK_STAGE_OK")
	else: printerr("Saved work stage failed: ", problem)
	quit(0 if problem.is_empty() else 1)

# Text boxes of one line too, since here some hold saved words.
func _note(node: Node, here: Dictionary) -> void:
	super(node, here)
	if node is LineEdit and node.is_visible_in_tree() and not node.text.is_empty(): here.texts[_called(node)] = node.text
