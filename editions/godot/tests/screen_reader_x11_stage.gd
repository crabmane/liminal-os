extends "res://tests/contrast_x11_stage.gd"
## The screens of the contrast check once more, for tests/screen_reader_x11_smoke.py. On each one the
## stage writes down what can be seen and waits while the check asks the application, from outside,
## what it tells a screen reader. Then it opens the three walkable places and waits while the check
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
	for name: String in station.map.layers: station.map.layers[name] = false
	await _look("map without layers")
	for name: String in ["Walkways", "Transit", "Hidden rooms"]: station.map.layers[name] = true
	for control: Node in station.features.get_children():
		if control is OptionButton:
			control.show_popup()
			await _look("list in the panel open")
			control.get_popup().hide()
			break
	await _look("before a colony train")
	station._ride("residential")
	await create_timer(3.0).timeout
	await _look("after a colony train")
	station._world_panel()
	await _look("before a world train")
	if not station.multiverse.board("you", "eternal-transit", Time.get_unix_time_from_system(), Time.get_ticks_msec()).get("ok", false): problem = "no train to a world"
	while not station.multiverse.visitor("you").ride.is_empty():
		station._tick_world()
		await create_timer(.2).timeout
	await _look("after a world train")
	if not station.multiverse.board("you", "mall", Time.get_unix_time_from_system(), Time.get_ticks_msec()).get("ok", false): problem = "no train back"
	await create_timer(2.0).timeout
	if not station.multiverse.board("june", "eternal-transit", Time.get_unix_time_from_system(), Time.get_ticks_msec()).get("ok", false): problem = "no train for June"
	while not station.multiverse.visitor("you").ride.is_empty():
		station._tick_world()
		await create_timer(.2).timeout
	await _look("before two trains at once")
	while station.multiverse.remaining("june", Time.get_unix_time_from_system(), Time.get_ticks_msec()) > .3: await process_frame
	station._ride("nexus")
	for tick in 15:
		await create_timer(.2).timeout
		station._tick_world()
	await _look("after two trains at once")
	station._select("nexus")
	station.floor_button.pressed.emit()
	await _look("keys on the mall floor")
	var click := InputEventMouseButton.new()
	click.button_index = MOUSE_BUTTON_LEFT
	click.pressed = true
	click.position = station.floor_view.point(Vector2(8, 0))
	station.floor_view._gui_input(click)
	for frame in 4: await process_frame
	# Looked at before the next line has everything drawn again.
	if not station.floor_view.accessibility_name.contains("No way leads"): problem = "a click that leads nowhere is not told"
	await _look("a tile no way leads to")
	station.floor_button.pressed.emit()
	station._select("hypernet")
	if _press(station.Concourse.ENTRY): await _look("keys in the concourse")
	station._world_panel()
	if _press("Community world manifests") and _press("Enter Rain Glass Pavilion"): await _look("keys in a community room")
	if problem.is_empty(): print("SCREEN_READER_STAGE_OK")
	else: printerr("Screen reader stage failed: ", problem)
	quit(0 if problem.is_empty() else 1)

func _look(screen: String) -> void:
	if not problem.is_empty(): return
	(station.features.get_parent() as ScrollContainer).scroll_vertical = 0
	_repaint(station)
	for frame in 4: await process_frame
	var seen_here := {"screen": screen, "buttons": [], "labels": [], "texts": {}, "painted": 0, "deck": [], "silent": [], "view": ""}
	_note(station, seen_here)
	var file := FileAccess.open(out.path_join("asking"), FileAccess.WRITE)
	file.store_string(JSON.stringify(seen_here))
	file.close()
	DirAccess.rename_absolute(out.path_join("asking"), out.path_join("ask"))
	while FileAccess.file_exists(out.path_join("ask")): await process_frame

# What a person can see here or scroll to: captions, texts, how much is painted, and which view is up.
# Lists that are shut cannot be asked about from outside, so whether they have a name is looked up here.
func _note(node: Node, here: Dictionary) -> void:
	if node is CanvasItem and not node.is_visible_in_tree(): return
	if node in [station.map, station.floor_view, station.concourse_view, station.room_view, station.world_window]: here.view = node.get_script().resource_path.get_file()
	if node is Button and not node.text.strip_edges().is_empty(): here.buttons.append(node.text)
	if node is Label and not node.text.strip_edges().is_empty() and node != station.time_label: here.labels.append(node.text)
	if node is TextEdit and not node.text.is_empty(): here.texts[_called(node)] = node.text
	if node.has_method("_draw"): here.painted += 1
	if node.has_method("_draw") and "wing" in node: here.deck = Array(node.wing.rows)
	if node is OptionButton and node.get_popup().accessibility_name.is_empty(): here.silent.append(node.text)
	for child: Node in node.get_children(): _note(child, here)

func _called(box: Control) -> String:
	return box.placeholder_text if box.accessibility_name.is_empty() else box.accessibility_name
