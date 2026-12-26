extends SceneTree
## Same entry scene, disposable profile. Uses the normal physics mover and UI
## input path; no simulated AI or external profile access.
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func _need(condition: bool, problem: String) -> void:
	if not condition: failures.append(problem)

func _key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func _button(parent: Node, caption: String) -> Button:
	for control in parent.find_children("*","Button",true,false):
		if control.text == caption: return control
	return null

func _walk(room: Node, direction: Vector3, ticks: int) -> void:
	for i in ticks:
		await physics_frame
		room._move(direction)

func _test() -> void:
	root.size = Vector2i(960,600)
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	_need(scene.active_room == "archive" and scene.archive_button.has_focus(),"The old Archive entry point changed.")
	if OS.get_cmdline_user_args().has("reopen"):
		_key(KEY_ENTER)
		_need(scene.note.text == "Atrium continuity fixture.","The saved note was lost after restart.")
		_finish()
		return
	_need(not FileAccess.file_exists(scene.NOTE),"Expected a disposable profile.")
	# Walk through the actual opening behind the Archive. A solid wall here used to block this.
	await _walk(scene,Vector3.BACK,90)
	_need(scene.walker.position.z > 6 and scene.active_room == "atrium","Could not walk from Archive to Atrium.")
	await _walk(scene,Vector3.FORWARD,90)
	_need(scene.active_room == "archive" and scene.walker.position.z < 5,"Could not walk back through the same doorway.")
	_key(KEY_ENTER)
	_need(scene.panel.visible and scene.note.has_focus(),"Archive keyboard control changed.")
	scene.note.text = "Atrium continuity fixture."
	_key(KEY_TAB)
	_key(KEY_ENTER)
	_need(FileAccess.get_file_as_string(scene.NOTE) == scene.note.text,"Archive save failed.")
	scene.note.text += " Unsaved draft."
	_key(KEY_ESCAPE)
	_key(KEY_TAB)
	_key(KEY_TAB)
	_need(scene.directory_button.has_focus(),"Keyboard could not reach the new directory.")
	_key(KEY_ENTER)
	_need(scene.directory_panel.visible and root.gui_get_focus_owner().text == "Visit Central Atrium","Directory did not open or focus first action.")
	_key(KEY_ENTER)
	_need(scene.active_room == "atrium" and not scene.directory_panel.visible,"Accessible trip did not reach Atrium.")
	_need(scene.walker.position.is_equal_approx(scene.Atrium.START),"Accessible trip did not use the safe arrival point.")
	# A forward walk into the basin must stop at its real collision boundary.
	await _walk(scene,Vector3.FORWARD,180)
	_need(scene.walker.position.z > 16.7 and scene.walker.position.z < 18.0,"The basin did not block the walker.")
	# Open the same tools at a distance. No extra note, identity or runtime is created.
	_key(KEY_ENTER)
	_need(scene.directory_panel.visible,"Directory could not be reopened from Atrium.")
	_key(KEY_TAB)
	_key(KEY_TAB)
	_need(root.gui_get_focus_owner().text == "Open notebook here","Cannot reach notebook from the directory.")
	_key(KEY_ENTER)
	_need(scene.panel.visible and scene.note.text == "Atrium continuity fixture. Unsaved draft." and scene.note.has_focus(),"Travel caused a draft loss.")
	_need(FileAccess.get_file_as_string(scene.NOTE) == "Atrium continuity fixture.","Travel unexpectedly saved the draft.")
	_key(KEY_ESCAPE)
	# Test the directory's physical interaction with a visitor positioned at its stand.
	scene.walker.position = scene.Atrium.DIRECTORY + Vector3(0,0.9,1.1)
	await physics_frame
	scene._update_room()
	_key(KEY_F)
	_need(scene.directory_panel.visible,"Physical kiosk did not open the directory.")
	_key(KEY_ESCAPE)
	_need(not scene.directory_panel.visible and scene.directory_button.has_focus(),"Escape did not return focus.")
	_key(KEY_ENTER)
	_key(KEY_TAB)
	_need(root.gui_get_focus_owner().text == "Return to Archive 01","Missing return shortcut.")
	_key(KEY_ENTER)
	_need(scene.active_room == "archive" and scene.walker.position.is_equal_approx(scene.ARCHIVE_START),"Return shortcut failed.")
	_need(FileAccess.get_file_as_string(scene.NOTE) == "Atrium continuity fixture.","Return altered the stored note.")
	# Enter through the real directory. Test the same motion integrator at fixed ticks.
	var start := scene.walker.position as Vector3
	var camera := root.get_camera_3d()
	_key(KEY_ENTER)
	# No additional row/minimum width may clip the old compact directory.
	for size: Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		_need(root.get_visible_rect().encloses(scene.directory_panel.get_global_rect())
			and root.get_visible_rect().encloses(scene.freight_entry.get_global_rect()),"Roofline clipped compact directory: "+str(size))
	root.size=Vector2i(960,600)
	await process_frame
	# A host camera change after opening the directory must be checked at
	# dispatch, not merely when the button was first offered.
	var foreign := Camera3D.new()
	scene.add_child(foreign)
	foreign.make_current()
	scene.freight_entry.pressed.emit()
	scene._launch_freight()
	_need(scene.freight==null and scene.freight_entry.disabled and root.get_camera_3d()==foreign
		and scene.directory_panel.visible and scene.walker.position==start,"Foreign camera admitted flight or changed mall.")
	camera.make_current()
	scene._process(0.0)
	_need(not scene.freight_entry.disabled,"First-person directory did not restore flight offer.")
	_need(root.gui_get_focus_owner().text=="Visit Central Atrium","Foreign context changed keyboard order.")
	for i in 7: _key(KEY_TAB)
	_need(scene.update_entry.has_focus(),"System Update Center inaccessible before the flight shortcut.")
	for i in 24: _key(KEY_TAB)
	_need(root.gui_get_focus_owner().text.begins_with("Roofline Express"),"Flight inaccessible.")
	_key(KEY_ENTER)
	var flight = scene.freight
	if flight == null:
		_need(false,"No flight scene.")
		_finish()
		return
	_need(root.get_camera_3d() == flight.chase and not scene.mall_hud.visible,"Flight camera/HUD missing.")
	# A retained destination is a fixture for a previously selected guide.
	# During flight the mall guide/HUD cannot alter focus or walker position.
	scene._guide_id="arrival"
	scene._guide_name="City Central arrival"
	scene._guide_live=true
	scene._move(Vector3.FORWARD)
	scene._open_directory()
	scene._process(1.0)
	_need(scene._guide_id=="arrival" and not scene._guide_live and not scene.guide_controls.is_visible_in_tree() and scene.walker.position==start and not scene.directory_panel.visible,"Flight did not pause retained guide and mall controls.")
	# Simulate a delayed callback retained from before the flight. Mall
	# controls cannot open a second modal, move the visitor or save a draft.
	var old_visit := _button(scene.directory_panel,"Visit Central Atrium")
	var old_save := _button(scene.panel,"Save note locally")
	_need(old_visit!=null and old_save!=null,"Retained modal test fixture missing.")
	if old_visit!=null: old_visit.pressed.emit()
	if old_save!=null: old_save.pressed.emit()
	scene.archive_button.pressed.emit()
	scene.update_entry.pressed.emit()
	scene.freight_entry.pressed.emit()
	scene._visit("atrium")
	scene._save()
	scene._open_update()
	scene._launch_freight()
	_need(scene.freight==flight and scene.walker.position==start and not scene.panel.visible
		and not scene.update_panel.visible and not scene.directory_panel.visible
		and FileAccess.get_file_as_string(scene.NOTE)=="Atrium continuity fixture.","Stale mall action changed flight, pose, modal or saved notebook.")
	_need(root.get_visible_rect().encloses(flight.radar.get_global_rect()),"Radar outside viewport.")
	flight.fly(Vector3.FORWARD,0.1)
	_need(not flight.airborne,"Moved before lift.")
	for i in 60: flight.fly(Vector3.UP,1.0/60)
	_need(flight.airborne and flight.body.position.y > 4,"No takeoff.")
	_key(KEY_TAB)
	var hold: Vector3 = flight.body.position
	flight.fly(Vector3.LEFT,0.1)
	_need(flight.body.position == hold,"Pause changed position.")
	_key(KEY_TAB)
	for i in 300: flight.fly(Vector3.LEFT,1.0/60)
	for i in 120: flight.fly(Vector3.DOWN,1.0/60)
	_need(flight.body.position.x == -flight.LIMIT and flight.stop == 1,"Off-pad landing or boundary escape.")
	_key(KEY_R)
	for leg in 4:
		_key(KEY_P)
		for i in 900:
			flight.fly(Vector3.ZERO,1.0/60)
			if not flight.airborne: break
		_need(flight.stop == leg+2 and not flight.airborne,"Pilot missed pad %d." % leg)
	_need(flight.finished and flight.elapsed > 0,"No delivery confirmation.")
	_key(KEY_ESCAPE)
	await process_frame
	_need(scene.freight == null and root.get_camera_3d() == camera,"Camera or flight cleanup failed.")
	_need(scene.directory_button.has_focus() and scene.walker.position == start,"Walker or focus lost on landing.")
	_need(scene._guide_id=="arrival" and scene._guide_live and scene.guide_controls.is_visible_in_tree(),"Flight discarded the retained destination or failed to resume it.")
	_need(scene.note.text.ends_with("Unsaved draft.") and FileAccess.get_file_as_string(scene.NOTE) == "Atrium continuity fixture.","Flight changed the notebook.")
	_key(KEY_ENTER)
	scene.freight_entry.grab_focus()
	_key(KEY_ENTER)
	var newer = scene.freight
	_need(newer!=null and newer!=flight,"Ordinary second flight did not launch.")
	if newer!=null:
		# Flight context loss cannot steer the old model or reclaim a host camera.
		foreign.make_current()
		var held: Vector3=newer.body.position
		_key(KEY_P)
		_key(KEY_R)
		newer.fly(Vector3.UP,1.0)
		_need(root.get_camera_3d()==foreign and newer.body.position==held and not newer.assisted,"Foreign camera accepted flight controls.")
		_key(KEY_ESCAPE)
		_need(scene.freight==null and root.get_camera_3d()==foreign and scene.walker.position==start,"Foreign camera was overwritten on flight exit.")
		# Enter a new ordinary flight before the previous queued free; a
		# delayed leave from the previous instance cannot close this one.
		camera.make_current()
		scene.directory_button.grab_focus()
		_key(KEY_ENTER)
		scene.freight_entry.grab_focus()
		_key(KEY_ENTER)
		var latest=scene.freight
		newer.leave.emit()
		_need(latest!=null and scene.freight==latest and root.get_camera_3d()==latest.chase,"Stale leave closed a newer flight.")
		_key(KEY_ESCAPE)
		await process_frame
		_need(scene.freight==null and root.get_camera_3d()==camera and scene.walker.position==start,"Ordinary return after foreign test changed visitor.")
	foreign.queue_free()
	_need(scene.note.text.ends_with("Unsaved draft.") and FileAccess.get_file_as_string(scene.NOTE)=="Atrium continuity fixture.","Additional flight changed notebook.")
	_finish()

func _finish() -> void:
	for failure: String in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_ATRIUM_OK")
	quit(0 if failures.is_empty() else 1)
