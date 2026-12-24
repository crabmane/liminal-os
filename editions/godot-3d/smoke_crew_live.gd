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

func _read(scene: Node, port: int, token: String) -> void:
	scene.crew_live_port.text = str(port)
	scene.crew_live_token.text = token
	scene.crew_live_read.grab_focus()
	_key(KEY_ENTER)
	_need(scene.crew_live_token.text.is_empty(),"Token not cleared after pressing read.")
	var deadline := Time.get_ticks_msec()+6500
	while scene.crew_live_request != null and Time.get_ticks_msec() < deadline:
		await process_frame
	_need(scene.crew_live_request == null,"Request failed to settle.")

func _test() -> void:
	root.size = Vector2i(960,600)
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await process_frame
	var plan := JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0])) as Dictionary
	_key(KEY_TAB)
	_key(KEY_TAB)
	_key(KEY_ENTER)
	for i in 6: _key(KEY_TAB)
	_key(KEY_ENTER)
	scene._read_roster(plan.card)
	_need(scene.roster[0].id == plan.id,"Unexpected source identity order.")
	for i in 3: _key(KEY_TAB)
	_need(scene.roster_live.has_focus(),"Could not reach crew observer with keyboard.")
	_key(KEY_ENTER)
	_need(scene.crew_live_panel.visible and scene.crew_live_port.has_focus(),"Observer panel inaccessible.")
	_need(scene.crew_live_token.secret and scene.crew_live_id==plan.id,"Token not masked or wrong bound identity.")
	await _read(scene,plan.port,plan.token)
	_need(scene.crew_live_status.text.contains("Done 1") and scene.crew_live_status.text.contains("manual refresh"),"Actual individual task count not shown.")
	await _read(scene,plan.port,"0".repeat(64))
	_need(scene.crew_live_status.text.contains("refused") and not scene.crew_live_status.text.contains("Done 1"),"Failed auth left stale state.")
	await _read(scene,plan.redirect_port,plan.token)
	_need(scene.crew_live_status.text.contains("refused"),"Redirect not rejected.")
	var good := {"version":1,"operation":"crew_summary","edition":"electron","agent_id":plan.id,"available":true,
		"tasks":{"queued":0,"running":0,"waiting":0,"done":1,"failed":0,"cancelled":0,"other":0}}
	var check = scene.CrewReport
	_need(not check.parse(JSON.stringify(good).to_utf8_buffer(),plan.id).has("error"),"Valid schema rejected.")
	for bad in [good.merged({"agent_id":plan.other},true),good.merged({"extra":"secret"},true),good.merged({"tasks":good.tasks.merged({"done":-1},true)},true),good.merged({"available":false},true),good.merged({"version":2},true),good.merged({"operation":"core_summary"},true),good.merged({"agent_id":[]},true)]:
		_need(check.parse(JSON.stringify(bad).to_utf8_buffer(),plan.id).has("error"),"Invalid crew report accepted.")
	# The same authorized server must not look like the other imported person's status.
	scene.crew_live_back.grab_focus()
	_key(KEY_ENTER)
	_need(not scene.crew_live_panel.visible and scene.crew_live_token.text.is_empty() and scene.crew_live_port.text.is_empty(),"Back retained observer connection settings.")
	scene.roster_next.grab_focus()
	_key(KEY_ENTER)
	_key(KEY_TAB)
	_key(KEY_TAB)
	_key(KEY_ENTER)
	_need(scene.crew_live_id==plan.other,"Observer did not bind second identity.")
	await _read(scene,plan.port,plan.token)
	_need(scene.crew_live_status.text.contains("mismatched") and not scene.crew_live_status.text.contains("Done 1"),"First person's counts were shown under the second.")
	# Closing while an actual HTTP request is pending cancels it and clears the session.
	scene.crew_live_port.text = str(plan.slow_port)
	scene.crew_live_token.text = plan.token
	scene.crew_live_read.grab_focus()
	_key(KEY_ENTER)
	_need(scene.crew_live_request != null,"Slow request not started.")
	_key(KEY_ESCAPE)
	_need(not scene.roster_panel.visible and scene.crew_live_request == null and scene.crew_live_token.text.is_empty() and scene.crew_live_status.text.is_empty(),"Close retained active request or report.")
	_need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Reading counts wrote a profile.")
	for problem: String in failures: printerr(problem)
	if failures.is_empty(): print("GODOT_3D_CREW_LIVE_OK")
	quit(0 if failures.is_empty() else 1)
