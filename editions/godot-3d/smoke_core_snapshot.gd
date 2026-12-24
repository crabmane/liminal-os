extends SceneTree
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func _need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func _key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func _test() -> void:
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await process_frame
	_key(KEY_TAB)
	_key(KEY_TAB)
	_key(KEY_ENTER)
	for i in 4: _key(KEY_TAB)
	_need(root.gui_get_focus_owner().text == "Inspect CORE report","CORE report is not reachable.")
	_key(KEY_ENTER)
	_need(scene.snapshot_panel.visible and scene.snapshot_choose.has_focus(),"Report did not open or focus chooser.")
	var args := OS.get_cmdline_user_args()
	var expected := JSON.parse_string(FileAccess.get_file_as_string(args[0])) as Array
	for answer: Dictionary in expected:
		# The headless rehearsal answers the same file-selection handler as the native dialog.
		scene._read_snapshot(answer.path)
		for excerpt: String in answer.contains:
			_need(scene.snapshot_status.text.contains(excerpt),"Missing expected text: " + excerpt + " in " + scene.snapshot_status.text)
		_need(scene.snapshot_choose.has_focus(),"File result lost keyboard focus.")
	_need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Report wrote another tool's data.")
	_key(KEY_ESCAPE)
	_need(not scene.snapshot_panel.visible and scene.snapshot_status.text.is_empty() and scene.directory_button.has_focus(),"Closing failed to clear report or restore focus.")
	_key(KEY_ENTER)
	_key(KEY_ENTER)
	_need(scene.active_room == "atrium","Atrium shortcut broke.")
	_key(KEY_ENTER)
	for i in 4: _key(KEY_TAB)
	_key(KEY_ENTER)
	_need(scene.snapshot_panel.visible and "Nothing is live or saved." in scene.snapshot_status.text,"Reopening showed a stale report.")
	_key(KEY_ESCAPE)
	scene.walker.position = scene.Atrium.OBSERVATION + Vector3(0,0.9,1.1)
	await physics_frame
	_key(KEY_F)
	_need(scene.snapshot_panel.visible and scene.snapshot_choose.has_focus(),"Physical CORE console did not open.")
	_key(KEY_ESCAPE)
	var now := Time.get_datetime_string_from_system(false,true)
	scene._update_clock()
	_need(scene.clock_label.text == "Local time  " + now or scene.clock_label.text == "Local time  " + Time.get_datetime_string_from_system(false,true),"Clock does not use system time.")
	for problem: String in failures: printerr(problem)
	if failures.is_empty(): print("GODOT_3D_CORE_SNAPSHOT_OK")
	quit(0 if failures.is_empty() else 1)
