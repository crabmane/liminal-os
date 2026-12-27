extends SceneTree
const Overview = preload("res://city_overview.gd")
var failures: Array[String] = []

func need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func _initialize() -> void:
	call_deferred("_test")

func _test() -> void:
	root.size = Vector2i(960,600)
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await process_frame
	await physics_frame
	if "turn-controls" in OS.get_cmdline_user_args():
		await _turn_tests(scene)
		_finish()
		return
	var fp: Camera3D = root.get_camera_3d()
	var original_camera_pose := fp.transform
	var default_fov := fp.fov
	var default_msaa := root.msaa_3d
	var original_2d_msaa := root.msaa_2d
	var original_low_power := OS.low_processor_usage_mode
	need(default_msaa == Viewport.MSAA_DISABLED and not scene.quality_controls.visible and not scene._set_city_msaa(Viewport.MSAA_2X), "Original off default or indoor guard changed.")
	need(default_fov == 75.0 and not scene.fov_controls.visible and not scene._set_first_person_fov(80), "First-person default or indoor guard changed.")
	var overview = scene.city_overview
	need(not overview.bind(scene.walker, fp), "Duplicate binding accepted.")
	need(root.get_camera_3d() == fp and not overview.active(), "Default view changed.")
	need(not overview.set_overview(true) and not scene.overview_button.visible, "Indoor view accepted or button visible.")
	# Arrival through existing real directory pathway, not a fabricated city.
	scene._visit("city")
	await process_frame
	await process_frame
	need(scene.active_room == "city" and overview.available(), "Actual city arrival not available.")
	var detail := scene.city.get_node("FacadeDetail") as Node3D
	need(detail != null and detail.is_visible_in_tree() and detail.get_child_count()==2, "Original modular facade details absent from actual mounted Central.")
	need(scene.city.preview_decor("minimal") and not detail.is_visible_in_tree(), "Minimal preview did not hide extra facade geometry.")
	need(scene.city.preview_decor("original") and detail.is_visible_in_tree(), "Original preview did not restore extra facade geometry.")
	scene.walker.position = scene.city.kiosks["archive"] + Vector3(0,0.9,1)
	scene.walker.rotate_y(0.3)
	var visitor_pose: Transform3D = scene.walker.global_transform
	var initial_seed: int = scene.city.seed
	need(scene.fov_controls.visible and scene.fov_label.text == "FOV 75°", "City FOV not available or default changed.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		for control: Control in [scene.fov_label,scene.fov_narrow,scene.fov_widen,scene.fov_reset,scene.quality_label,scene.quality_off,scene.quality_2x,scene.quality_4x,scene.quality_reset]:
			need(root.get_visible_rect().encloses(control.get_global_rect()), "FOV control clipped at " + str(size))
	root.size = Vector2i(960,600)
	await process_frame
	scene.warm_palette_button.grab_focus()
	key(KEY_TAB)
	need(scene.fov_narrow.has_focus(), "Narrow FOV not keyboard reachable after palette.")
	key(KEY_ENTER)
	need(fp.fov == 70.0 and scene.fov_label.text == "FOV 70°", "Narrow FOV keyboard action did not change real camera.")
	key(KEY_TAB)
	need(scene.fov_widen.has_focus(), "Widen FOV not keyboard reachable.")
	key(KEY_ENTER)
	key(KEY_ENTER)
	need(fp.fov == 80.0, "Widen FOV keyboard action did not change real camera.")
	key(KEY_TAB)
	need(scene.fov_reset.has_focus(), "FOV reset not keyboard reachable.")
	key(KEY_ENTER)
	need(fp.fov == default_fov, "FOV reset failed to restore original default.")
	need(scene.quality_controls.visible and scene.quality_label.text == "3D AA: Off", "Quality controls not available in Central with original Off setting.")
	key(KEY_TAB)
	need(scene.quality_off.has_focus(), "AA Off not keyboard reachable after FOV reset.")
	key(KEY_ENTER)
	need(root.msaa_3d == Viewport.MSAA_DISABLED, "AA Off changed default.")
	key(KEY_TAB)
	need(scene.quality_2x.has_focus(), "2x AA not keyboard reachable.")
	key(KEY_ENTER)
	need(root.msaa_3d == Viewport.MSAA_2X and scene.quality_label.text == "3D AA: 2x", "2x viewport setting not selected.")
	key(KEY_TAB)
	need(scene.quality_4x.has_focus(), "4x AA not keyboard reachable.")
	key(KEY_ENTER)
	need(root.msaa_3d == Viewport.MSAA_4X and scene.quality_label.text == "3D AA: 4x", "4x viewport setting not selected.")
	key(KEY_TAB)
	need(scene.quality_reset.has_focus(), "AA reset not keyboard reachable.")
	key(KEY_ENTER)
	need(root.msaa_3d == default_msaa and scene.quality_label.text == "3D AA: Off", "AA reset failed to restore initial mode.")
	for invalid: Variant in [-1,Viewport.MSAA_8X,99,1.0,1.000001,"1",true,null,INF,NAN]:
		need(not scene._set_city_msaa(invalid) and root.msaa_3d == default_msaa, "Invalid AA selection changed viewport: " + str(invalid))
	need(scene._set_city_msaa(Viewport.MSAA_4X), "Explicit 4x AA selection failed.")
	need(root.msaa_2d == original_2d_msaa and OS.low_processor_usage_mode == original_low_power, "AA altered 2D or low-power settings.")
	need(scene._set_first_person_fov(60), "Minimum FOV refused.")
	scene.fov_narrow.pressed.emit()
	need(fp.fov == 60.0, "FOV went below minimum.")
	need(scene._set_first_person_fov(90), "Maximum FOV refused.")
	scene.fov_widen.pressed.emit()
	need(fp.fov == 90.0, "FOV exceeded maximum.")
	for invalid: Variant in [59,91,77,75.000009,74.999991,60.000001,89.999999,"75",true,null,INF,NAN]:
		need(not scene._set_first_person_fov(invalid) and fp.fov == 90.0, "Invalid FOV altered camera: " + str(invalid))
	need(scene._set_first_person_fov(85), "Valid session FOV refused.")
	scene.directory_button.grab_focus()
	key(KEY_TAB)
	need(scene.overview_button.has_focus(), "Overview not keyboard accessible from directory button.")
	key(KEY_ENTER)
	need(overview.active(), "Explicit keyboard city view refused.")
	need(not scene.fov_controls.visible and not scene._set_first_person_fov(60) and fp.fov == 85.0, "Overview permitted hidden first-person FOV adjustment.")
	need(not scene.quality_controls.visible and not scene._set_city_msaa(Viewport.MSAA_DISABLED) and root.msaa_3d == Viewport.MSAA_4X, "Overview changed retained AA setting or accepted hidden control.")
	scene._move(Vector3.FORWARD)
	key(KEY_F)
	need(not scene.panel.visible, "Spatial F opened archive while overview active.")
	var camera: Camera3D = root.get_camera_3d()
	need(camera != fp and camera.projection == Camera3D.PROJECTION_ORTHOGONAL and overview.active(), "Actual orthographic Camera3D not current.")
	need(camera.global_position.is_equal_approx(Overview.CENTER) and (-camera.global_basis.z).is_equal_approx(Vector3.DOWN), "Camera not centered and facing plaza.")
	# Validate actual camera projection for fixed plaza corners and real kiosks.
	for size in [Vector2i(960,600), Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		var bounds := root.get_visible_rect()
		need(bounds.encloses(scene.overview_button.get_global_rect()), "Overview return button clipped at " + str(size) + " " + str(scene.overview_button.get_global_rect()) + " " + str(bounds))
		for x in [-18.0,18.0]:
			for z in [47.0,87.0]:
				need(bounds.has_point(camera.unproject_position(Vector3(x,0,z))), "Plaza corner clipped at " + str(size))
		for route in scene.city.ROUTES:
			var center: Vector3 = scene.city.kiosks[route]
			need(bounds.has_point(camera.unproject_position(center)), "Real kiosk clipped: " + route)
	need(scene.walker.global_transform == visitor_pose and fp.transform == original_camera_pose and scene.city.seed == initial_seed, "Viewing mutated visitor/camera/layout.")
	key(KEY_ESCAPE)
	need(not overview.active() and root.get_camera_3d() == fp and scene.overview_button.has_focus(), "Escape did not return and restore focus.")
	await process_frame
	need(scene.fov_controls.visible and fp.fov == 85.0, "Escape did not restore selected first-person FOV and controls.")
	need(scene.quality_controls.visible and root.msaa_3d == Viewport.MSAA_4X, "Escape lost selected AA mode.")
	key(KEY_ENTER)
	need(overview.active(), "Cannot reopen using keyboard.")
	scene._open_directory()
	need(not overview.active() and scene.directory_panel.visible and root.get_camera_3d() == fp, "Directory opening retained mode.")
	need(not scene.fov_controls.visible and not scene._set_first_person_fov(60) and fp.fov == 85.0, "Directory allowed hidden FOV changes.")
	scene.quality_reset.pressed.emit()
	need(not scene.quality_controls.visible and not scene._set_city_msaa(Viewport.MSAA_DISABLED) and root.msaa_3d == Viewport.MSAA_4X, "Directory accepted hidden AA changes.")
	root.size = Vector2i(960,600)
	scene._close_directory()
	await process_frame
	need(overview.toggle(), "Could not re-enter overview.")
	scene._visit("quarters")
	await process_frame
	await process_frame
	need(not overview.active() and root.get_camera_3d() == fp, "Indoor travel retained overhead mode.")
	need(fp.fov == 85.0 and not scene.fov_controls.visible, "Travel lost session first-person FOV or exposed hidden control.")
	need(root.msaa_3d == Viewport.MSAA_4X and not scene.quality_controls.visible, "Travel lost session AA mode or exposed hidden control.")
	need(not overview.toggle(), "Indoor re-entry accepted.")
	scene._visit("city")
	need(overview.toggle(), "Could not reopen in city.")
	var unrelated := Camera3D.new()
	scene.add_child(unrelated)
	unrelated.make_current()
	await process_frame
	await process_frame
	need(not overview.active() and root.get_camera_3d() == unrelated, "Overview seized another camera.")
	need(not scene.fov_controls.visible and not scene._set_first_person_fov(60) and unrelated.fov == default_fov and fp.fov == 85.0, "Unrelated camera affected by FOV control.")
	need(not scene.quality_controls.visible and not scene._set_city_msaa(Viewport.MSAA_DISABLED) and root.msaa_3d == Viewport.MSAA_4X, "Foreign camera permitted AA change.")
	fp.make_current()
	need(overview.toggle(), "Could not reopen after host restored first-person.")
	scene._open_snapshot()
	need(not overview.active() and root.get_camera_3d() == fp and scene.observer_request == null, "Opening CORE retained overhead or requested network.")
	need(not FileAccess.file_exists("user://" + scene.city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists("user://traveler-v1.json"), "Camera wrote profile or traveler.")
	scene.queue_free()
	await process_frame
	await process_frame
	need(root.msaa_3d == default_msaa, "Scene exit did not restore prior viewport AA setting.")
	var reopened = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(reopened)
	await process_frame
	need(root.get_camera_3d().fov == default_fov and not reopened.fov_controls.visible, "Session FOV persisted to a new scene.")
	need(root.msaa_3d == default_msaa and not reopened.quality_controls.visible, "Session AA persisted to a new scene.")
	reopened._visit("city")
	await process_frame
	await process_frame
	need(reopened._set_city_msaa(Viewport.MSAA_2X), "New scene AA selection failed.")
	root.msaa_3d = Viewport.MSAA_4X
	await process_frame
	reopened.queue_free()
	await process_frame
	need(root.msaa_3d == Viewport.MSAA_4X, "Scene exit overwrote independent viewport change.")
	root.msaa_3d = default_msaa
	_finish()

func _finish() -> void:
	for error in failures: printerr(error)
	if failures.is_empty(): print("GODOT_3D_CITY_OVERVIEW_OK")
	quit(0 if failures.is_empty() else 1)

# Use the actual Input singleton with physical key events. Freeze automatic
# physics only for the exact controlled integration ticks below, so the
# tested angle is the production _physics_process rate times known delta.
func _held(code: Key,pressed: bool) -> void:
	var event:=InputEventKey.new()
	event.keycode=code
	event.physical_keycode=code
	event.pressed=pressed
	Input.parse_input_event(event)
	Input.flush_buffered_events()
	need(Input.is_physical_key_pressed(code)==pressed,"Physical Q/E state was not delivered.")

func _measure_turn(scene: Node,code: Key,rate: float,delta: float) -> void:
	var before: Transform3D=scene.walker.global_transform
	var yaw: float=scene.walker.rotation.y
	_held(code,true)
	scene._physics_process(delta)
	_held(code,false)
	var expected:=rate*delta*(1.0 if code==KEY_Q else -1.0)
	need(absf(angle_difference(yaw,scene.walker.rotation.y)-expected)<.0001,"Real keyboard yaw differs: expected %s, got %s"%[expected,angle_difference(yaw,scene.walker.rotation.y)])
	need(scene.walker.global_position.is_equal_approx(before.origin),"Turning alone changed visitor translation.")

func _turn_tests(scene: Node) -> void:
	var fp: Camera3D=root.get_camera_3d()
	var before_camera:=fp.transform
	var before_fov:=fp.fov
	var before_aa:=root.msaa_3d
	scene.set_physics_process(false)
	need(scene._turn_mode==0 and not scene.turn_cycle.is_visible_in_tree() and not scene._set_turn_mode(1),"Indoor control visible or original default changed.")
	_measure_turn(scene,KEY_Q,1.8,.125)
	_measure_turn(scene,KEY_E,1.8,.125)
	scene._visit("city")
	await process_frame
	await process_frame
	need(scene.turn_cycle.is_visible_in_tree() and scene.turn_cycle.text=="Q/E: Normal","Central Q/E control/default unavailable.")
	# Existing FOV and AA links precede the optional turn controls.
	scene.quality_reset.grab_focus()
	key(KEY_TAB)
	need(scene.turn_cycle.has_focus(),"Cycle did not follow AA Reset in keyboard order.")
	key(KEY_ENTER)
	need(scene._turn_mode==1 and scene.turn_cycle.text=="Q/E: Slow" and scene.turn_cycle.accessibility_name.contains("52 degrees"),"Slow mode not selected or accessible.")
	_measure_turn(scene,KEY_Q,.9,.125)
	_measure_turn(scene,KEY_E,.9,.25)
	key(KEY_ENTER)
	need(scene._turn_mode==2 and scene.turn_cycle.text=="Q/E: Precision" and scene.turn_cycle.accessibility_name.contains("26 degrees"),"Precision mode not selected or accessible.")
	_measure_turn(scene,KEY_Q,.45,.25)
	_measure_turn(scene,KEY_E,.45,.125)
	var yaw: float=scene.walker.rotation.y
	_held(KEY_Q,true)
	_held(KEY_E,true)
	scene._physics_process(.125)
	_held(KEY_Q,false)
	_held(KEY_E,false)
	scene._physics_process(.125)
	need(is_equal_approx(yaw,scene.walker.rotation.y),"Opposing/released keys added rotation.")
	key(KEY_ENTER)
	need(scene._turn_mode==0 and scene.turn_cycle.text=="Q/E: Normal","Cycle did not return to original speed.")
	_measure_turn(scene,KEY_Q,1.8,.125)
	key(KEY_ENTER)
	key(KEY_TAB)
	need(scene.turn_reset.has_focus(),"Reset turn not keyboard reachable after cycle.")
	key(KEY_ENTER)
	need(scene._turn_mode==0,"Explicit reset failed.")
	for invalid: Variant in [-1,3,99,1.0,0.5,"1",true,null,INF,NAN]:
		need(not scene._set_turn_mode(invalid) and scene._turn_mode==0,"Invalid turn mode accepted: "+str(invalid))
	need(scene._set_turn_mode(2),"Explicit precision mode refused.")
	# Keep the existing guide active when measuring both compact forms.
	scene._open_city_map()
	scene._open_city_search()
	for c in "archive".length():
		for down in [true,false]:
			var event:=InputEventKey.new()
			event.unicode="archive".unicode_at(c)
			event.pressed=down
			root.push_input(event,true)
	await process_frame
	await process_frame
	scene.city_search.guide.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(scene._guide_id=="central.archive" and scene.guide_controls.visible,"Existing actual destination guide not retained.")
	for dimensions: Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=dimensions
		await process_frame
		await process_frame
		for control: Control in [scene.quality_label,scene.quality_reset,scene.turn_cycle,scene.turn_reset,scene.guide_clear]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Turn/guide control clipped at "+str(dimensions)+" "+str(control.get_global_rect()))
	scene.directory_button.grab_focus()
	key(KEY_TAB)
	key(KEY_ENTER)
	await process_frame
	need(scene._guide_id.is_empty(),"Clear guide focus order regressed.")
	# Overview/modal controls cannot change selection, and held Q/E cannot
	# rotate the visitor while those pre-existing modal owners are active.
	scene.overview_button.grab_focus()
	key(KEY_ENTER)
	need(scene.city_overview.active(),"Overview did not open.")
	scene.turn_cycle.pressed.emit()
	scene.turn_reset.pressed.emit()
	need(not scene._set_turn_mode(0) and scene._turn_mode==2 and not scene.turn_cycle.is_visible_in_tree(),"Overview accepted retained turn changes.")
	_measure_turn(scene,KEY_Q,0,.125)
	key(KEY_ESCAPE)
	await process_frame
	need(scene.turn_cycle.is_visible_in_tree() and scene._turn_mode==2,"Leaving overview lost actual turn selection.")
	scene._open_directory()
	scene.turn_reset.pressed.emit()
	need(not scene._set_turn_mode(0) and scene._turn_mode==2,"Directory accepted hidden turn change.")
	_measure_turn(scene,KEY_E,0,.125)
	key(KEY_ESCAPE)
	await process_frame
	# Compare the actual same first-person visitor in the ordinary mall.
	scene._visit("atrium")
	await process_frame
	need(not scene.turn_cycle.is_visible_in_tree() and scene._turn_mode==2,"Indoor travel lost session selection or showed Central control.")
	_measure_turn(scene,KEY_Q,.45,.125)
	scene._visit("city")
	await process_frame
	var foreign:=Camera3D.new()
	scene.add_child(foreign)
	foreign.make_current()
	await process_frame
	scene.turn_cycle.pressed.emit()
	need(not scene._set_turn_mode(0) and scene._turn_mode==2 and foreign.is_current(),"Foreign camera accepted turn change or lost ownership.")
	_measure_turn(scene,KEY_E,0,.125)
	fp.make_current()
	foreign.queue_free()
	await process_frame
	need(scene.turn_cycle.is_visible_in_tree() and scene._turn_mode==2,"First-person restoration lost selection.")
	# The same first-person rate remains useful in existing optional
	# generated scenes. Their entry/exit, geometry, and no-write behavior are unchanged.
	scene._visit_city_approach(scene.City.CURTAIN_START)
	key(KEY_F)
	scene._dream_enter(42)
	for i in 5: await physics_frame
	need(scene.dream.running and not scene.turn_cycle.is_visible_in_tree(),"Dream entry exposed Central settings or failed.")
	_measure_turn(scene,KEY_Q,.45,.125)
	key(KEY_ESCAPE)
	await process_frame
	need(not scene.dream.running,"Dream ordinary return failed.")
	scene._open_directory()
	scene.expedition_entry.grab_focus()
	key(KEY_ENTER)
	for i in 5: await physics_frame
	need(scene.expedition.running and not scene.turn_cycle.is_visible_in_tree(),"Retail expedition entry exposed settings or failed.")
	_measure_turn(scene,KEY_E,.45,.125)
	scene._open_directory()
	scene.expedition_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(not scene.expedition.running,"Retail ordinary return failed.")
	scene._visit("archive")
	scene._open_directory()
	scene.freight_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(scene.freight!=null,"Roofline flight failed to start.")
	scene.turn_cycle.pressed.emit()
	scene.turn_reset.pressed.emit()
	need(not scene._set_turn_mode(0) and scene._turn_mode==2,"Flight accepted hidden turn change.")
	_measure_turn(scene,KEY_Q,0,.125)
	key(KEY_ESCAPE)
	await process_frame
	need(scene.freight==null and scene.directory_button.has_focus(),"Flight return lost old focus.")
	scene._visit("city")
	await process_frame
	need(scene._turn_mode==2 and scene.turn_cycle.is_visible_in_tree() and fp.transform==before_camera and fp.fov==before_fov and root.msaa_3d==before_aa,"Turn preference altered FOV, AA, camera offset or failed retention.")
	need(not FileAccess.file_exists("user://"+scene.city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Turn preference wrote profile.")
	scene.queue_free()
	await process_frame
	await process_frame
	var reopened=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	reopened.set_physics_process(false)
	need(reopened._turn_mode==0 and not reopened.turn_cycle.is_visible_in_tree(),"Session turn preference persisted through scene restart.")
	_measure_turn(reopened,KEY_Q,1.8,.125)
