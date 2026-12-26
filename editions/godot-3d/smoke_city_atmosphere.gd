extends SceneTree

const Atmosphere = preload("res://city_atmosphere.gd")
var failures: Array[String] = []

func check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)

func _initialize() -> void:
	call_deferred("_test")

func key(code: Key,shift:=false) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.shift_pressed=shift
	event.pressed = true
	root.push_input(event)
	event = InputEventKey.new()
	event.keycode = code
	event.shift_pressed=shift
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
	if "mist" in OS.get_cmdline_user_args():
		await _mist_tests(archive,camera,overview,base,controller)
		_finish()
		return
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
	_finish()

func _finish() -> void:
	for failure in failures: printerr(failure)
	print("GODOT_3D_CITY_ATMOSPHERE_OK" if failures.is_empty() else "CITY_ATMOSPHERE_FAILED")
	quit(0 if failures.is_empty() else 1)

func _fog_fields(env: Environment) -> Dictionary:
	var result: Dictionary={}
	for field in Atmosphere.FOG_FIELDS: result[field]=env.get(field)
	result.volumetric_fog_enabled=env.volumetric_fog_enabled
	return result

func _expect_mist(env: Environment,ambient: Color) -> bool:
	return env!=null and env.fog_enabled and env.fog_mode==Environment.FOG_MODE_DEPTH and is_equal_approx(env.fog_density,.28) and is_equal_approx(env.fog_depth_begin,8.0) and is_equal_approx(env.fog_depth_end,70.0) and is_equal_approx(env.fog_depth_curve,1.0) and env.fog_light_color.is_equal_approx(ambient.lerp(Color("#71858a"),.52)) and is_equal_approx(env.fog_light_energy,1.0) and is_zero_approx(env.fog_height_density) and is_zero_approx(env.fog_aerial_perspective) and is_zero_approx(env.fog_sky_affect) and is_zero_approx(env.fog_sun_scatter) and not env.volumetric_fog_enabled

