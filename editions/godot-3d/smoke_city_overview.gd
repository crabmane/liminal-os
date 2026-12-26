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
	scene.directory_button.grab_focus()
	key(KEY_TAB)
	need(scene.overview_button.has_focus(), "Overview not keyboard accessible from directory button.")
	key(KEY_ENTER)
	need(overview.active(), "Explicit keyboard city view refused.")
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
	key(KEY_ENTER)
	need(overview.active(), "Cannot reopen using keyboard.")
	scene._open_directory()
	need(not overview.active() and scene.directory_panel.visible and root.get_camera_3d() == fp, "Directory opening retained mode.")
	root.size = Vector2i(960,600)
	scene._close_directory()
	await process_frame
	need(overview.toggle(), "Could not re-enter overview.")
	scene._visit("quarters")
	await process_frame
	await process_frame
	need(not overview.active() and root.get_camera_3d() == fp, "Indoor travel retained overhead mode.")
	need(not overview.toggle(), "Indoor re-entry accepted.")
	scene._visit("city")
	need(overview.toggle(), "Could not reopen in city.")
	var unrelated := Camera3D.new()
	scene.add_child(unrelated)
	unrelated.make_current()
	await process_frame
	await process_frame
	need(not overview.active() and root.get_camera_3d() == unrelated, "Overview seized another camera.")
	fp.make_current()
	need(overview.toggle(), "Could not reopen after host restored first-person.")
	scene._open_snapshot()
	need(not overview.active() and root.get_camera_3d() == fp and scene.observer_request == null, "Opening CORE retained overhead or requested network.")
	need(not FileAccess.file_exists("user://" + scene.city.SAVE) and not FileAccess.file_exists(scene.NOTE), "Camera wrote profile.")
	for error in failures: printerr(error)
	if failures.is_empty(): print("GODOT_3D_CITY_OVERVIEW_OK")
	quit(0 if failures.is_empty() else 1)
