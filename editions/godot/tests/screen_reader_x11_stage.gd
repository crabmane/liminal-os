extends "res://tests/contrast_x11_stage.gd"
## The screens of the contrast check once more, for tests/screen_reader_x11_smoke.py. On each one the
## stage writes down what can be seen and waits while the check asks the application, from outside,
## what it tells a screen reader. Then it opens the two walkable places and waits while the check
## presses real keys there. It judges nothing.

func _run() -> void:
	out = OS.get_cmdline_user_args()[1]
	if DisplayServer.get_name() != "X11" or not AccessibilityServer.is_supported():
		printerr("Screen reader stage: X11 and accessibility support are needed.")
		quit(2)
		return
	station = Station.instantiate()
	root.add_child(station)
	Input.warp_mouse(Vector2(3, 3))
	for frame in 6: await process_frame
	# The painted scenes are shown without riding there, and the clock would take them down again.
	for child: Node in station.get_children():
		if child is Timer: child.stop()
	await _visit()
	station._tick_world()
	station._select("nexus")
	station.floor_button.pressed.emit()
	await _look("keys on the mall floor")
	station.floor_button.pressed.emit()
	station._select("hypernet")
	if _press(station.Concourse.ENTRY): await _look("keys in the concourse")
	if problem.is_empty(): print("SCREEN_READER_STAGE_OK")
	else: printerr("Screen reader stage failed: ", problem)
	quit(0 if problem.is_empty() else 1)

func _look(screen: String) -> void:
	if not problem.is_empty(): return
	(station.features.get_parent() as ScrollContainer).scroll_vertical = 0
	_repaint(station)
	for frame in 4: await process_frame
	var seen_here := {"screen": screen, "buttons": [], "labels": [], "view": ""}
	_note(station, seen_here)
	var file := FileAccess.open(out.path_join("asking"), FileAccess.WRITE)
	file.store_string(JSON.stringify(seen_here))
	file.close()
	DirAccess.rename_absolute(out.path_join("asking"), out.path_join("ask"))
	while FileAccess.file_exists(out.path_join("ask")): await process_frame

# What a person can see here or scroll to: captions, texts, and which painted view is up.
func _note(node: Node, here: Dictionary) -> void:
	if node is CanvasItem and not node.is_visible_in_tree(): return
	if node in [station.map, station.floor_view, station.concourse_view, station.world_window]: here.view = node.get_script().resource_path.get_file()
	if node is Button and not node.text.strip_edges().is_empty(): here.buttons.append(node.text)
	if node is Label and not node.text.strip_edges().is_empty() and node != station.time_label: here.labels.append(node.text)
	for child: Node in node.get_children(): _note(child, here)
