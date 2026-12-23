extends "res://tests/screen_reader_x11_stage.gd"
## The tour of fixtures/saved-work.json for tests/saved_work_told_x11_smoke.py. It puts the fixture's
## profile in place before the desktop starts, opens each page by the captions the tour names, writes
## down what can be seen there and waits while the check asks from outside. It judges nothing.

func _run() -> void:
	out = OS.get_cmdline_user_args()[1]
	if DisplayServer.get_name() != "X11" or not AccessibilityServer.is_supported() or FileAccess.file_exists("user://colony-v1.json"):
		printerr("Saved work stage: X11, accessibility support and a new data folder are needed.")
		quit(2)
		return
	var fixture: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/saved-work.json"))
	var file := FileAccess.open("user://colony-v1.json", FileAccess.WRITE)
	file.store_string(JSON.stringify(fixture.profile))
	file.close()
	var before := FileAccess.get_file_as_bytes("user://colony-v1.json")
	station = Station.instantiate()
	root.add_child(station)
	Input.warp_mouse(Vector2(3, 3))
	for frame in 6: await process_frame
	for stop: Dictionary in fixture.tour:
		station._world_panel()
		for caption: String in stop.press:
			if not _press(caption): break
			await process_frame
		await _look(stop.screen)
	if FileAccess.get_file_as_bytes("user://colony-v1.json") != before: problem = "looking changed the saved profile"
	if problem.is_empty(): print("SAVED_WORK_STAGE_OK")
	else: printerr("Saved work stage failed: ", problem)
	quit(0 if problem.is_empty() else 1)

# Text boxes of one line too, since here some hold saved words.
func _note(node: Node, here: Dictionary) -> void:
	super(node, here)
	if node is LineEdit and node.is_visible_in_tree() and not node.text.is_empty(): here.texts[_called(node)] = node.text
