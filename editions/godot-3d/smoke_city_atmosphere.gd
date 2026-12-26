extends SceneTree

const Atmosphere = preload("res://city_atmosphere.gd")
var failures: Array[String] = []

func check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)

func _initialize() -> void:
	call_deferred("_test")

func key(code: Key) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.pressed = true
	root.push_input(event)
	event = InputEventKey.new()
	event.keycode = code
	root.push_input(event)

func _test() -> void:
	var archive: Node = load("res://archive.tscn").instantiate()
	root.add_child(archive)
	await process_frame
	var camera: Camera3D = archive.walker.get_child(1)
	var overview: Camera3D = archive.city_overview.get_node("CentralOverviewCamera")
	var world: WorldEnvironment
	for child in archive.get_children():
		if child is WorldEnvironment: world = child
	var base := world.environment
	var baseline := base.background_color
	var ambient := base.ambient_light_color
	var energy := base.ambient_light_energy
	var controller: Node = archive.city_atmosphere
	check(not controller.bind(archive.walker,camera,overview,base),"duplicate binding refused")
	check(not archive.atmosphere_button.visible,"indoor button hidden")
	check(not controller.enabled() and not controller.warm() and camera.environment == null,"opt-in initially off")
	archive._visit("city")
	await process_frame
	await process_frame
	archive.directory_button.grab_focus()
	key(KEY_TAB)
	check(archive.overview_button.has_focus(),"old overview keyboard route retained")
	key(KEY_TAB)
	check(archive.atmosphere_button.has_focus(),"actual atmosphere keyboard route")
	key(KEY_ENTER)
	check(controller.enabled(),"explicit toggle enabled")
	key(KEY_TAB)
	check(archive.warm_palette_button.has_focus(),"hotel palette keyboard reachable")
	key(KEY_ENTER)
	check(controller.warm() and controller.enabled(),"explicit warm preference preserves clock option")
	check(controller.refresh_hour(12.0),"warm noon exterior")
	check(camera.environment.background_color.is_equal_approx(Color("#899a9e").lerp(Color("#777067"),0.20)) and camera.environment.ambient_light_color.is_equal_approx(Color("#e0dfd0").lerp(Color("#e4c6a2"),0.45)) and is_equal_approx(camera.environment.ambient_light_energy,0.82),"warm colors on actual camera, same noon energy")
	controller.set_enabled(false)
	check(controller.refresh_hour(12.0) and camera.environment.ambient_light_color.is_equal_approx(ambient.lerp(Color("#e4c6a2"),0.45)) and is_equal_approx(camera.environment.ambient_light_energy,energy),"independent warm mode keeps baseline energy")
	key(KEY_ENTER)
	check(not controller.warm() and camera.environment == null,"keyboard restores baseline when clock off")
	controller.set_enabled(true)
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(archive.atmosphere_button.get_global_rect()),"button fits viewport")
		check(root.get_visible_rect().encloses(archive.warm_palette_button.get_global_rect()),"warm palette fits viewport")
	root.size = Vector2i(960,600)
	check(controller.refresh_hour(0.0),"midnight exterior")
	check(camera.environment != null and camera.environment.background_color == Color("#171c26"),"actual camera midnight palette")
	check(controller.refresh_hour(12.0),"noon exterior")
	check(camera.environment.background_color == Color("#899a9e") and is_equal_approx(camera.environment.ambient_light_energy,0.82),"actual camera noon palette")
	check(controller.refresh_hour(3.0) and is_equal_approx(camera.environment.ambient_light_energy,0.56),"continuous dawn interpolation")
	check(base.background_color == baseline and base.ambient_light_color == ambient and base.ambient_light_energy == energy,"world resource never mutated")
	check(not controller.refresh_hour(24.0) and camera.environment == null,"invalid hour fails closed")
	check(controller.refresh_local_time(),"real local wall clock")
	var now := Time.get_datetime_dict_from_system(false)
	var expected := Atmosphere.palette(float(now.hour)+float(now.minute)/60.0+float(now.second)/3600.0)
	check(camera.environment.background_color.is_equal_approx(expected.background) or absf(camera.environment.ambient_light_energy-expected.energy)<0.0001,"matches local clock within second")
	controller.set_warm(true)
	archive.city_overview.set_overview(true)
	check(controller.refresh_hour(12.0) and camera.environment == null and overview.environment != null and overview.environment.background_color.is_equal_approx(Color("#899a9e").lerp(Color("#777067"),0.20)),"warm actual overview applies and first person restores")
	archive.city_overview.set_overview(false)
	check(controller.refresh_hour(18.0) and overview.environment == null and camera.environment != null,"actual first person restores")
	archive.walker.position = Vector3(0,0.9,111)
	archive._update_room()
	check(controller.refresh_hour(6.0),"courtyard outdoor")
	await process_frame
	await process_frame
	archive.directory_button.grab_focus()
	key(KEY_TAB)
	check(archive.atmosphere_button.has_focus() and not archive.overview_button.visible,"courtyard keyboard toggle available without overview")
	await process_frame
	check(archive.atmosphere_button.has_focus(),"courtyard toggle focus retained")
	archive.walker.position = Vector3(8,0.9,100)
	check(not controller.refresh_hour(6.0) and camera.environment == null,"outside physical corridor fails closed")
	archive.walker.position = Vector3(0,0.9,3.2)
	archive._update_room()
	check(not controller.refresh_hour(12.0) and camera.environment == null and controller.warm(),"indoor original lighting restored, preference session retained")
	await process_frame
	await process_frame
	check(not archive.warm_palette_button.visible,"indoor palette button hidden")
	controller.set_warm(false)
	archive.walker.position = Vector3(0,0.9,80)
	var existing := Environment.new()
	camera.environment = existing
	check(controller.refresh_hour(12.0),"explicit outdoor view")
	controller.set_enabled(false)
	check(camera.environment == existing and not controller.enabled(),"disable restores pre-existing camera environment")
	controller.set_enabled(true)
	controller.set_warm(true)
	var external := Environment.new()
	camera.environment = external
	check(not controller.refresh_hour(12.0) and not controller.enabled() and not controller.warm() and camera.environment == external,"external camera ownership respected")
	check(not controller.refresh_hour(12.0) and camera.environment == external,"no subsequent seizure")
	check(base.background_color == baseline and base.ambient_light_energy == energy,"indoor baseline unchanged")
	check(not FileAccess.file_exists("user://" + archive.city.SAVE) and not FileAccess.file_exists(archive.NOTE),"no profile writes")
	for failure in failures: printerr(failure)
	print("GODOT_3D_CITY_ATMOSPHERE_OK" if failures.is_empty() else "CITY_ATMOSPHERE_FAILED")
	quit(0 if failures.is_empty() else 1)
