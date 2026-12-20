extends SceneTree

func _initialize() -> void:
	call_deferred("_test")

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
	scene.archive_button.pressed.emit()
	if not scene.panel.visible or not scene.note.has_focus():
		quit(2)
		return
	if OS.get_cmdline_user_args().has("reopen"):
		quit(0 if scene.note.text == "Revised offline notebook." else 3)
		return
	scene.note.text = "Offline test notebook."
	scene._save()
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

