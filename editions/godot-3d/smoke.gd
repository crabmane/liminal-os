extends SceneTree

func _initialize() -> void:
	call_deferred("_test")

func _key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event, true)

func _test() -> void:
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var start: Vector3 = scene.walker.position
	for i in range(30):
		await physics_frame
		scene._move(Vector3.FORWARD)
	if scene.walker.position.z >= start.z - 0.3 or not scene.archive_button.has_focus():
		quit(1)
		return
	_key(KEY_ENTER)
	if not scene.panel.visible or not scene.note.has_focus():
		quit(2)
		return
	if OS.get_cmdline_user_args().has("reopen"):
		quit(0 if scene.note.text == "Revised offline notebook." else 3)
		return
	scene.note.text = "Offline test notebook."
	scene.archive_button.pressed.emit()
	if scene.note.text != "Offline test notebook." or not scene.note.has_focus():
		printerr("Opening an active notebook must preserve its draft and focus.")
		quit(7)
		return
	_key(KEY_TAB)
	var focused := root.gui_get_focus_owner() as Button
	if focused == null or focused.text != "Save note locally":
		printerr("Tab from the editor must focus Save.")
		quit(8)
		return
	_key(KEY_ENTER)
	if FileAccess.get_file_as_string(scene.NOTE) != scene.note.text:
		quit(4)
		return
	scene.note.text = "Revised offline notebook."
	scene._save()
	if FileAccess.get_file_as_string(scene.NOTE) != scene.note.text:
		quit(6)
		return
	scene.note.text = "x".repeat(8193)
	scene._save()
	if FileAccess.get_file_as_string(scene.NOTE) != "Revised offline notebook.":
		quit(5)
		return
	quit(0)

