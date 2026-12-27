extends SceneTree
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func _need(ok: bool, problem: String) -> void:
	if not ok: failures.append(problem)

func _key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func _settle(scene: Node) -> void:
	var until := Time.get_ticks_msec() + 8000
	while scene.observer_request != null and Time.get_ticks_msec() < until:
		await create_timer(0.05).timeout
	_need(scene.observer_request == null,"Observer request did not finish in time.")

func _test() -> void:
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await process_frame
	var fixture := JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0])) as Dictionary
	_key(KEY_TAB)
	_key(KEY_TAB)
	_key(KEY_ENTER)
	for i in 4: _key(KEY_TAB)
	_key(KEY_ENTER)
	_need(scene.snapshot_panel.visible and scene.snapshot_choose.has_focus(),"Report not accessible.")
	_key(KEY_ESCAPE)
	scene._open_city_map()
	scene._travel_city_kiosk("technology.core")
	await physics_frame
	_need(scene.active_room == "technology" and scene.observer_request == null,"Technology route requested network or failed.")
	_key(KEY_F)
	_need(scene.snapshot_panel.visible and scene.snapshot_choose.has_focus() and scene.observer_request == null,"Technology physical F did not reuse manual CORE panel.")
	_key(KEY_TAB)
	_need(scene.observer_port.has_focus(),"Port inaccessible by keyboard.")
	scene.observer_port.text = "http:"
	_key(KEY_TAB)
	_need(scene.observer_token.has_focus() and scene.observer_token.secret,"Token not masked or accessible.")
	scene.observer_token.text = fixture.token
	_key(KEY_TAB)
	_need(scene.observer_read.has_focus(),"Read action inaccessible.")
	_key(KEY_ENTER)
	_need(scene.observer_request == null and scene.observer_token.text.is_empty() and "Enter the local observer" in scene.snapshot_status.text,"Invalid port not refused.")
	scene.observer_port.text = str(fixture.port)
	scene.observer_token.text = "0".repeat(64)
	_key(KEY_ENTER)
	await _settle(scene)
	_need("unavailable or refused" in scene.snapshot_status.text and scene.observer_token.text.is_empty(),"Wrong token not refused or cleared.")
	scene.observer_token.text = fixture.token
	_key(KEY_ENTER)
	await _settle(scene)
	_need("Electron • retrieved at" in scene.snapshot_status.text and "manual refresh" in scene.snapshot_status.text and "Done 1" in scene.snapshot_status.text,"Real runtime counts not shown: " + scene.snapshot_status.text)
	_need(scene.observer_token.text.is_empty(),"Token kept after request.")
	# The wrong service may offer a redirect. It must not be followed.
	scene.observer_port.text = str(fixture.redirect_port)
	scene.observer_token.text = fixture.token
	_key(KEY_ENTER)
	await _settle(scene)
	_need("unavailable or refused" in scene.snapshot_status.text,"Redirect was not refused.")
	# A pending request must be cancelled if the user leaves the desk.
	scene.observer_port.text = str(fixture.slow_port)
	scene.observer_token.text = fixture.token
	_key(KEY_ENTER)
	_need(scene.observer_request != null,"Expected a pending request.")
	_key(KEY_ESCAPE)
	_need(scene.observer_request == null,"Closing did not cancel pending request.")
	await create_timer(0.2).timeout
	_need(not scene.snapshot_panel.visible and scene.snapshot_status.text.is_empty() and scene.observer_port.text.is_empty() and scene.observer_token.text.is_empty(),"Close retained observation or credentials.")
	_need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Observer wrote local profile.")
	for problem: String in failures: printerr(problem)
	if failures.is_empty(): print("GODOT_3D_CORE_LIVE_OK")
	quit(0 if failures.is_empty() else 1)
