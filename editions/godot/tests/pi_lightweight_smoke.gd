extends SceneTree
const Station = preload("res://Main.tscn")
var problems := PackedStringArray()
func need(ok: bool, why: String) -> void:
	if not ok: problems.append(why)
func _initialize() -> void:
	_run.call_deferred()
func _run() -> void:
	var light := "--pi-lightweight" in OS.get_cmdline_user_args()
	var initial := 17 if "lower-cap" in OS.get_cmdline_user_args() else 0
	Engine.max_fps = initial
	var app := Station.instantiate()
	root.add_child(app)
	await process_frame
	var before: Dictionary = app.profile.state.duplicate(true)
	var prior := FileAccess.get_file_as_bytes(app.profile.path)
	need(app.pi_lightweight == light, "Wrong mode")
	need(Engine.max_fps == (30 if light and initial == 0 else initial), "Wrong cap")
	for view: Control in [app.floor_view,app.map,app.room_view,app.world_window]:
		need(view.low_effects == (light or before.low_effects), "Wrong actual view effects")
	app._settings()
	await process_frame
	var effects: Button
	for child in app.features.get_children():
		if child is Button and child.text.begins_with("Effects: "): effects = child
	need(effects != null, "No effects setting")
	if effects != null:
		need(effects.disabled == light, "Effects lock wrong")
		if light:
			need(effects.text.contains("lightweight launch"), "Missing session disclosure")
			effects.pressed.emit()
			need(app.profile.state == before, "Lightweight override changed stored state")
			need(FileAccess.get_file_as_bytes(app.profile.path) == prior, "Lightweight override changed saved bytes")
	need(app.profile.path.ends_with("colony-v1.json"), "Unexpected profile")
	if not problems.is_empty():
		for why in problems: push_error(why)
		quit(1)
	else:
		print("PI_LIGHTWEIGHT_OK cap=",Engine.max_fps," session=",light)
		quit()
