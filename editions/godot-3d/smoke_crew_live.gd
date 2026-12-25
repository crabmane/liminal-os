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
	var encoded := JSON.stringify(good)
	for invalid_json in [encoded.insert(encoded.length()-1,","),encoded.replace('"done":1','"done":01'),encoded.replace('"done":1','"done":1.0'),encoded.insert(1,'"agent_id":"'+plan.id+'",')]:
		_need(check.parse(invalid_json.to_utf8_buffer(),plan.id).has("error"),"Nonstandard JSON observation accepted.")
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
	# City kiosk: neutral at startup/close, not a historical roster status.
	var sign3d = scene.city.crew_observation_sign
	_need(sign3d.text == "CREW STATUS · NO OBSERVATION" and scene.crew_observation_until == 0,"Initial or closed observer advertised activity.")
	scene._open_city_map()
	scene._travel_city_kiosk("central.crew")
	_need(scene.active_room == "city","City approach unavailable.")
	_key(KEY_F)
	_need(scene.roster_panel.visible,"Physical Crew kiosk not accessible.")
	# The roster selection is retained but a fresh scoped read is required.
	scene.roster_list.select(0)
	scene._inspect_roster(0)
	scene.roster_live.grab_focus()
	_key(KEY_ENTER)
	_need(scene.crew_live_request == null and sign3d.text.contains("NO OBSERVATION"),"Opening made an automatic observation.")
	await _read(scene,plan.port,plan.token)
	_need(sign3d.text.contains("MANUAL SNAPSHOT") and sign3d.text.contains("Running 0") and sign3d.text.contains("NOT LIVE PRESENCE"),"Validated selected observation not attached to actual city kiosk.")
	_need(not sign3d.text.contains(plan.id) and scene.crew_live_status.text.contains("Done 1"),"Identity escaped to physical sign or accessible counts missing.")
	await _read(scene,plan.maximum_port,plan.token)
	await process_frame
	_need(sign3d.text.contains("Running 1000000000") and scene.crew_live_status.text.contains("Other 1000000000"),"Maximum valid counts not rendered.")
	var box: Rect2 = scene.crew_live_back.get_global_rect()
	_need(box.end.x <= root.size.x and box.end.y <= root.size.y,"Maximum observer counts clipped close control at 960x600.")
	scene.crew_observation_until = Time.get_ticks_msec()
	await process_frame
	scene._expire_crew_observation()
	_need(sign3d.text.contains("NO OBSERVATION") and scene.crew_live_status.text.contains("expired") and scene.crew_live_request == null,"Observation did not expire without network.")
	await _read(scene,plan.port,plan.token)
	await _read(scene,plan.port,"0".repeat(64))
	_need(sign3d.text.contains("NO OBSERVATION") and scene.crew_observation_until == 0,"Refusal retained physical state.")
	await _read(scene,plan.port,plan.token)
	await _read(scene,plan.revoked_port,plan.token)
	_need(sign3d.text.contains("NO OBSERVATION") and scene.crew_live_status.text.contains("unavailable"),"Unavailable/revoked report retained physical state.")
	await _read(scene,plan.port,plan.token)
	await _read(scene,0,plan.token)
	_need(sign3d.text.contains("NO OBSERVATION"),"Invalid port retained physical state.")
	await _read(scene,plan.port,plan.token)
	_key(KEY_ESCAPE)
	_need(sign3d.text.contains("NO OBSERVATION") and scene.crew_observation_until == 0,"Close retained physical state.")
	_need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Reading counts wrote a profile.")
	for problem: String in failures: printerr(problem)
	if failures.is_empty(): print("GODOT_3D_CREW_LIVE_OK")
	quit(0 if failures.is_empty() else 1)
