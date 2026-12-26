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
	var fp: Camera3D = root.get_camera_3d()
	var original_camera_pose := fp.transform
	var default_fov := fp.fov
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
	scene.walker.position = scene.city.kiosks["archive"] + Vector3(0,0.9,1)
	scene.walker.rotate_y(0.3)
	var visitor_pose: Transform3D = scene.walker.global_transform
	var initial_seed: int = scene.city.seed
	need(scene.fov_controls.visible and scene.fov_label.text == "FOV 75°", "City FOV not available or default changed.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		for control: Control in [scene.fov_label,scene.fov_narrow,scene.fov_widen,scene.fov_reset]:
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
	key(KEY_ENTER)
	need(overview.active(), "Cannot reopen using keyboard.")
	scene._open_directory()
	need(not overview.active() and scene.directory_panel.visible and root.get_camera_3d() == fp, "Directory opening retained mode.")
	need(not scene.fov_controls.visible and not scene._set_first_person_fov(60) and fp.fov == 85.0, "Directory allowed hidden FOV changes.")
	root.size = Vector2i(960,600)
	scene._close_directory()
	await process_frame
	need(overview.toggle(), "Could not re-enter overview.")
	scene._visit("quarters")
	await process_frame
	await process_frame
	need(not overview.active() and root.get_camera_3d() == fp, "Indoor travel retained overhead mode.")
	need(fp.fov == 85.0 and not scene.fov_controls.visible, "Travel lost session first-person FOV or exposed hidden control.")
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
	fp.make_current()
	need(overview.toggle(), "Could not reopen after host restored first-person.")
	scene._open_snapshot()
	need(not overview.active() and root.get_camera_3d() == fp and scene.observer_request == null, "Opening CORE retained overhead or requested network.")
	need(not FileAccess.file_exists("user://" + scene.city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists("user://traveler-v1.json"), "Camera wrote profile or traveler.")
	scene.queue_free()
	await process_frame
	await process_frame
	var reopened = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(reopened)
	await process_frame
	need(root.get_camera_3d().fov == default_fov and not reopened.fov_controls.visible, "Session FOV persisted to a new scene.")
	reopened.queue_free()
	await process_frame
	for error in failures: printerr(error)
	if failures.is_empty(): print("GODOT_3D_CITY_OVERVIEW_OK")
	quit(0 if failures.is_empty() else 1)
