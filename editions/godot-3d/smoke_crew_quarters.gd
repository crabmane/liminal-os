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

func _walk(scene: Node, direction: Vector3, ticks: int) -> void:
	for i in ticks:
		await physics_frame
		scene._move(direction)

func _avatars(scene: Node) -> Array:
	var ids := []
	for node in scene.quarters.portraits.get_children():
		ids.append(node.get_meta("identity_id"))
	return ids

func _test() -> void:
	root.size = Vector2i(960,600)
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var args := OS.get_cmdline_user_args()
	var cards := JSON.parse_string(FileAccess.get_file_as_string(args[0])) as Dictionary
	_need(scene.signed_in.id == cards.held and scene.signed_in.name == cards.held_name,"Traveler changed.")
	_need(_avatars(scene).is_empty(),"An imported roster persisted to disk.")
	_key(KEY_TAB)
	_key(KEY_TAB)
	_key(KEY_ENTER)
	_key(KEY_ENTER)
	_need(scene.active_room == "atrium","Atrium menu shortcut failed.")
	await _walk(scene,Vector3.BACK,90)
	_need(scene.active_room == "quarters" and scene.walker.position.z > 27.5,"Crew doorway is not walkable.")
	# Walk back through the same entrance before using the menu.
	await _walk(scene,Vector3.FORWARD,90)
	_need(scene.active_room == "atrium","Could not walk back.")
	_key(KEY_ENTER)
	for i in 5: _key(KEY_TAB)
	_need(root.gui_get_focus_owner().text == "Visit Crew Quarters","Cannot reach the Crew Quarters shortcut.")
	_key(KEY_ENTER)
	_need(scene.active_room == "quarters" and scene.walker.position.is_equal_approx(scene.Quarters.START),"Crew arrival point failed.")
	_key(KEY_ENTER)
	for i in 6: _key(KEY_TAB)
	_need(root.gui_get_focus_owner().text == "Inspect Crew roster","Cannot reach roster without walking.")
	_key(KEY_ENTER)
	_need(scene.roster_panel.visible and scene.roster_choose.has_focus(),"Roster did not focus chooser.")
	if scene.archive_rehearsal:
		_need(FileAccess.get_file_as_string("user://archive-rehearsal.state") == "roster_empty true true\n","Native rehearsal marker must reflect the empty open roster and focus.")
	_need(scene.roster_status.text.contains("No imported portraits."),"Empty roster not labelled.")
	scene._read_roster(cards.electron)
	_need(_avatars(scene) == cards.e_ids and scene.roster_list.item_count == cards.e_ids.size(),"Actual Electron identity portraits missing.")
	_need(scene.roster_status.text.contains("Not live presence or task activity"),"Imported portraits imply live activity.")
	var places := {}
	for avatar: Node3D in scene.quarters.portraits.get_children():
		places[avatar.position] = true
	_need(places.size() == 16,"The full gallery has overlapping portraits.")
	await process_frame
	_key(KEY_TAB)
	_need(scene.roster_next.has_focus(),"Roster keyboard selection inaccessible.")
	_key(KEY_ENTER)
	await process_frame
	_need(scene.roster_status.text.contains("actual task status unknown") and scene.roster_status.text.contains(cards.e_ids[1]),"Identity inspection failed: " + scene.roster_status.text)
	for i in range(2,16):
		_key(KEY_ENTER)
		await process_frame
		_need(scene.roster_status.text.contains(cards.e_ids[i]),"Next identity didn't cycle through every ID.")
		_need(scene.roster_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Roster panel falls outside the viewport: %s vs %s" % [scene.roster_panel.get_global_rect(),root.get_visible_rect()])
	_key(KEY_ESCAPE)
	_need(not scene.roster_panel.visible and scene.directory_button.has_focus(),"Roster did not close.")
	if scene.archive_rehearsal:
		_need(FileAccess.get_file_as_string("user://archive-rehearsal.state") == "roster_closed true true\n","Native rehearsal marker must reflect closed roster and focus.")
	_need(_avatars(scene) == cards.e_ids,"Portraits disappeared on closing tool.")
	# Travel and re-enter the same room. Imported portraits survive only this session.
	_key(KEY_ENTER)
	_key(KEY_TAB)
	_key(KEY_ENTER)
	_need(scene.active_room == "archive","Could not return to Archive.")
	_need(_avatars(scene) == cards.e_ids,"Travel discarded the session roster.")
	_key(KEY_ENTER)
	for i in 6: _key(KEY_TAB)
	_key(KEY_ENTER)
	scene._read_roster(cards.invalid)
	_need(_avatars(scene) == cards.e_ids and scene.roster_status.text.contains("Existing portraits were not changed"),"Invalid file changed roster.")
	scene._read_roster(cards.flat)
	_need(_avatars(scene) == cards.f_ids and scene.roster_list.item_count == cards.f_ids.size(),"Godot 2D roster did not replace Electron roster.")
	_need(scene.signed_in.id == cards.held,"Import changed traveler identity.")
	_key(KEY_ESCAPE)
	scene.walker.position = scene.Quarters.DESK + Vector3(0,0.9,1.1)
	await physics_frame
	_key(KEY_F)
	_need(scene.roster_panel.visible,"Physical crew directory did not open.")
	_key(KEY_TAB)
	_key(KEY_TAB)
	_need(scene.roster_clear.has_focus(),"Clear roster unavailable by keyboard.")
	_key(KEY_ENTER)
	_need(_avatars(scene).is_empty() and scene.roster_list.item_count == 0 and scene.roster_choose.has_focus(),"Clear left portraits or did not restore focus.")
	scene._read_roster(cards.electron)
	_need(_avatars(scene) == cards.e_ids,"Cannot reload roster.")
	_key(KEY_ESCAPE)
	_need(FileAccess.get_file_as_string(scene.NOTE) == "Kept notebook.","Roster changed notebook.")
	for problem: String in failures: printerr(problem)
	if failures.is_empty(): print("GODOT_3D_CREW_QUARTERS_OK")
	quit(0 if failures.is_empty() else 1)