func _mist_tests(archive: Node,camera: Camera3D,overview: Camera3D,base: Environment,controller: Node) -> void:
	var baseline:=_fog_fields(base)
	var baseline_background:=base.background_color
	var baseline_ambient:=base.ambient_light_color
	var baseline_energy:=base.ambient_light_energy
	check(not controller.mist() and not base.fog_enabled and camera.environment==null and not archive.mist_button.is_visible_in_tree(),"Default mist or indoor visibility changed.")
	archive.mist_button.pressed.emit()
	archive._toggle_city_mist()
	check(not controller.mist(),"Retained indoor button changed mist.")
	archive._visit("city")
	await process_frame
	await process_frame
	var initial: Transform3D=archive.walker.global_transform
	var original_registry: Dictionary=archive.city.registry.duplicate(true)
	var child_count: int=archive.city.get_child_count()
	check(archive.mist_button.is_visible_in_tree() and archive.mist_button.text=="Mist: off" and camera.environment==null,"Original clear City view or toggle changed.")
	archive.turn_reset.grab_focus()
	key(KEY_TAB)
	check(archive.mist_button.has_focus(),"Mist did not append after existing turn settings.")
	key(KEY_TAB)
	check(archive.archive_button.has_focus(),"Mist wrapped into old FOV chain instead of returning to HUD.")
	key(KEY_TAB,true)
	check(archive.mist_button.has_focus(),"Reverse HUD focus did not return to mist.")
	key(KEY_TAB,true)
	check(archive.turn_reset.has_focus(),"Reverse mist focus lost original turn setting.")
	key(KEY_TAB)
	key(KEY_ENTER)
	check(controller.mist() and archive.mist_button.text=="Mist: soft" and archive.mist_button.accessibility_name.contains("soft, on"),"Explicit keyboard mist action inaccessible.")
	check(_expect_mist(camera.environment,baseline_ambient),"Actual camera-local depth fog fields incorrect.")
	check(camera.environment!=base and camera.environment.background_color==baseline_background and camera.environment.ambient_light_color==baseline_ambient and is_equal_approx(camera.environment.ambient_light_energy,baseline_energy),"Mist-only changed original ambient settings.")
	check(_fog_fields(base)==baseline and archive.walker.global_transform==initial and archive.city.registry==original_registry and archive.city.get_child_count()==child_count,"Mist mutated world resource, geometry, visitor or registry.")
	# Retain active guide while exercising the same compact layouts.
	archive._open_city_map()
	archive._open_city_search()
	for c in "archive".length():
		for pressed in [true,false]:
			var event:=InputEventKey.new()
			event.unicode="archive".unicode_at(c)
			event.pressed=pressed
			root.push_input(event,true)
	await process_frame
	await process_frame
	archive.city_search.guide.grab_focus()
	key(KEY_ENTER)
	await process_frame
	check(archive._guide_id=="central.archive" and archive.guide_controls.visible and _expect_mist(camera.environment,baseline_ambient),"Guide return lost mist or actual guide.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		for item: Control in [archive.overview_button,archive.atmosphere_button,archive.warm_palette_button,archive.mist_button,archive.turn_reset,archive.guide_clear]:
			check(root.get_visible_rect().encloses(item.get_global_rect()),"Mist/old control clipped "+str(size)+": "+str(item.get_global_rect()))
	archive.guide_clear.grab_focus()
	key(KEY_ENTER)
	check(archive._guide_id.is_empty(),"Existing guide clear route regressed.")
	# Combine clock/Hotel without changing their original values. Turning off
	# mist alone restores every fog field and leaves other options active.
	controller.set_enabled(true)
	controller.set_warm(true)
	check(controller.refresh_hour(12.0), "Noon palette refresh failed.")
	var warm_ambient:=Color("#e0dfd0").lerp(Color("#e4c6a2"),.45)
	check(_expect_mist(camera.environment,warm_ambient) and is_equal_approx(camera.environment.ambient_light_energy,.82),"Mist changed Hotel/noon or fog tint.")
	archive.mist_button.grab_focus()
	key(KEY_ENTER)
	check(not controller.mist() and controller.enabled() and controller.warm() and camera.environment!=null and _fog_fields(camera.environment)==baseline,"Disabling only mist lost other settings or fog baseline.")
	key(KEY_ENTER)
	check(controller.mist() and camera.environment.fog_enabled,"Re-enable mist failed.")
	archive._open_directory()
	check(controller.mist() and not archive.mist_button.is_visible_in_tree() and camera.environment!=null and _fog_fields(camera.environment)==baseline,"Directory did not immediately suspend mist while preserving clock/Hotel.")
	archive.mist_button.pressed.emit()
	archive._toggle_city_mist()
	check(controller.mist() and _fog_fields(camera.environment)==baseline,"Hidden directory mist callback affected state.")
	key(KEY_ESCAPE)
	await process_frame
	check(archive.mist_button.is_visible_in_tree() and camera.environment.fog_enabled,"Directory return failed to resume.")
	archive.overview_button.grab_focus()
	key(KEY_ENTER)
	check(archive.city_overview.active() and not archive.mist_button.is_visible_in_tree() and camera.environment==null and overview.environment!=null and _fog_fields(overview.environment)==baseline,"Overhead retained mist or lost original light modes.")
	archive.mist_button.pressed.emit()
	check(controller.mist(),"Hidden overhead button changed mist.")
	key(KEY_ESCAPE)
	await process_frame
	check(camera.environment!=null and camera.environment.fog_enabled and overview.environment==null,"First-person return did not restore mist.")
	# Clear other options; install a pre-existing camera-specific environment
	# and prove relinquishing the mist restores the exact object.
	controller.set_mist(false)
	controller.set_warm(false)
	controller.set_enabled(false)
	var prior:=Environment.new()
	prior.fog_enabled=true
	prior.fog_density=.13
	var prior_fields:=_fog_fields(prior)
	camera.environment=prior
	archive.mist_button.grab_focus()
	key(KEY_ENTER)
	check(camera.environment!=prior and _expect_mist(camera.environment,baseline_ambient),"Mist failed to use a distinct owned camera copy.")
	archive._visit("atrium")
	await process_frame
	check(controller.mist() and camera.environment==prior and _fog_fields(prior)==prior_fields and not archive.mist_button.is_visible_in_tree(),"Indoor entry failed to restore exact prior camera environment.")
	archive._visit_city_approach(archive.City.COURTYARD_START)
	await process_frame
	await process_frame
	archive.warm_palette_button.grab_focus()
	key(KEY_TAB)
	check(archive.mist_button.has_focus() and not archive.overview_button.visible and camera.environment.fog_enabled,"Courtyard mist not reachable/resumed.")
	key(KEY_TAB)
	check(archive.archive_button.has_focus(),"Courtyard mist trapped forward focus.")
	key(KEY_TAB,true)
	check(archive.mist_button.has_focus(),"Courtyard reverse focus lost mist.")
	key(KEY_TAB,true)
	check(archive.warm_palette_button.has_focus(),"Courtyard reverse mist focus lost original palette.")
	archive.walker.position=Vector3(8,.9,100)
	archive._update_room()
	await process_frame
	check(camera.environment==prior and not archive.mist_button.is_visible_in_tree(),"Off-corridor position retained mist.")
	archive._visit("city")
	await process_frame
	var foreign:=Camera3D.new()
	var foreign_env:=Environment.new()
	foreign_env.fog_density=.17
	foreign.environment=foreign_env
	archive.add_child(foreign)
	foreign.make_current()
	await process_frame
	check(controller.mist() and foreign.environment==foreign_env and camera.environment==prior and not archive.mist_button.is_visible_in_tree(),"Foreign camera inherited mist or lost original environment.")
	archive.mist_button.pressed.emit()
	archive._toggle_city_mist()
	check(controller.mist(),"Foreign stale callback changed mist.")
	camera.make_current()
	foreign.queue_free()
	await process_frame
	check(_expect_mist(camera.environment,baseline_ambient),"Restored first-person failed to resume mist.")
	# Actual Dream and Retail scene entry/exit and flight remain independent.
	archive._visit_city_approach(archive.City.CURTAIN_START)
	var event:=InputEventKey.new()
	event.keycode=KEY_F
	event.physical_keycode=KEY_F
	event.pressed=true
	root.push_input(event,true)
	event.pressed=false
	root.push_input(event,true)
	archive._dream_enter(42)
	for i in 5: await physics_frame
	check(archive.dream.running and camera.environment==prior and not archive.mist_button.is_visible_in_tree(),"Actual Dream inherited outdoor mist or failed entry.")
	key(KEY_ESCAPE)
	await process_frame
	check(not archive.dream.running,"Dream return changed.")
	archive._open_directory()
	archive.expedition_entry.grab_focus()
	key(KEY_ENTER)
	for i in 5: await physics_frame
	check(archive.expedition.running and camera.environment==prior and not archive.mist_button.is_visible_in_tree(),"Actual Retail inherited mist or failed entry.")
	archive._open_directory()
	archive.expedition_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	check(not archive.expedition.running,"Retail return changed.")
	archive._visit("archive")
	archive._open_directory()
	archive.freight_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	check(archive.freight!=null and archive.freight.chase.environment!=null and archive.freight.chase.environment.fog_mode==Environment.FOG_MODE_EXPONENTIAL and is_equal_approx(archive.freight.chase.environment.fog_density,.012) and archive.freight.chase.environment.fog_light_color==Color("#948887") and camera.environment==prior and not archive.mist_button.is_visible_in_tree(),"Roofline inherited mist or failed entry.")
	archive.mist_button.pressed.emit()
	check(controller.mist(),"Hidden flight control changed mist.")
	key(KEY_ESCAPE)
	await process_frame
	check(archive.freight==null and archive.directory_button.has_focus(),"Roofline return changed.")
	archive._visit("city")
	await process_frame
	check(_expect_mist(camera.environment,baseline_ambient),"City return did not resume retained mist.")
	# Existing/foreign ownership never gets overwritten on late replacement.
	var external:=Environment.new()
	external.fog_density=.37
	camera.environment=external
	archive._open_directory()
	check(camera.environment==external and not controller.mist() and not controller.enabled() and not controller.warm(),"Late host override during modal transition was seized or mist retained.")
	key(KEY_ESCAPE)
	await process_frame
	check(camera.environment==external and not controller.refresh_hour(12.0),"Mist seized external environment again.")
	check(_fog_fields(base)==baseline and _fog_fields(prior)==prior_fields and base.background_color==baseline_background and base.ambient_light_color==baseline_ambient and is_equal_approx(base.ambient_light_energy,baseline_energy),"Baseline or caller resource mutated.")
	check(not FileAccess.file_exists("user://"+archive.city.SAVE) and not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists(archive.Traveler.CARD),"Mist wrote profile.")
	archive.queue_free()
	await process_frame
	await process_frame
	var reopened=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	check(not reopened.city_atmosphere.mist() and root.get_camera_3d().environment==null,"Mist persisted across restart.")
