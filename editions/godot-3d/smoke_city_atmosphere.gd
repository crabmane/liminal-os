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
	event.physical_keycode=code
	event.shift_pressed=shift
	event.pressed = true
	root.push_input(event)
	event = InputEventKey.new()
	event.keycode = code
	event.physical_keycode=code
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
	if "atrium-terrazzo-fallback" in OS.get_cmdline_user_args():
		await _atrium_terrazzo_fallback_tests(archive)
		_finish()
		return
	if "graphics-profile" in OS.get_cmdline_user_args():
		await _graphics_profile_tests(archive,camera,base)
		_finish()
		return
	if "curtain-high" in OS.get_cmdline_user_args():
		await _curtain_high_tests(archive,camera,base)
		_finish()
		return
	if "curtain-high-pin" in OS.get_cmdline_user_args():
		await _curtain_high_pin_tests(archive)
		_finish()
		return
	if "central-high" in OS.get_cmdline_user_args():
		await _central_high_tests(archive,camera,base)
		_finish()
		return
	if "transit-high" in OS.get_cmdline_user_args():
		await _transit_high_tests(archive,camera,base)
		_finish()
		return
	if "transit-detail" in OS.get_cmdline_user_args():
		await _transit_detail_tests(archive,camera,base)
		_finish()
		return
	if "atrium-surfaces" in OS.get_cmdline_user_args():
		await _atrium_surface_tests(archive,camera,base)
		_finish()
		return
	if "atrium-light" in OS.get_cmdline_user_args():
		await _atrium_light_tests(archive,camera,base)
		_finish()
		return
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

## Actual original scene objects, not mock geometry. Resource identity and
## transforms must remain unchanged while the optional light-only group exists.
func _atrium_originals(atrium: Node) -> Dictionary:
	var result: Dictionary={}
	for node: Node3D in atrium.find_children("*","Node3D",true,false):
		if node.name=="AtriumAccentLights" or (node.get_parent()!=null and node.get_parent().name=="AtriumAccentLights"): continue
		var entry: Array=[node.transform,node.visible,node.get_parent().get_instance_id()]
		if node is MeshInstance3D: entry.append_array([node.mesh,node.material_override])
		if node is CollisionShape3D: entry.append_array([node.shape,node.disabled])
		if node is Light3D: entry.append_array([node.light_color,node.light_energy,node.shadow_enabled])
		result[node.get_instance_id()]=entry
	return result

func _light_group_ok(archive: Node,group: Node3D,shadows: bool,shown: bool) -> bool:
	if group==null or group.get_parent()!=archive.atrium or group.get_child_count()!=2 or group.is_visible_in_tree()!=shown: return false
	for index in range(2):
		var light:=group.get_child(index) as SpotLight3D
		if light==null or light.get_child_count()!=0 or light.is_visible_in_tree()!=shown or light.shadow_enabled!=shadows: return false
		if not light.position.is_equal_approx(archive.Atrium.LIGHT_POINTS[index]) or not (-light.global_basis.z).is_equal_approx(Vector3.DOWN) or light.light_color!=archive.Atrium.LIGHT_TINT: return false
		if not is_equal_approx(light.light_energy,1.1) or not is_equal_approx(light.light_specular,.35) or not is_equal_approx(light.spot_range,6.2) or not is_equal_approx(light.spot_angle,45.0) or not is_equal_approx(light.spot_attenuation,1.0) or not is_equal_approx(light.spot_angle_attenuation,1.5) or not is_equal_approx(light.shadow_opacity,.75): return false
		# Conservative cone radius even if one treats range as axial; both
		# fixed cones remain inside the existing 18 x 22 m concourse footprint.
		var radius:=light.spot_range*tan(deg_to_rad(light.spot_angle))
		if not (absf(light.position.x)+radius<9.0 and light.position.z-radius>5.0 and light.position.z+radius<27.0): return false
		var fixture_found:=false
		for child in archive.atrium.get_children():
			if child is MeshInstance3D and child.mesh is BoxMesh and child.position.is_equal_approx(Vector3(0,4.78,light.position.z)) and child.mesh.size.is_equal_approx(Vector3(3.2,.12,.28)):
				fixture_found=true
		if not fixture_found or not (light.position.y<4.72 and light.position.y>4.0): return false
	return true

func _atrium_light_tests(archive: Node,camera: Camera3D,base: Environment) -> void:
	var originals:=_atrium_originals(archive.atrium)
	var original_fov:=camera.fov
	var original_aa:=root.msaa_3d
	var original_background:=base.background_color
	var original_ambient:=base.ambient_light_color
	var original_energy:=base.ambient_light_energy
	var prior:=Environment.new()
	prior.background_color=Color("#243038")
	camera.environment=prior
	check(archive._atrium_light_mode==0 and archive.atrium._accent_lights==null and not archive.atrium_light_controls.is_visible_in_tree(),"Original Archive allocated or exposed extra Atrium lights.")
	archive.atrium_light_cycle.pressed.emit()
	check(not archive._set_atrium_light_mode(1) and archive.atrium._accent_lights==null,"Indoor Archive accepted hidden light control.")
	archive._open_directory()
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive.active_room=="atrium" and archive.atrium_light_controls.is_visible_in_tree() and archive.atrium_light_cycle.text=="Atrium light: Original" and archive.atrium._accent_lights==null,"Actual Atrium arrival changed default or control missing.")
	var pose: Transform3D=archive.walker.global_transform
	var basin_blocked: bool=archive.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(0,.9,15)),Vector3.ZERO,null,.001,true)
	check(basin_blocked,"Original basin collision missing.")
	archive.directory_button.grab_focus()
	key(KEY_TAB)
	check(archive.atrium_light_cycle.has_focus(),"Lighting cycle not keyboard reachable after directory.")
	key(KEY_ENTER)
	var group: Node3D=archive.atrium._accent_lights
	check(archive._atrium_light_mode==1 and archive.atrium_light_cycle.text=="Atrium light: Warm" and archive.atrium_light_cycle.accessibility_name.contains("without shadows") and _light_group_ok(archive,group,false,true),"Warm mode failed actual static spotlight properties.")
	key(KEY_ENTER)
	check(archive._atrium_light_mode==2 and archive.atrium._accent_lights==group and archive.atrium_light_cycle.accessibility_name.contains("real-time shadows") and _light_group_ok(archive,group,true,true),"Detail mode did not enable shadows on same two lights.")
	check(archive.walker.global_transform==pose and archive.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(0,.9,15)),Vector3.ZERO,null,.001,true)==basin_blocked and _atrium_originals(archive.atrium)==originals,"Light controls altered original geometry/collision/movement.")
	key(KEY_TAB)
	check(archive.atrium_light_reset.has_focus(),"Explicit light reset unreachable.")
	key(KEY_TAB)
	check(archive.atrium_surface_toggle.has_focus(),"New independent surface toggle not reachable after light reset.")
	key(KEY_TAB)
	check(archive.archive_button.has_focus(),"Lighting controls trapped forward HUD focus.")
	key(KEY_TAB,true)
	check(archive.atrium_surface_toggle.has_focus(),"Reverse focus missed independent surfaces.")
	key(KEY_TAB,true)
	check(archive.atrium_light_reset.has_focus(),"Reverse focus missed light reset.")
	key(KEY_TAB,true)
	check(archive.atrium_light_cycle.has_focus(),"Reverse focus missed cycle.")
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive._atrium_light_mode==0 and archive.atrium._accent_lights==null and not is_instance_valid(group) and _atrium_originals(archive.atrium)==originals,"Cycle back to Original failed to release optional lights.")
	for invalid: Variant in [-1,3,99,1.0,"1",true,null,INF,NAN]:
		check(not archive._set_atrium_light_mode(invalid) and archive.atrium._accent_lights==null,"Invalid host mode enabled lights: "+str(invalid))
		check(not archive.atrium.apply_accent_lighting(invalid,true),"Invalid light helper mode accepted: "+str(invalid))
	check(archive._set_atrium_light_mode(2),"Explicit Detail selection failed.")
	group=archive.atrium._accent_lights
	# Existing guide + target ring remains independent and keyboard clear
	# still precedes the new lighting controls at both compact sizes.
	archive._open_city_map()
	check(not group.is_visible_in_tree() and _light_group_ok(archive,group,false,false),"Map did not immediately hide lights and disable shadows.")
	archive._open_city_search()
	for i in "archive".length():
		for down in [true,false]:
			var event:=InputEventKey.new()
			event.unicode="archive".unicode_at(i)
			event.pressed=down
			root.push_input(event,true)
	await process_frame
	await process_frame
	archive.city_search.marker_guide.grab_focus()
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive._guide_id=="central.archive" and archive._guide_marker_wanted and archive.guide_controls.visible and _light_group_ok(archive,group,true,true),"Guide marker return lost lights or guide.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		for item: Control in [archive.guide_label,archive.guide_clear,archive.atrium_light_cycle,archive.atrium_light_reset,archive.directory_button]:
			check(root.get_visible_rect().encloses(item.get_global_rect()),"Guide/light control clipped at "+str(size)+": "+str(item.get_global_rect()))
	archive.directory_button.grab_focus()
	key(KEY_TAB)
	check(archive.guide_clear.has_focus(),"Original Clear keyboard index changed.")
	key(KEY_TAB)
	check(archive.atrium_light_cycle.has_focus(),"Lighting cycle unavailable after guide Clear.")
	key(KEY_TAB,true)
	check(archive.guide_clear.has_focus(),"Reverse guide Clear lost.")
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive._guide_id.is_empty() and archive.directory_button.has_focus() and _light_group_ok(archive,group,true,true),"Clear failed or altered lighting.")
	archive._open_directory()
	check(_light_group_ok(archive,group,false,false) and not archive.atrium_light_controls.is_visible_in_tree(),"Modal failed immediate light suspend.")
	archive.atrium_light_cycle.pressed.emit()
	archive.atrium_light_reset.pressed.emit()
	check(not archive._set_atrium_light_mode(0) and archive._atrium_light_mode==2 and _light_group_ok(archive,group,false,false),"Hidden stale modal control modified mode.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(_light_group_ok(archive,group,true,true),"Ordinary modal return did not resume Detail.")
	# Actual first-person camera ownership. No existing Environment is
	# changed, and separate foreign camera sees no added light group.
	var foreign:=Camera3D.new()
	var foreign_env:=Environment.new()
	foreign.environment=foreign_env
	archive.add_child(foreign)
	foreign.make_current()
	archive.atrium_light_cycle.pressed.emit()
	check(not archive._set_atrium_light_mode(1) and archive._atrium_light_mode==2,"Foreign camera accepted retained light change.")
	await process_frame
	await process_frame
	check(_light_group_ok(archive,group,false,false) and foreign.environment==foreign_env and camera.environment==prior and foreign.is_current(),"Foreign camera inherited local lights or lost its Environment.")
	camera.make_current()
	foreign.queue_free()
	await process_frame
	await process_frame
	check(_light_group_ok(archive,group,true,true) and camera.environment==prior,"Original camera return failed resume.")
	# Flight is genuinely opened from the Atrium directory; its separate
	# light/camera remain independent, and Detail preference resumes on landing.
	archive._open_directory()
	archive.freight_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	check(archive.freight!=null and _light_group_ok(archive,group,false,false) and not archive.atrium_light_controls.is_visible_in_tree(),"Flight inherited Atrium lights or failed entry.")
	archive.atrium_light_reset.pressed.emit()
	check(not archive._set_atrium_light_mode(0) and archive._atrium_light_mode==2,"Flight accepted hidden light mode change.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(archive.freight==null and archive.directory_button.has_focus() and _light_group_ok(archive,group,true,true),"Flight return did not restore local mode and focus.")
	# Existing actual City overhead and generated locations are never lit by
	# Atrium accents. Session selection returns only to the same room.
	archive._visit("city")
	await process_frame
	await process_frame
	check(_light_group_ok(archive,group,false,false) and not archive.atrium_light_controls.is_visible_in_tree(),"City inherited Atrium lights.")
	archive.overview_button.grab_focus()
	key(KEY_ENTER)
	check(archive.city_overview.active() and _light_group_ok(archive,group,false,false),"Overview inherited Atrium lights.")
	key(KEY_ESCAPE)
	archive._visit_city_approach(archive.City.CURTAIN_START)
	key(KEY_F)
	archive._dream_enter(42)
	for i in 5: await physics_frame
	check(archive.dream.running and _light_group_ok(archive,group,false,false),"Dream inherited Atrium lights.")
	key(KEY_ESCAPE)
	await process_frame
	archive._open_directory()
	archive.expedition_entry.grab_focus()
	key(KEY_ENTER)
	for i in 5: await physics_frame
	check(archive.expedition.running and _light_group_ok(archive,group,false,false),"Retail expedition inherited Atrium lights.")
	archive._open_directory()
	archive.expedition_entry.grab_focus()
	key(KEY_ENTER)
	archive._visit("atrium")
	await process_frame
	await process_frame
	check(_light_group_ok(archive,group,true,true) and archive._atrium_light_mode==2,"Atrium return lost session mode or replaced lights.")
	archive.atrium_light_reset.grab_focus()
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive._atrium_light_mode==0 and archive.atrium._accent_lights==null and not is_instance_valid(group) and archive.atrium_light_reset.has_focus(),"Explicit reset did not release light group and retain focus.")
	check(_atrium_originals(archive.atrium)==originals and camera.environment==prior and camera.fov==original_fov and root.msaa_3d==original_aa and base.background_color==original_background and base.ambient_light_color==original_ambient and is_equal_approx(base.ambient_light_energy,original_energy),"Original owner scene/material/environment/viewport changed.")
	check(not FileAccess.file_exists("user://"+archive.city.SAVE) and not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists(archive.Traveler.CARD),"Lighting wrote profile.")
	archive.queue_free()
	await process_frame
	await process_frame
	var reopened=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	check(reopened._atrium_light_mode==0 and reopened.atrium._accent_lights==null and not reopened.atrium_light_controls.is_visible_in_tree(),"Light preference persisted across restart.")

func _surface_matches_original(archive: Node, originals: Dictionary) -> bool:
	return not archive.atrium._surface_active and _atrium_originals(archive.atrium)==originals

## Independent mesh checks on the actual render resources, not estimates
## from requested bevel parameters. Weld shared patch positions by a
## small numerical tolerance to verify a closed manifold and smooth seams.
func _actual_rounded_mesh(mesh: ArrayMesh,expected: BoxMesh) -> int:
	check(mesh!=null and mesh.get_surface_count()==1,"Rounded architectural mesh missing.")
	if mesh==null or mesh.get_surface_count()!=1: return 0
	check(mesh.get_aabb().position.is_equal_approx(expected.get_aabb().position) and mesh.get_aabb().size.is_equal_approx(expected.get_aabb().size),"Rounded visual AABB differs from original box.")
	var arrays: Array=mesh.surface_get_arrays(0)
	var vertices: PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
	var normals: PackedVector3Array=arrays[Mesh.ARRAY_NORMAL]
	var tangents: PackedFloat32Array=arrays[Mesh.ARRAY_TANGENT]
	var uv: PackedVector2Array=arrays[Mesh.ARRAY_TEX_UV]
	var ids: PackedInt32Array=arrays[Mesh.ARRAY_INDEX]
	check(vertices.size()==216 and normals.size()==vertices.size() and tangents.size()==vertices.size()*4 and uv.size()==vertices.size() and ids.size()==900,"Actual bevel geometry/attribute budget differs.")
	var welded: Dictionary={}
	var point_ids:=PackedInt32Array()
	var unique_normals: Array[Vector3]=[]
	var bounds:=expected.get_aabb()
	var curved:=0
	for i in vertices.size():
		var p: Vector3=vertices[i]
		var n: Vector3=normals[i]
		var t:=Vector3(tangents[i*4],tangents[i*4+1],tangents[i*4+2])
		check(p.is_finite() and n.is_finite() and t.is_finite() and absf(n.length()-1.0)<.002 and absf(t.length()-1.0)<.002 and absf(n.dot(t))<.002 and is_equal_approx(absf(tangents[i*4+3]),1.0),"Invalid unit normal, tangent or handedness.")
		check(p.x>=bounds.position.x-.0001 and p.x<=bounds.end.x+.0001 and p.y>=bounds.position.y-.0001 and p.y<=bounds.end.y+.0001 and p.z>=bounds.position.z-.0001 and p.z<=bounds.end.z+.0001,"Rounded vertex escapes original collider AABB.")
		check(uv[i].is_finite() and uv[i].x>=-.00001 and uv[i].x<=1.00001 and uv[i].y>=-.00001 and uv[i].y<=1.00001,"Invalid mesh UV.")
		if absf(n.x)>.03 and absf(n.y)>.03 or absf(n.x)>.03 and absf(n.z)>.03 or absf(n.y)>.03 and absf(n.z)>.03: curved+=1
		var k:=Vector3i(roundi(p.x*100000),roundi(p.y*100000),roundi(p.z*100000))
		if not welded.has(k):
			welded[k]=unique_normals.size()
			unique_normals.append(n)
		else:
			check(unique_normals[welded[k]].distance_to(n)<.002,"Rounded patch seam normal is discontinuous.")
		point_ids.append(welded[k])
	check(curved>100 and welded.size()==152,"Expected genuine rounded normals, not flat boxes or broken seams.")
	var edges: Dictionary={}
	for t in range(0,ids.size(),3):
		var a:=ids[t]
		var b:=ids[t+1]
		var c:=ids[t+2]
		if a<0 or b<0 or c<0 or a>=vertices.size() or b>=vertices.size() or c>=vertices.size():
			check(false,"Invalid mesh index.");continue
		var cross: Vector3=(vertices[b]-vertices[a]).cross(vertices[c]-vertices[a])
		check(cross.length_squared()>1e-12 and cross.dot(normals[a]+normals[b]+normals[c])<0.0,"Degenerate triangle or wrong clockwise outward winding.")
		for edge in [[point_ids[a],point_ids[b]],[point_ids[b],point_ids[c]],[point_ids[c],point_ids[a]]]:
			var pair:=Vector2i(mini(edge[0],edge[1]),maxi(edge[0],edge[1]))
			edges[pair]=edges.get(pair,0)+1
	for count in edges.values(): check(count==2,"Rounded visual is not a closed two-face manifold.")
	check(welded.size()-edges.size()+ids.size()/3==2,"Closed rounded visual Euler invariant failed.")
	return vertices.size()*12+normals.size()*12+tangents.size()*4+uv.size()*8+ids.size()*4

func _atrium_surface_tests(archive: Node,camera: Camera3D,base: Environment) -> void:
	var original_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var originals:=_atrium_originals(archive.atrium)
	var registry: Dictionary=archive.city.registry.duplicate(true)
	var original_aa:=root.msaa_3d
	var original_fov:=camera.fov
	var prior_env:=camera.environment
	var prior_color:=base.background_color
	var prior_energy:=base.ambient_light_energy
	var targets: Dictionary=archive.atrium._surface_targets
	var bevel_targets: Dictionary=archive.atrium._bevel_targets
	var toggle: Button=archive.atrium_surface_toggle
	check(targets.size()==64 and bevel_targets.size()==21 and archive.atrium._surface_materials.is_empty() and archive.atrium._bevel_meshes.is_empty(),"Expected bounded exact original material targets and no startup maps.")
	check(not archive._set_atrium_surface_detail(true) and not toggle.is_visible_in_tree(),"Hidden Archive surface action altered state.")
	archive._open_directory()
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive.active_room=="atrium" and toggle.is_visible_in_tree() and toggle.text=="Surfaces: Lightweight","Actual Atrium route missing lightweight/high control.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(toggle.get_global_rect()),"Surface control clips at "+str(size))
	archive.directory_button.grab_focus()
	key(KEY_TAB)
	check(archive.atrium_light_cycle.has_focus(),"Existing first light focus changed.")
	key(KEY_TAB)
	check(archive.atrium_light_reset.has_focus(),"Existing reset light focus changed.")
	key(KEY_TAB)
	check(toggle.has_focus(),"High-detail control not accessible from normal keyboard route.")
	var pose: Transform3D=archive.walker.global_transform
	var basin:=Transform3D(Basis.IDENTITY,Vector3(0,.9,15))
	var blocked: bool=archive.walker.test_move(basin,Vector3.ZERO,null,.001,true)
	check(blocked,"Original basin collision missing.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(toggle.disabled and not archive._set_atrium_surface_detail(true) and archive.atrium._surface_materials.is_empty() and archive.atrium._bevel_meshes.is_empty(),"Low-power gate allocated high fidelity resources.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	toggle.grab_focus()
	var t:=Time.get_ticks_msec()
	key(KEY_ENTER)
	print("ATRIUM_SURFACE_CPU_RESOURCE_MS ",Time.get_ticks_msec()-t)
	check(archive._atrium_surface_detail and archive.atrium._surface_active and toggle.text=="Surfaces: High detail · 512" and archive.atrium._terrazzo_texels==512 and archive.atrium._accent_lights==null,"Explicit high detail failed or duplicated lights.")
	var plans: Dictionary=archive.atrium._surface_materials.duplicate()
	check(plans.size()==targets.size(),"High detail did not apply atomically to exact registered meshes.")
	var bevel_plans: Dictionary=archive.atrium._bevel_meshes.duplicate()
	check(bevel_plans.size()==21 and bevel_plans.size()==bevel_targets.size(),"Exact architectural bevel targets not mounted.")
	var shared_meshes: Dictionary={}
	var kind_counts: Dictionary={}
	var mesh_bytes:=0
	for target: MeshInstance3D in bevel_plans:
		var mesh: ArrayMesh=bevel_plans[target]
		var old_mesh: BoxMesh=bevel_targets[target].original
		var kind: String=bevel_targets[target].kind
		check(target.mesh==mesh and mesh!=old_mesh,"Actual high-detail mesh substitution missing.")
		kind_counts[kind]=kind_counts.get(kind,0)+1
		if not shared_meshes.has(mesh):
			shared_meshes[mesh]=true
			mesh_bytes+=_actual_rounded_mesh(mesh,old_mesh)
	check(kind_counts=={"pillar":6,"plinth":6,"capital":6,"basin":1,"bench":2} and shared_meshes.size()==5 and mesh_bytes==69840,"Exact rounded modules/shared vertex budget changed: "+str(mesh_bytes))
	check(archive.Atrium.Architecture.rounded_box("unapproved")==null,"Unregistered mesh type accepted.")
	var round_again: ArrayMesh=archive.Atrium.Architecture.rounded_box("pillar")
	for target: MeshInstance3D in bevel_plans:
		if bevel_targets[target].kind=="pillar":
			check(round_again.surface_get_arrays(0)==bevel_plans[target].surface_get_arrays(0),"Deterministic rounded geometry arrays disagree.")
			break
	print("ATRIUM_ROUNDED_GEOMETRY meshes=",shared_meshes.size()," targets=",bevel_plans.size()," triangles=",bevel_plans.size()*300," vertex_arrays_bytes=",mesh_bytes)
	var kinds: Dictionary={}
	var textures: Dictionary={}
	var bytes:=0
	for target: MeshInstance3D in plans:
		var m: StandardMaterial3D=plans[target]
		var kind: String=targets[target].kind
		var original: StandardMaterial3D=targets[target].original
		check(target.material_override==m and m!=original and m.shading_mode==BaseMaterial3D.SHADING_MODE_PER_PIXEL and m.normal_enabled and m.uv1_triplanar and m.uv1_world_triplanar,"Actual target lost mapped per-pixel PBR: "+kind)
		check(m.texture_filter==BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC and m.roughness_texture_channel==BaseMaterial3D.TEXTURE_CHANNEL_RED,"PBR sampler/mip/roughness channel changed.")
		check(m.uv1_scale.is_equal_approx(Vector3.ONE*(.85 if kind=="terrazzo" else 1.1)) and is_equal_approx(m.metallic,.58 if kind=="metal" else 0.0),"Physically scaled surface or metal response wrong.")
		if not kinds.has(kind): kinds[kind]=m
		var expected_size:=512 if kind=="terrazzo" else 256
		for tex: Texture2D in [m.albedo_texture,m.normal_texture,m.roughness_texture]:
			check(tex!=null and tex.get_width()==expected_size and tex.get_height()==expected_size,"Actual mapped family missing or unbounded." )
			if tex==null or textures.has(tex): continue
			textures[tex]=true
			var image:=tex.get_image()
			check(image!=null and image.get_format()==Image.FORMAT_RGB8 and image.has_mipmaps() and image.get_size()==Vector2i(expected_size,expected_size),"Real map bytes/mips missing.")
			if image==null: continue
			bytes+=image.get_data().size()
	check(kinds.size()==4 and textures.size()==12 and bytes==5505012,"Expected exactly one 512 family, three 256 families and bounded mip bytes: "+str(bytes))
	print("ATRIUM_SURFACE_MAPS ",textures.size()," raw_mip_bytes=",bytes," targets=",plans.size())
	for kind: String in kinds:
		var m: StandardMaterial3D=kinds[kind]
		var alb:=m.albedo_texture.get_image()
		var rough:=m.roughness_texture.get_image()
		var normals:=m.normal_texture.get_image()
		check(alb.get_data()!=rough.get_data() and rough.get_data()!=normals.get_data(),"Maps are not independently meaningful for "+kind)
		var low:=1.0
		var high:=0.0
		var normal_variation:=0.0
		for y in range(0,alb.get_height(),7):
			for x in range(0,alb.get_width(),9):
				var rv:=rough.get_pixel(x,y).r
				low=minf(low,rv)
				high=maxf(high,rv)
				var n:=normals.get_pixel(x,y)
				normal_variation=maxf(normal_variation,absf(n.r-.5)+absf(n.g-.5))
		check(high-low>.025 and normal_variation>.006,"Flat roughness or normal detail for "+kind)
	var baked:Dictionary=archive.Atrium.TerrazzoPack.maps()
	var regenerated:Dictionary=archive.Atrium.Surfaces.maps("terrazzo")
	check(baked.size()==3 and regenerated.size()==3 and regenerated.albedo.get_size()==Vector2i(256,256),"Original fallback or exact baked family missing.")
	var old_again:Dictionary=archive.Atrium.Surfaces.maps("terrazzo")
	for field:String in ["albedo","roughness","normal"]:
		check(old_again[field].get_data()==regenerated[field].get_data(),"Original 256 fallback lost deterministic map bytes.")
		var actual:Image=kinds.terrazzo.get(field+"_texture").get_image()
		check(baked[field].get_data()==actual.get_data(),"Mounted texture differs from pinned prepared family "+field)
		var nearest:Image=regenerated[field].duplicate()
		nearest.clear_mipmaps()
		nearest.resize(512,512,Image.INTERPOLATE_NEAREST)
		var prepared:Image=baked[field].duplicate()
		prepared.clear_mipmaps()
		check(nearest.get_data()!=prepared.get_data(),"Prepared 512 texture is merely an upscale of previous map.")
	check(regenerated.albedo.get_pixel(0,0).r < regenerated.albedo.get_pixel(90,90).r and regenerated.roughness.get_pixel(0,0).r > regenerated.roughness.get_pixel(90,90).r,"Original polished fallback lost grout.")
	var dark:=0
	var ivory:=0
	var dark_rough:=0.0
	var matrix_count:=0
	var matrix_rough:=0.0
	var colors:Dictionary={}
	var color_bytes:PackedByteArray=baked.albedo.get_data()
	var rough_bytes:PackedByteArray=baked.roughness.get_data()
	for y:int in range(8,504):
		for x:int in range(8,504):
			var pigment:Color=baked.albedo.get_pixel(x,y)
			var rough_pixel:Color=baked.roughness.get_pixel(x,y)
			var normal:Color=baked.normal.get_pixel(x,y)
			var offset:=(y*512+x)*3
			var rv:=color_bytes[offset]
			colors[(rv<<16)|(color_bytes[offset+1]<<8)|color_bytes[offset+2]]=true
			if rv<170:
				dark+=1
				dark_rough+=rough_bytes[offset]
			elif rv>237: ivory+=1
			elif rv>200:
				matrix_count+=1
				matrix_rough+=rough_bytes[offset]
			if x%11==0 and y%13==0:
				var n:=Vector3(normal.r,normal.g,normal.b)*2.0-Vector3.ONE
				check(rough_pixel.r==rough_pixel.g and rough_pixel.g==rough_pixel.b and n.is_finite() and n.z>.96 and absf(n.length()-1.0)<.015,"Physical roughness/normal map contract violated.")
	check(dark==12919 and ivory==17871 and colors.size()==1767 and dark_rough/maxi(1,dark)<matrix_rough/maxi(1,matrix_count),"Actual interior chip/polish variation differs from exact baked pixel oracle: "+str([dark,ivory,colors.size()]))
	print("ATRIUM_512_CHIP_ORACLE dark=",dark," ivory=",ivory," interior_colors=",colors.size())
	for x:int in 4:
		var edge:Color=baked.albedo.get_pixel(x,256)
		check(edge==baked.albedo.get_pixel(511-x,256) and is_equal_approx(edge.r,115.0/255.0) and is_equal_approx(baked.roughness.get_pixel(x,256).r,219.0/255.0),"Exact four-texel physical grout seam lost.")
	check(baked.albedo.get_pixel(4,256).r>baked.albedo.get_pixel(3,256).r and baked.roughness.get_pixel(4,256).r<baked.roughness.get_pixel(3,256).r,"Grout taper does not retain old physical scale.")
	for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(toggle.get_global_rect()) and toggle.accessibility_name.contains("512-square"),"Actual 512 resolution label not compact/accessibly truthful.")
	check(archive.Atrium.Surfaces.maps("arbitrary-file").is_empty(),"Unregistered material kind accepted.")
	var current:=_atrium_originals(archive.atrium)
	check(current.size()==originals.size(),"Surface detail added geometry or changed node ownership.")
	for id in originals:
		var expected: Array=originals[id]
		var found: Array=current.get(id,[])
		var object:=instance_from_id(id)
		if bevel_plans.has(object) or plans.has(object):
			check(found.size()==expected.size() and found.slice(0,3)==expected.slice(0,3),"High detail altered original mesh instance pose, visibility or parent.")
			check(found[3]==(bevel_plans[object] if bevel_plans.has(object) else expected[3]),"Geometry changed outside the exact rounded targets.")
			check(found[4]==(plans[object] if plans.has(object) else expected[4]),"Material changed outside exact surface targets.")
		else: check(found==expected,"Unregistered node changed.")
	check(archive.walker.global_transform==pose and archive.walker.test_move(basin,Vector3.ZERO,null,.001,true)==blocked and archive.city.registry==registry and root.msaa_3d==original_aa and camera.fov==original_fov and camera.environment==prior_env and base.background_color==prior_color and base.ambient_light_energy==prior_energy,"Material toggle changed interaction, registry, viewport or environment.")
	# The existing separate light controls still work; no extra lights.
	archive.atrium_light_cycle.grab_focus()
	key(KEY_ENTER)
	key(KEY_ENTER)
	var lights: Node3D=archive.atrium._accent_lights
	check(_light_group_ok(archive,lights,true,true) and archive.atrium._surface_active,"Existing real-time shadow option not composable with high surfaces.")
	archive.atrium_light_reset.grab_focus()
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive.atrium._accent_lights==null and archive.atrium._surface_active,"Resetting lights changed independent surfaces.")
	archive._open_directory()
	check(not toggle.is_visible_in_tree() and _surface_matches_original(archive,originals),"Modal did not synchronously suspend surface detail.")
	toggle.pressed.emit()
	check(not archive._set_atrium_surface_detail(false) and archive._atrium_surface_detail,"Stale hidden surface control altered retained preference.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(archive.atrium._surface_active and archive.atrium._surface_materials==plans and archive.atrium._bevel_meshes==bevel_plans,"Modal return reallocated or lost high-detail maps.")
	var foreign:=Camera3D.new()
	archive.add_child(foreign)
	foreign.make_current()
	await process_frame
	await process_frame
	check(_surface_matches_original(archive,originals) and not toggle.is_visible_in_tree(),"Foreign camera inherited high detail.")
	camera.make_current()
	foreign.queue_free()
	await process_frame
	await process_frame
	check(archive.atrium._surface_active and archive.atrium._surface_materials==plans and archive.atrium._bevel_meshes==bevel_plans,"Return to owner camera lost profile.")
	archive._visit("city")
	await process_frame
	await process_frame
	check(_surface_matches_original(archive,originals) and not toggle.is_visible_in_tree(),"City inherited Atrium high-detail materials.")
	archive._visit("atrium")
	await process_frame
	await process_frame
	check(archive.atrium._surface_active and archive.atrium._surface_materials==plans and archive.atrium._bevel_meshes==bevel_plans,"Atrium return lost retained surface detail.")
	# The existing real walk to the west bench remains safe; rounding only
	# its visible seat cannot obstruct or move the pinned original radio.
	for i in 151:
		await physics_frame
		archive._move(Vector3.LEFT)
	for i in 60:
		await physics_frame
		archive._move(Vector3.FORWARD)
	var radio_at: Vector3=archive.walker.position
	check(archive.atrium.can_use_radio(radio_at,-archive.walker.global_transform.basis.z) and archive.atrium._surface_active,"Rounded bench lost physical radio approach.")
	key(KEY_F)
	await process_frame
	check(archive.radio_panel.is_open() and archive.walker.position==radio_at and _surface_matches_original(archive,originals),"Actual radio F route lost position or did not suspend high-detail geometry.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(not archive.radio_panel.is_open() and archive.atrium._surface_active and archive.atrium._bevel_meshes==bevel_plans,"Radio Back lost same geometry plan.")
	# Walk along the same dry aisle to the original directory calculator.
	archive._visit("atrium")
	for i in 74:
		await physics_frame
		archive._move(Vector3.RIGHT)
	for i in 270:
		await physics_frame
		archive._move(Vector3.FORWARD)
	var kiosk_at: Vector3=archive.walker.position
	check(archive.atrium.can_use_calculator(kiosk_at,-archive.walker.global_transform.basis.z) and archive.atrium._surface_active,"Rounded columns/basin blocked physical calculator approach.")
	key(KEY_C)
	await process_frame
	check(archive.calculator_panel.is_open() and archive.walker.position==kiosk_at and _surface_matches_original(archive,originals),"Physical calculator C route lost position or high-detail suspension.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(not archive.calculator_panel.is_open() and archive.atrium._surface_active and archive.atrium._bevel_meshes==bevel_plans,"Calculator Back lost same geometry plan.")
	# Later independent material assignment is not ours to undo.
	var target: MeshInstance3D=targets.keys()[0]
	var independent:=StandardMaterial3D.new()
	target.material_override=independent
	var bevel_target: MeshInstance3D=bevel_targets.keys()[0]
	var independent_mesh:=BoxMesh.new()
	independent_mesh.size=bevel_targets[bevel_target].original.size
	bevel_target.mesh=independent_mesh
	archive._open_directory()
	check(target.material_override==independent and bevel_target.mesh==independent_mesh,"High-detail suspension overwrote later independent material/mesh.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(not archive._atrium_surface_detail and archive.atrium._surface_materials.is_empty() and archive.atrium._bevel_meshes.is_empty() and target.material_override==independent and bevel_target.mesh==independent_mesh,"Failed ownership reacquire did not fail closed.")
	target.material_override=targets[target].original
	bevel_target.mesh=bevel_targets[bevel_target].original
	check(_surface_matches_original(archive,originals),"Original scene did not restore.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(archive.atrium._surface_active,"Fresh explicit re-enable failed.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(toggle.disabled and not archive._atrium_surface_detail and archive.atrium._surface_materials.is_empty() and archive.atrium._bevel_meshes.is_empty() and _surface_matches_original(archive,originals),"Active low-power transition retained high maps.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	check(not archive._atrium_surface_detail and not archive.atrium._surface_active,"Low-power return silently enabled maps.")
	for invalid: Variant in [-1,1,0.0,"true",null]:
		check(not archive._set_atrium_surface_detail(invalid),"Invalid surface profile selection accepted.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(archive.atrium._surface_active,"Fresh high profile not selectable after low power.")
	key(KEY_ENTER)
	check(_surface_matches_original(archive,originals) and archive.atrium._surface_materials.is_empty() and archive.atrium._bevel_meshes.is_empty() and not archive._atrium_surface_detail,"Explicit lightweight reset did not release resources or restore exact original scene.")
	check(not FileAccess.file_exists("user://"+archive.city.SAVE) and not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists(archive.Traveler.CARD),"High-detail appearance wrote profile.")
	archive.queue_free()
	await process_frame
	await process_frame
	var reopened=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	check(not reopened._atrium_surface_detail and reopened.atrium._surface_materials.is_empty() and reopened.atrium._bevel_meshes.is_empty(),"Surface profile persisted across restart.")
	OS.low_processor_usage_mode=original_low

func _transit_detail_tests(archive: Node,camera: Camera3D,base: Environment) -> void:
	var original_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=true # Existing inexpensive wall kit stays available.
	root.size=Vector2i(960,600)
	var prior_env:=camera.environment
	var prior_fov:=camera.fov
	var prior_aa:=root.msaa_3d
	var prior_background:=base.background_color
	var prior_registry:Dictionary=archive.city.registry.duplicate(true)
	var prior_kiosks:Dictionary=archive.city.kiosks.duplicate(true)
	var hall:Node3D=archive.city.get_node("TransitAnnex")
	var originals:=hall.get_children()
	check(archive.city._transit_detail==null and not archive._transit_detail_enabled,"Detail allocated by default.")
	archive._visit_city_approach(archive.City.TRANSIT_START)
	await process_frame
	await process_frame
	var at:Vector3=archive.walker.position
	archive.directory_button.grab_focus()
	key(KEY_TAB)
	check(archive.lift_button.has_focus(),"Existing lift focus displaced.")
	key(KEY_TAB)
	check(archive.transit_detail_toggle.has_focus() and archive.transit_detail_toggle.text=="Station visuals: Original","Detail keyboard route missing.")
	for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(archive.transit_detail_toggle.get_global_rect()) and root.get_visible_rect().encloses(archive.lift_button.get_global_rect()),"Station quality/lift overflow.")
	var nodes_before:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_before:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	key(KEY_ENTER)
	var group:Node3D=archive.city._transit_detail
	check(group!=null and group.is_visible_in_tree() and group.get_parent()==hall and archive._transit_detail_enabled and archive._transit_quality_mode==1 and not archive._set_transit_quality(2) and archive.city._transit_high_frames==null,"Original Wall detail not mounted or low-power High detail was accepted.")
	var meshes:Dictionary={}
	var mats:Dictionary={}
	var triangles:=0
	for child:Node in group.get_children():
		check(child is MeshInstance3D and child.is_visible_in_tree(),"Non-passive optional geometry.")
		if not child is MeshInstance3D: continue
		triangles+=child.mesh.get_faces().size()/3
		meshes[child.mesh.get_instance_id()]=child.mesh
		mats[child.material_override.get_instance_id()]=child.material_override
		var bounds:AABB=child.global_transform*child.mesh.get_aabb()
		check(bounds.position.x>=15.39 and bounds.end.x<=26.01 and bounds.position.y>=1.09 and bounds.end.y<=2.47 and bounds.position.z>=104.19 and bounds.end.z<=104.29,"Optional wall detail outside measured wall envelope.")
	check(group.get_child_count()==20 and meshes.size()==3 and mats.size()==2 and triangles==240,"Unexpected original kit geometry/resource count.")
	var material_values:=[]
	for mat:StandardMaterial3D in mats.values(): material_values.append([mat.albedo_color,mat.roughness,mat.metallic])
	check(material_values.any(func(v):return v[0]==Color("#c6c9b5") and is_equal_approx(v[1],.34) and is_equal_approx(v[2],.08)) and material_values.any(func(v):return v[0]==Color("#9b8862") and is_equal_approx(v[1],.47) and is_equal_approx(v[2],.55)),"Actual enamel/bronze material properties missing.")
	check(archive.city.registry==prior_registry and archive.city.kiosks==prior_kiosks and hall.get_children().filter(func(n):return n!=group)==originals,"Original nodes/registry altered.")
	check(archive._city_approach_clear(archive.City.TRANSIT_START) and archive._city_approach_clear(archive.City.LIFT_LOWER) and archive._city_approach_clear(archive.City.LIFT_UPPER),"Original signed route/landing blocked.")
	archive._open_directory()
	check(not group.visible and not archive.transit_detail_controls.visible,"Modal did not suspend detail immediately.")
	archive.transit_detail_toggle.pressed.emit()
	check(archive._transit_detail_enabled and not archive._set_transit_detail(false),"Hidden modal control accepted.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(group.visible and archive.city._transit_detail==group,"Modal return did not restore same detail.")
	var foreign:=Camera3D.new()
	archive.add_child(foreign)
	foreign.make_current()
	archive.transit_detail_toggle.pressed.emit()
	check(archive._transit_detail_enabled and not archive._set_transit_detail(false),"Foreign camera accepted stale control.")
	await process_frame
	await process_frame
	check(not group.visible and foreign.is_current(),"Foreign camera owned view retained optional detail.")
	camera.make_current()
	foreign.queue_free()
	await process_frame
	await process_frame
	check(group.visible,"Original camera did not restore detail.")
	# Existing lower-to-upper physical F and upper return. No new collision.
	archive._visit_city_approach(archive.City.LIFT_LOWER)
	key(KEY_F)
	await process_frame
	await process_frame
	check(archive.active_room=="transit_upper" and not group.visible and not archive.transit_detail_controls.visible,"Upper lift inherited wall detail.")
	key(KEY_F)
	await process_frame
	await process_frame
	check(archive.active_room=="transit" and group.visible and archive.city._transit_detail==group,"Lower return did not restore detail.")
	archive._visit_city_approach(archive.City.BROADCAST_START)
	await process_frame
	check(not group.visible and not archive.transit_detail_controls.visible,"Broadcast inherited optional station detail.")
	archive._visit_city_approach(archive.City.TRANSIT_START)
	await process_frame
	check(group.visible,"Station return missing detail.")
	var saved_registry:Dictionary=archive.city.registry
	archive.city.registry={}
	archive.transit_detail_toggle.pressed.emit()
	check(not archive._set_transit_detail(false),"Invalid registry accepted direct stale choice.")
	await physics_frame
	await physics_frame
	await process_frame
	check(archive.active_room!="transit" and not group.visible and not archive.transit_detail_controls.visible and archive._transit_detail_enabled,"Invalid registry retained detail or permitted stale toggle.")
	archive.city.registry=saved_registry
	# Room classification is updated by actual physics, not render frames.
	await physics_frame
	await physics_frame
	await process_frame
	await process_frame
	check(archive.active_room=="transit" and group.visible and not archive._set_transit_detail(1),"Registry restoration failed or integer coerced to bool.")
	# Explicit toggle off must free all optional objects after deferred disposal.
	archive.transit_detail_toggle.grab_focus()
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(not archive._transit_detail_enabled and archive.city._transit_detail==null and not is_instance_valid(group),"Original reset did not release detail.")
	meshes.clear()
	mats.clear()
	await process_frame
	await process_frame
	var nodes_after:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_after:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	check(nodes_after==nodes_before and resources_after==resources_before,"Reset retained extra node/resource objects.")
	var peak:=nodes_after
	for i:int in 10:
		key(KEY_ENTER)
		peak=maxi(peak,int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)))
		key(KEY_ENTER)
		await process_frame
		await process_frame
	check(int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))==nodes_after and int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))==resources_after,"Repeated detail toggle leaked nodes/resources.")
	print("TRANSIT_DETAIL_LIFETIME triangles=",triangles," nodes=",nodes_before,"->",nodes_after," peak=",peak," resources=",resources_before,"->",resources_after)
	check(camera.environment==prior_env and camera.fov==prior_fov and root.msaa_3d==prior_aa and base.background_color==prior_background and hall.get_children()==originals and archive.city.registry==prior_registry and archive.city.kiosks==prior_kiosks,"Original scene/camera settings altered.")
	check(not FileAccess.file_exists("user://"+archive.city.SAVE) and not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists(archive.Traveler.CARD),"Detail wrote profile.")
	archive.queue_free()
	await process_frame
	await process_frame
	var reopened:Node=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	check(reopened.city._transit_detail==null and not reopened._transit_detail_enabled,"Detail preference persisted.")
	OS.low_processor_usage_mode=original_low


func _transit_originals(city: Node,hall: Node3D) -> Dictionary:
	var result: Dictionary={}
	for node: Node3D in hall.find_children("*","Node3D",true,false):
		if node==city._transit_detail or node==city._transit_high_frames or (is_instance_valid(city._transit_detail) and city._transit_detail.is_ancestor_of(node)) or (is_instance_valid(city._transit_high_frames) and city._transit_high_frames.is_ancestor_of(node)): continue
		var entry: Array=[node.transform,node.visible,node.get_parent().get_instance_id()]
		if node is MeshInstance3D: entry.append_array([node.mesh,node.material_override])
		if node is CollisionShape3D: entry.append_array([node.shape,node.disabled])
		if node is Light3D: entry.append_array([node.light_color,node.light_energy,node.light_specular,node.shadow_enabled,node.omni_range if node is OmniLight3D else 0.0])
		if node is Label3D: entry.append(node.text)
		result[node.get_instance_id()]=entry
	return result

func _transit_high_original(city: Node,hall: Node3D,originals: Dictionary) -> bool:
	return not city._transit_high_active and _transit_originals(city,hall)==originals and (city._transit_high_frames==null or not city._transit_high_frames.is_visible_in_tree())

func _actual_station_frame(mesh: ArrayMesh) -> int:
	check(mesh!=null and mesh.get_surface_count()==1,"Actual rounded fixture shared mesh missing.")
	if mesh==null or mesh.get_surface_count()!=1: return 0
	var bounds:=mesh.get_aabb()
	check(bounds.position.is_equal_approx(Vector3(-.71,-.07,-.255)) and bounds.size.is_equal_approx(Vector3(1.42,.14,.51)),"Shared frame exceeded measured fixture envelope.")
	var a:=mesh.surface_get_arrays(0)
	var vertices: PackedVector3Array=a[Mesh.ARRAY_VERTEX]
	var normals: PackedVector3Array=a[Mesh.ARRAY_NORMAL]
	var tangent: PackedFloat32Array=a[Mesh.ARRAY_TANGENT]
	var uv: PackedVector2Array=a[Mesh.ARRAY_TEX_UV]
	var indices: PackedInt32Array=a[Mesh.ARRAY_INDEX]
	check(vertices.size()==864 and normals.size()==864 and tangent.size()==3456 and uv.size()==864 and indices.size()==3600,"Actual four rounded rails geometry budget changed.")
	# Each compound frame consists of four closed rounded rail meshes. No
	# triangle may bridge the diffuser's open center or another rail.
	for rail in 4:
		var unique: Dictionary={}
		var edges: Dictionary={}
		var ids:=PackedInt32Array()
		var offset:=rail*216
		var curved:=0
		for i in range(offset,offset+216):
			var p:=vertices[i]
			var n:=normals[i]
			var t:=Vector3(tangent[i*4],tangent[i*4+1],tangent[i*4+2])
			check(p.is_finite() and n.is_finite() and t.is_finite() and absf(n.length()-1.0)<.002 and absf(t.length()-1.0)<.002 and absf(n.dot(t))<.002 and is_equal_approx(absf(tangent[i*4+3]),1.0),"Invalid fixture normal/tangent.")
			check(not (absf(p.x)<.6499 and absf(p.z)<.1899) and absf(p.y)<=.0701,"Fixture vertex blocks original diffuser center or extends vertically.")
			check((absf(p.z)>=.1949 and absf(p.x)<=.7101) if rail<2 else (absf(p.x)>=.6499 and absf(p.z)<=.1951),"Fixture vertex lies outside its own rail.")
			check(uv[i].is_finite() and uv[i].x>=-.00001 and uv[i].x<=1.00001 and uv[i].y>=-.00001 and uv[i].y<=1.00001,"Invalid fixture UV.")
			if absf(n.x)>.03 and absf(n.y)>.03 or absf(n.x)>.03 and absf(n.z)>.03 or absf(n.y)>.03 and absf(n.z)>.03: curved+=1
			var key:=Vector3i(roundi(p.x*100000),roundi(p.y*100000),roundi(p.z*100000))
			if not unique.has(key): unique[key]=unique.size()
			ids.append(unique[key])
		check(unique.size()==152 and curved>100,"Fixture rail lacks real rounded geometry.")
		for i in range(rail*900,(rail+1)*900,3):
			var x:=indices[i]
			var y:=indices[i+1]
			var z:=indices[i+2]
			if mini(x,mini(y,z))<offset or maxi(x,maxi(y,z))>=offset+216:
				check(false,"Fixture index bridges rails.");continue
			var cross: Vector3=(vertices[y]-vertices[x]).cross(vertices[z]-vertices[x])
			check(cross.length_squared()>1e-12 and cross.dot(normals[x]+normals[y]+normals[z])<0.0,"Degenerate or reversed fixture triangle.")
			for pair in [[ids[x-offset],ids[y-offset]],[ids[y-offset],ids[z-offset]],[ids[z-offset],ids[x-offset]]]:
				var edge:=Vector2i(mini(pair[0],pair[1]),maxi(pair[0],pair[1]))
				edges[edge]=edges.get(edge,0)+1
		for count in edges.values(): check(count==2,"Fixture rail is not a closed manifold.")
		check(unique.size()-edges.size()+300==2,"Fixture rail Euler invariant failed.")
	return vertices.size()*12+normals.size()*12+tangent.size()*4+uv.size()*8+indices.size()*4

func _transit_high_tests(archive: Node,camera: Camera3D,base: Environment) -> void:
	var original_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var city: Node=archive.city
	var hall: Node3D=city.get_node("TransitAnnex")
	var originals:=_transit_originals(city,hall)
	var registry:Dictionary=city.registry.duplicate(true)
	var kiosks:Dictionary=city.kiosks.duplicate(true)
	var prior_env:=camera.environment
	var prior_fov:=camera.fov
	var prior_aa:=root.msaa_3d
	var prior_background:=base.background_color
	var prior_light:=base.ambient_light_energy
	var lights:=hall.find_children("*","OmniLight3D",true,false)
	check(lights.size()==5 and city._transit_high_targets.size()==10 and city._transit_fixture_sources.size()==3,"Expected actual five station lights and exact lower hall targets.")
	check(city._transit_detail==null and city._transit_high_materials.is_empty() and city._transit_high_frames==null and archive._transit_quality_mode==0 and not archive._set_transit_quality(2),"Startup or hidden action allocated station quality resources.")
	archive._visit_city_approach(archive.City.TRANSIT_START)
	await process_frame
	await process_frame
	var pose: Transform3D=archive.walker.global_transform
	archive.directory_button.grab_focus()
	key(KEY_TAB)
	check(archive.lift_button.has_focus(),"Existing lift focus displaced.")
	key(KEY_TAB)
	var toggle:Button=archive.transit_detail_toggle
	check(toggle.has_focus() and toggle.text=="Station visuals: Original" and toggle.accessibility_name.contains("High detail"),"Accessible explicit three-mode station control missing.")
	for size: Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(toggle.get_global_rect()),"Station High detail control clipped.")
	toggle.grab_focus()
	key(KEY_ENTER)
	var old_wall:Node3D=city._transit_detail
	check(archive._transit_quality_mode==1 and toggle.text=="Station visuals: Wall detail" and old_wall.get_child_count()==20 and city._transit_high_frames==null,"First keyboard selection displaced existing Wall detail or allocated high.")
	var wall_children: Array=old_wall.get_children()
	var wall_materials: Dictionary={}
	var wall_meshes: Dictionary={}
	var wall_mats: Dictionary={}
	var wall_tris:=0
	for child: MeshInstance3D in wall_children:
		wall_materials[child]=child.material_override
		wall_meshes[child.mesh]=true
		wall_mats[child.material_override]=true
		wall_tris+=child.mesh.get_faces().size()/3
		var bounds:AABB=child.global_transform*child.mesh.get_aabb()
		check(bounds.position.x>=15.39 and bounds.end.x<=26.01 and bounds.position.y>=1.09 and bounds.end.y<=2.47 and bounds.position.z>=104.19 and bounds.end.z<=104.29,"Normal-mode old Wall detail left its exact wall envelope.")
	check(wall_children.size()==20 and wall_meshes.size()==3 and wall_mats.size()==2 and wall_tris==240,"Normal-mode old Wall kit changed its exact geometry/resources.")
	var wall_values:=[]
	for mat: StandardMaterial3D in wall_mats:wall_values.append([mat.albedo_color,mat.roughness,mat.metallic])
	check(wall_values.any(func(v):return v[0]==Color("#c6c9b5") and is_equal_approx(v[1],.34) and is_equal_approx(v[2],.08)) and wall_values.any(func(v):return v[0]==Color("#9b8862") and is_equal_approx(v[1],.47) and is_equal_approx(v[2],.55)),"Normal-mode old enamel/bronze values changed.")
	var start:=Time.get_ticks_msec()
	key(KEY_ENTER)
	print("TRANSIT_HIGH_CPU_RESOURCE_MS ",Time.get_ticks_msec()-start)
	var frames:Node3D=city._transit_high_frames
	var plans:Dictionary=city._transit_high_materials.duplicate()
	check(archive._transit_quality_mode==2 and toggle.text=="Station visuals: High detail" and city._transit_high_active and old_wall.get_children()==wall_children and frames!=null and frames.is_visible_in_tree() and frames.get_child_count()==3 and plans.size()==10,"High mode not mounted or old wall kit changed.")
	for child: MeshInstance3D in wall_children: check(child.material_override==wall_materials[child],"Old wall kit material overwritten.")
	var textures: Dictionary={}
	var by_kind: Dictionary={}
	for target: MeshInstance3D in plans:
		var material: StandardMaterial3D=plans[target]
		var spec: Dictionary=city._transit_high_targets[target]
		by_kind[spec.kind]=material
		check(target.material_override==material and material!=spec.original and target.mesh==spec.mesh and material.normal_enabled and material.uv1_world_triplanar and material.uv1_triplanar and material.shading_mode==BaseMaterial3D.SHADING_MODE_PER_PIXEL,"Actual station mapped material not applied.")
		for tex:Texture2D in [material.albedo_texture,material.roughness_texture,material.normal_texture]: textures[tex]=true
	var mesh: ArrayMesh=city._transit_frame_mesh
	var frame_mat: StandardMaterial3D=city._transit_frame_material
	check(frame_mat.normal_enabled and is_equal_approx(frame_mat.metallic,.58) and frame_mat.uv1_world_triplanar,"Actual brushed metal fixture response missing.")
	for tex:Texture2D in [frame_mat.albedo_texture,frame_mat.roughness_texture,frame_mat.normal_texture]: textures[tex]=true
	var bytes:=0
	for tex:Texture2D in textures:
		var image:=tex.get_image()
		check(image.has_mipmaps() and image.get_size()==Vector2i(256,256) and image.get_format()==Image.FORMAT_RGB8,"Station shared PBR map invalid.")
		bytes+=image.get_data().size()
	check(by_kind.size()==2 and textures.size()==9 and bytes==2359287,"Station reused three bounded PBR families incorrectly: "+str(bytes))
	var mesh_bytes:=_actual_station_frame(mesh)
	check(mesh_bytes==55872,"Unexpected fixture shared attribute/index byte budget: "+str(mesh_bytes))
	for frame: MeshInstance3D in frames.get_children():
		var box: AABB=frame.global_transform*frame.mesh.get_aabb()
		check(frame.mesh==mesh and frame.material_override==frame_mat and frame.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_OFF and frame.get_child_count()==0 and frame.position.x in [17.0,23.0,29.0] and absf(frame.position.z-97.5)<.001 and box.position.y>=3.7599 and box.end.y<=3.9001,"Actual lower ceiling frame changed light/fixture anchor or introduced non-visual child.")
	print("TRANSIT_HIGH_RESOURCES frame_instances=",frames.get_child_count()," triangles=",frames.get_child_count()*1200," mesh_array_bytes=",mesh_bytes," maps=",textures.size()," raw_mip_bytes=",bytes)
	check(hall.find_children("*","OmniLight3D",true,false)==lights and city.registry==registry and city.kiosks==kiosks and archive.walker.global_transform==pose,"High mode altered lights, registry, routes or visitor.")
	var after:=_transit_originals(city,hall)
	check(after.size()==originals.size(),"Original hall node ownership changed.")
	for id in originals:
		var expected: Array=originals[id]
		var found: Array=after.get(id,[])
		var object:=instance_from_id(id)
		if plans.has(object):
			check(found.size()==expected.size() and found.slice(0,4)==expected.slice(0,4) and found[4]==plans[object],"Mapped station material altered geometry/parent/pose.")
		else: check(found==expected,"Unregistered station node, collider or light changed.")
	archive._open_directory()
	check(_transit_high_original(city,hall,originals) and not old_wall.visible and not toggle.is_visible_in_tree(),"Modal did not synchronously restore station high visuals.")
	toggle.pressed.emit()
	check(not archive._set_transit_quality(0) and archive._transit_quality_mode==2,"Hidden modal stale control changed high profile.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(city._transit_high_active and city._transit_high_frames==frames and city._transit_high_materials==plans and old_wall.visible,"Modal return lost same high resources.")
	var foreign:=Camera3D.new()
	archive.add_child(foreign)
	foreign.make_current()
	await process_frame
	await process_frame
	check(_transit_high_original(city,hall,originals) and not toggle.is_visible_in_tree() and not archive._set_transit_quality(0),"Foreign camera inherited high mode or accepted stale choice.")
	camera.make_current()
	foreign.queue_free()
	await process_frame
	await process_frame
	check(city._transit_high_active and city._transit_high_frames==frames,"Original camera return failed.")
	archive._visit_city_approach(archive.City.LIFT_LOWER)
	key(KEY_F)
	await process_frame
	await process_frame
	check(archive.active_room=="transit_upper" and _transit_high_original(city,hall,originals) and not old_wall.visible and not toggle.is_visible_in_tree(),"Actual upper lift inherited lower-only materials/fixtures.")
	key(KEY_F)
	await process_frame
	await process_frame
	check(archive.active_room=="transit" and city._transit_high_active and city._transit_high_frames==frames and old_wall.visible,"Actual lower lift failed to resume quality.")
	archive._visit_city_approach(archive.City.BROADCAST_START)
	await process_frame
	await process_frame
	check(_transit_high_original(city,hall,originals) and not toggle.is_visible_in_tree(),"Broadcast inherited high Transit detail.")
	archive._visit_city_approach(archive.City.TRANSIT_START)
	await process_frame
	await process_frame
	check(city._transit_high_active and city._transit_high_frames==frames,"Station revisit lost same resources.")
	var saved_registry:Dictionary=city.registry
	city.registry={}
	toggle.pressed.emit()
	check(not archive._set_transit_quality(0),"Invalid registry accepted stale high choice.")
	await physics_frame
	await physics_frame
	await process_frame
	check(_transit_high_original(city,hall,originals) and not old_wall.visible and archive._transit_quality_mode==2,"Invalid registry retained high visuals.")
	city.registry=saved_registry
	await physics_frame
	await physics_frame
	await process_frame
	await process_frame
	check(city._transit_high_active and city._transit_high_frames==frames and archive.active_room=="transit","Valid registry return lost retained quality.")
	# An independent material replacement cannot be overwritten or leave a
	# partly applied high profile; the original wall kit stays available.
	var target: MeshInstance3D=plans.keys()[0]
	var independent:=StandardMaterial3D.new()
	target.material_override=independent
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==1 and city._transit_high_materials.is_empty() and city._transit_high_frames==null and target.material_override==independent and old_wall.visible,"Independent station material change was overwritten or partially retained.")
	target.material_override=city._transit_high_targets[target].original
	check(_transit_high_original(city,hall,originals),"Original hall did not restore after independent ownership refusal.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._transit_high_active,"Explicit new High detail after ownership refusal failed.")
	var old_group:Node3D=city._transit_high_frames
	var fixture:MeshInstance3D=old_group.get_child(0)
	fixture.position.x+=.01
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==1 and city._transit_high_frames==null and _transit_high_original(city,hall,originals),"Changed fixture ownership did not fail closed.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._transit_high_active,"New explicit high detail could not resume after fixture refusal.")
	var escaped:MeshInstance3D=city._transit_high_frames.get_child(0)
	escaped.reparent(hall,true)
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==1 and city._transit_high_frames==null and city._transit_frame_nodes.is_empty() and not is_instance_valid(escaped) and _transit_high_original(city,hall,originals),"Reparented owned fixture escaped release.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._transit_high_active,"Fresh high detail after reparent refusal failed.")
	var foreign_group:Node3D=city._transit_high_frames
	var foreign_frame:MeshInstance3D=foreign_group.get_child(0)
	var foreign_child:=Node3D.new()
	foreign_frame.add_child(foreign_child)
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==1 and city._transit_high_frames==null and city._transit_high_materials.is_empty() and city._transit_frame_nodes.is_empty() and is_instance_valid(foreign_child) and foreign_child.get_parent()==foreign_frame and not foreign_group.visible and foreign_frame.mesh==null and foreign_frame.material_override==null and not archive._set_transit_quality(2),"Foreign attached child was deleted, abandoned visual resources exposed or duplicate group accepted.")
	# The fixture's simulated other owner now removes its own subtree.
	foreign_group.queue_free()
	await process_frame
	await process_frame
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._transit_high_active,"Fresh high detail after foreign group cleanup failed.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==1 and city._transit_high_frames==null and city._transit_high_materials.is_empty() and _transit_high_original(city,hall,originals) and old_wall.visible and not archive._set_transit_quality(2),"Active low-power transition retained high or discarded old inexpensive wall mode.")
	toggle.grab_focus()
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==0 and city._transit_detail==null and not is_instance_valid(old_wall),"Low-power original cycle failed.")
	key(KEY_ENTER)
	check(archive._transit_quality_mode==1 and city._transit_detail!=null and city._transit_high_frames==null,"Low-power Wall detail no longer works.")
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==0 and city._transit_detail==null,"Low-power cycle did not skip unavailable high mode.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==0 and city._transit_high_frames==null,"Low-power return silently re-enabled high.")
	for invalid: Variant in [-1,3,1.0,true,null,"2"]:
		check(not archive._set_transit_quality(invalid),"Malformed quality selection accepted.")
	toggle.grab_focus()
	key(KEY_ENTER)
	key(KEY_ENTER)
	check(archive._transit_quality_mode==2 and city._transit_high_active,"Normal three-mode cycle failed high selection.")
	# Both existing contextual quality choices can coexist as bounded
	# session caches without altering the other room or its camera.
	var retained_station:Node3D=city._transit_high_frames
	var atrium_originals:=_atrium_originals(archive.atrium)
	archive._visit("atrium")
	await process_frame
	await process_frame
	check(_transit_high_original(city,hall,originals) and city._transit_high_frames==retained_station,"Atrium visit did not suspend and retain Transit cache.")
	archive.atrium_surface_toggle.grab_focus()
	key(KEY_ENTER)
	check(archive.atrium._surface_active and not city._transit_high_active,"Atrium High detail affected suspended station.")
	var atrium_plans:Dictionary=archive.atrium._surface_materials.duplicate()
	archive._visit_city_approach(archive.City.TRANSIT_START)
	await process_frame
	await process_frame
	check(city._transit_high_active and city._transit_high_frames==retained_station and not archive.atrium._surface_active and _atrium_originals(archive.atrium)==atrium_originals and archive.atrium._surface_materials==atrium_plans,"Station return lost independent suspended Atrium profile/cache.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==1 and not archive._atrium_surface_detail and archive.atrium._surface_materials.is_empty() and archive.atrium._bevel_meshes.is_empty() and city._transit_high_materials.is_empty() and city._transit_high_frames==null,"Low power did not release both selected high-detail caches.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	toggle.grab_focus()
	key(KEY_ENTER)
	check(archive._transit_quality_mode==2 and city._transit_high_active,"Explicit high re-enable after dual-cache low power failed.")
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==0 and city._transit_detail==null and city._transit_high_frames==null and city._transit_high_materials.is_empty() and city._transit_frame_mesh==null and city._transit_frame_material==null and city._transit_frame_nodes.is_empty() and _transit_high_original(city,hall,originals),"Original third-cycle reset did not release both high and Wall resources.")
	check(camera.environment==prior_env and camera.fov==prior_fov and root.msaa_3d==prior_aa and base.background_color==prior_background and base.ambient_light_energy==prior_light and city.registry==registry and city.kiosks==kiosks,"Existing world settings changed.")
	check(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists(archive.Traveler.CARD),"Station visuals wrote profile.")
	archive.queue_free()
	await process_frame
	await process_frame
	var reopened:Node=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	check(reopened._transit_quality_mode==0 and reopened.city._transit_detail==null and reopened.city._transit_high_frames==null,"Station quality persisted on scene restart.")
	OS.low_processor_usage_mode=original_low


func _central_original(city:Node) -> bool:
	for visual:MeshInstance3D in city._central_targets:
		var spec:Dictionary=city._central_targets[visual]
		if visual.material_override!=spec.original or visual.mesh!=spec.mesh or visual.global_transform!=spec.transform: return false
	for light:SpotLight3D in city._central_lights:
		if is_instance_valid(light) and light.visible: return false
	return not city._central_active

func _central_high_tests(archive:Node,camera:Camera3D,base:Environment) -> void:
	var old_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var city:Node=archive.city
	var targets:Dictionary=city._central_targets
	var toggle:Button=archive.central_surface_toggle
	var old_aa:=root.msaa_3d
	var old_fov:=camera.fov
	var old_bg:=base.background_color
	var old_energy:=base.ambient_light_energy
	var registry:Dictionary=city.registry.duplicate(true)
	var kiosks:Dictionary=city.kiosks.duplicate(true)
	check(targets.size()==20 and city._central_fixtures.size()==2 and city._central_materials.is_empty() and city._central_lights.is_empty() and not archive._set_central_surface_detail(true),"Startup allocated resources or stale hidden action accepted.")
	archive._visit("city")
	await process_frame
	await process_frame
	check(archive.active_room=="city" and toggle.is_visible_in_tree() and toggle.text=="City surfaces: Lightweight","Actual City route lacks quality control.")
	for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(toggle.get_global_rect()),"Central control clipped.")
	archive.archive_button.grab_focus()
	key(KEY_TAB)
	check(toggle.has_focus(),"Central quality not reachable after Archive.")
	key(KEY_TAB)
	check(archive.card_button.has_focus(),"Central quality trapped following focus.")
	key(KEY_TAB,true)
	check(toggle.has_focus(),"Reverse focus lost Central quality.")
	var pose:Transform3D=archive.walker.global_transform
	var facade_refs:Array=city.facade_materials.duplicate()
	var facade_colors:Array=[]
	for m:StandardMaterial3D in facade_refs: facade_colors.append(m.albedo_color)
	var collisions:=city.find_children("*","CollisionShape3D",true,false).size()
	var light_count:=city.find_children("*","Light3D",true,false).size()
	var wall:=Transform3D(Basis.IDENTITY,Vector3(17.95,.9,67))
	check(archive.walker.test_move(wall,Vector3.ZERO,null,.001,true),"Original wall collision absent.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(toggle.disabled and not archive._set_central_surface_detail(true) and city._central_materials.is_empty(),"Low power accepted high.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	toggle.grab_focus()
	var t:=Time.get_ticks_msec()
	key(KEY_ENTER)
	print("CITY_EXTERIOR_CPU_RESOURCE_MS ",Time.get_ticks_msec()-t)
	check(city._central_active and archive._central_surface_detail and toggle.text=="City surfaces: High detail","Explicit high selection failed.")
	var plans:Dictionary=city._central_materials.duplicate()
	var lights:Array=city._central_lights.duplicate()
	check(plans.size()==20 and lights.size()==2,"Expected exact20 targets and two lights.")
	var kinds:Dictionary={}
	var textures:Dictionary={}
	var reps:Dictionary={}
	for visual:MeshInstance3D in plans:
		var spec:Dictionary=targets[visual]
		var m:StandardMaterial3D=plans[visual]
		var kind:String=spec.kind
		kinds[kind]=kinds.get(kind,0)+1
		reps[kind]=m
		check(visual.material_override==m and visual.mesh==spec.mesh and visual.global_transform==spec.transform and m!=spec.original and m.shading_mode==BaseMaterial3D.SHADING_MODE_PER_PIXEL and m.normal_enabled and m.uv1_triplanar and m.uv1_world_triplanar and m.metallic==0.0 and m.roughness_texture_channel==BaseMaterial3D.TEXTURE_CHANNEL_RED,"Original geometry or PBR contract violated.")
		for map:Texture2D in [m.albedo_texture,m.roughness_texture,m.normal_texture]:
			if map!=null: textures[map]=true
	var bytes:=0
	for map:Texture2D in textures:
		var image:=map.get_image()
		check(image!=null and image.get_size()==Vector2i(256,256) and image.get_format()==Image.FORMAT_RGB8 and image.has_mipmaps(),"Actual mapped texture invalid.")
		bytes+=image.get_data().size()
	check(kinds=={"paving":1,"asphalt":1,"plaster":18} and textures.size()==9 and bytes==2359287,"Exterior profile budget mismatch "+str(kinds)+" bytes="+str(bytes))
	if reps.size()==3:
		check(reps.paving.albedo_texture.get_image().get_data()!=reps.asphalt.albedo_texture.get_image().get_data(),"Paving and asphalt identical.")
	for kind:String in reps:
		var generated:Dictionary=city.TransitSurfaces.maps(kind)
		var m:StandardMaterial3D=reps[kind]
		check(generated.albedo.get_data()==m.albedo_texture.get_image().get_data() and generated.roughness.get_data()==m.roughness_texture.get_image().get_data() and generated.normal.get_data()==m.normal_texture.get_image().get_data(),"Mounted map differs from deterministic source "+kind)
	var anchors:Dictionary={}
	for light:SpotLight3D in lights:
		anchors[roundi(light.position.x)]=true
		check(light.get_parent()==city and light.visible and is_equal_approx(absf(light.position.x),7.6) and is_equal_approx(light.position.y,4.98) and is_equal_approx(light.position.z,62.9) and (-light.global_transform.basis.z).is_equal_approx(Vector3.DOWN) and light.shadow_enabled and light.spot_range==6.0 and light.spot_angle==37.0 and light.light_color==Color("#f3dfbc") and light.light_energy==1.25 and light.get_child_count()==0,"Spotlight differs from fixed diffuser anchor.")
	check(anchors=={-8:true,8:true} and city.find_children("*","Light3D",true,false).size()==light_count+2 and city.find_children("*","CollisionShape3D",true,false).size()==collisions and archive.walker.global_transform==pose and archive.walker.test_move(wall,Vector3.ZERO,null,.001,true),"Added lights changed visitor/collision/resource count.")
	check(city.facade_materials==facade_refs,"High replaced seeded facade identity.")
	for i:int in facade_refs.size(): check(facade_refs[i].albedo_color==facade_colors[i],"High changed seeded facade color.")
	var old_seed:int=city.seed
	check(city.preview_layout((old_seed+1)%999999),"Seed preview failed.")
	check(city.facade_materials==facade_refs and city._central_active and city._central_materials==plans,"Seed preview rebuilt high plan.")
	check(city.preview_layout(old_seed),"Restore seed failed.")
	for i:int in facade_refs.size(): check(facade_refs[i].albedo_color==facade_colors[i],"Seed color failed to restore.")
	archive._toggle_city_atmosphere()
	archive._toggle_city_palette()
	archive._toggle_city_mist()
	check(archive.city_atmosphere.enabled() and archive.city_atmosphere.warm() and archive.city_atmosphere.mist() and camera.environment!=null and camera.environment.fog_enabled and city._central_active,"Clock/Hotel/mist changed or lost high.")
	archive._open_directory()
	check(_central_original(city) and city._central_materials==plans and not toggle.is_visible_in_tree() and not archive._set_central_surface_detail(false),"Modal failed synchronous suspension or stale signal accepted.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(city._central_active and city._central_lights==lights and city._central_materials==plans,"Modal return lost profile.")
	archive._toggle_overview()
	check(archive.city_overview.active() and _central_original(city) and not toggle.is_visible_in_tree(),"Overview retained high profile.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(city._central_active,"Overview return failed.")
	var foreign:=Camera3D.new()
	archive.add_child(foreign)
	foreign.make_current()
	await process_frame
	await process_frame
	check(_central_original(city) and not toggle.is_visible_in_tree() and foreign.environment==null,"Foreign camera inherited high.")
	camera.make_current()
	foreign.queue_free()
	await process_frame
	await process_frame
	check(city._central_active,"Original camera failed to restore profile.")
	archive._visit_city_approach(archive.City.TRANSIT_START)
	await process_frame
	await process_frame
	check(_central_original(city) and archive.active_room=="transit" and not toggle.is_visible_in_tree() and city._transit_high_materials.is_empty(),"Travel retained or duplicated Central high.")
	archive._visit("city")
	await process_frame
	await process_frame
	check(city._central_active and city._central_materials==plans,"Central return lost profile.")
	if plans.is_empty():
		OS.low_processor_usage_mode=old_low
		return
	var target:MeshInstance3D=plans.keys()[0]
	var independent:=StandardMaterial3D.new()
	target.material_override=independent
	await process_frame
	await process_frame
	check(not archive._central_surface_detail and city._central_materials.is_empty() and city._central_lights.is_empty() and target.material_override==independent,"Independent material overwritten or partial profile retained.")
	target.material_override=targets[target].original
	check(_central_original(city),"Original source restore failed.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._central_active,"Restart after ownership refusal failed.")
	if city._central_lights.is_empty():
		OS.low_processor_usage_mode=old_low
		return
	var escaped:SpotLight3D=city._central_lights[0]
	escaped.reparent(archive,true)
	await process_frame
	await process_frame
	check(not archive._central_surface_detail and not is_instance_valid(escaped) and _central_original(city),"Reparented light escaped owned teardown.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._central_active,"Fresh high after reparent refusal failed.")
	var retained:SpotLight3D=city._central_lights[0]
	var independent_child:=Node3D.new()
	retained.add_child(independent_child)
	await process_frame
	await process_frame
	check(is_instance_valid(independent_child) and independent_child.get_parent()==retained and not retained.visible and retained.light_energy==0.0 and not retained.shadow_enabled and city._central_materials.is_empty() and city._central_lights.is_empty() and not archive._set_central_surface_detail(true),"Foreign child destroyed, abandoned light enabled, or duplicate accepted.")
	retained.queue_free()
	await process_frame
	await process_frame
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._central_active,"Explicit high failed after foreign cleanup.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(not archive._central_surface_detail and city._central_materials.is_empty() and city._central_lights.is_empty() and _central_original(city) and toggle.disabled and not archive._set_central_surface_detail(true),"Low-power failed to release high.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	check(not archive._central_surface_detail and city._central_lights.is_empty(),"Return from low power silently enabled high.")
	for bad:Variant in [null,1,0,"true",[]]: check(not archive._set_central_surface_detail(bad),"Malformed quality accepted.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._central_active,"Fresh explicit high after low power failed.")
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(_central_original(city) and city._central_materials.is_empty() and city._central_lights.is_empty() and city.find_children("*","Light3D",true,false).size()==light_count,"Original reset retained resources.")
	check(root.msaa_3d==old_aa and camera.fov==old_fov and base.background_color==old_bg and base.ambient_light_energy==old_energy and city.registry==registry and city.kiosks==kiosks,"Original camera/world registry changed.")
	check(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists(archive.Traveler.CARD),"Exterior profile wrote persistent state.")
	archive.queue_free()
	await process_frame
	await process_frame
	var reopened:Node=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	check(not reopened._central_surface_detail and reopened.city._central_lights.is_empty() and reopened.city._central_materials.is_empty(),"Exterior quality persisted on restart.")
	OS.low_processor_usage_mode=old_low


func _curtain_original(city:Node) -> bool:
	for visual:MeshInstance3D in city._curtain_models:
		var spec:Dictionary=city._curtain_models[visual]
		if visual.mesh!=spec.mesh or visual.global_transform!=spec.transform: return false
		for j:int in spec.names.size():
			if visual.get_surface_override_material(j)!=null or visual.mesh.surface_get_material(j)!=spec.originals[j]: return false
	for lamp:OmniLight3D in city._curtain_lights:
		if lamp.shadow_enabled!=city._curtain_lights[lamp].shadow: return false
	return not city._curtain_high_active

func _curtain_high_tests(archive:Node,camera:Camera3D,base:Environment) -> void:
	var old_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var city:Node=archive.city
	var hall:Node3D=city.get_node("CurtainAnnex")
	var toggle:Button=archive.central_surface_toggle
	var old_fov:=camera.fov
	var old_aa:=root.msaa_3d
	var old_bg:=base.background_color
	var old_energy:=base.ambient_light_energy
	var registry:Dictionary=city.registry.duplicate(true)
	var kiosks:Dictionary=city.kiosks.duplicate(true)
	var collision_count:=hall.find_children("*","CollisionShape3D",true,false).size()
	var lights:=hall.find_children("*","OmniLight3D",true,false)
	check(city._curtain_models.size()==42 and city._curtain_lights.size()==3 and city._curtain_plans.is_empty() and lights.size()==5 and not archive._set_curtain_surface_detail(true),"Expected original asset/lights, no startup high resources.")
	var never_selected:OmniLight3D=city._curtain_lights.keys()[0]
	never_selected.shadow_enabled=true
	await process_frame
	await process_frame
	check(never_selected.shadow_enabled and city._curtain_plans.is_empty() and not city._curtain_high_active,"Never-selected profile overwrote independent shadow true.")
	archive._open_directory()
	archive._visit_curtain()
	await process_frame
	await process_frame
	check(archive.active_room=="curtain" and toggle.is_visible_in_tree() and toggle.text=="Curtain surfaces: Lightweight" and archive.ambience_controls.is_visible_in_tree(),"Actual Curtain route or shared quality/hum control unavailable.")
	check(never_selected.shadow_enabled and not archive._set_curtain_surface_detail(true) and never_selected.shadow_enabled,"Foreign shadow change was overwritten on entry or accepted high.")
	never_selected.shadow_enabled=false
	# Explicit lightweight clears the refusal label without acquiring shadows.
	check(archive._set_curtain_surface_detail(false),"Lightweight reset refused.")
	for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(toggle.get_global_rect()),"Curtain quality clipped.")
	archive.directory_button.grab_focus()
	key(KEY_TAB)
	check(archive.ambience_toggle.has_focus(),"Existing hum keyboard route changed.")
	archive.archive_button.grab_focus()
	key(KEY_TAB)
	check(toggle.has_focus(),"Curtain quality not reachable after Archive.")
	key(KEY_TAB)
	check(archive.card_button.has_focus(),"Curtain quality trapped following focus.")
	key(KEY_TAB,true)
	check(toggle.has_focus(),"Reverse focus lost Curtain quality.")
	var pose:Transform3D=archive.walker.global_transform
	var wall:=Transform3D(Basis.IDENTITY,Vector3(-33,.9,14))
	var bench:=Transform3D(Basis.IDENTITY,Vector3(-31,.9,16.5))
	check(archive.walker.test_move(wall,Vector3.ZERO,null,.001,true) and archive.walker.test_move(bench,Vector3.ZERO,null,.001,true),"Original wall/bench collision absent.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(toggle.disabled and not archive._set_curtain_surface_detail(true) and city._curtain_plans.is_empty(),"Low power accepted high.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	toggle.grab_focus()
	var t:=Time.get_ticks_msec()
	key(KEY_ENTER)
	print("CURTAIN_HIGH_CPU_RESOURCE_MS ",Time.get_ticks_msec()-t)
	check(city._curtain_high_active and archive._curtain_surface_detail and toggle.text=="Curtain surfaces: High detail" and not archive._set_central_surface_detail(true),"Curtain high failed or mislabeled Central action accepted.")
	var plans:Dictionary=city._curtain_plans.duplicate()
	var meshes:Dictionary={}
	var materials:Dictionary={}
	var textures:Dictionary={}
	var representatives:Dictionary={}
	var count:=0
	var triangles:=0
	var untouched:=0
	for visual:MeshInstance3D in city._curtain_models:
		var spec:Dictionary=city._curtain_models[visual]
		check(visual.mesh==spec.mesh and visual.global_transform==spec.transform and visual.mesh.get_faces().size()==spec.triangles*3,"Pinned mesh or pose changed.")
		triangles+=spec.triangles
		meshes[visual.mesh]=true
		for j:int in spec.names.size():
			var base_mat:StandardMaterial3D=spec.originals[j]
			check(visual.mesh.surface_get_material(j)==base_mat and base_mat.albedo_color==spec.colors[j] and base_mat.albedo_texture==null and not base_mat.emission_enabled,"Original shared asset material mutated.")
			var override:Material=visual.get_surface_override_material(j)
			if spec.names[j] in city.CURTAIN_KEEP:
				untouched+=1
				check(override==null,"Dark trim/plinth changed.")
				continue
			count+=1
			var m:=override as StandardMaterial3D
			if m==null:
				check(false,"Mapped surface absent.")
				continue
			var kind:="metal" if spec.names[j].ends_with("_Brass") else "fabric"
			representatives[kind]=m
			materials[m]=true
			check(m==plans[visual][j] and m!=base_mat and m.albedo_color==base_mat.albedo_color and m.normal_enabled and m.uv1_triplanar and m.uv1_world_triplanar and m.roughness_texture_channel==BaseMaterial3D.TEXTURE_CHANNEL_RED and m.shading_mode==BaseMaterial3D.SHADING_MODE_PER_PIXEL,"Physical material map/identity/color mismatch.")
			check(is_equal_approx(m.metallic,.58 if kind=="metal" else 0.0) and is_equal_approx(m.normal_scale,.8 if kind=="metal" else .35),"Fabric/brass physical response mismatch.")
			for map:Texture2D in [m.albedo_texture,m.roughness_texture,m.normal_texture]:
				if map!=null: textures[map]=true
	var bytes:=0
	for map:Texture2D in textures:
		var image:=map.get_image()
		check(image!=null and image.get_size()==Vector2i(256,256) and image.get_format()==Image.FORMAT_RGB8 and image.has_mipmaps(),"Actual mapped texture invalid.")
		bytes+=image.get_data().size()
	check(plans.size()==42 and count==210 and untouched==44 and triangles==11856 and meshes.size()==2 and materials.size()==10 and textures.size()==6 and bytes==1572858,"Exact Curtain budget mismatch "+str([count,untouched,triangles,meshes.size(),materials.size(),textures.size(),bytes]))
	for kind:String in representatives:
		var generated:Dictionary=city.TransitSurfaces.maps(kind)
		var m:StandardMaterial3D=representatives[kind]
		check(generated.albedo.get_data()==m.albedo_texture.get_image().get_data() and generated.roughness.get_data()==m.roughness_texture.get_image().get_data() and generated.normal.get_data()==m.normal_texture.get_image().get_data(),"Mounted map differs from deterministic source "+kind)
	var shadows:Array=[]
	for lamp:OmniLight3D in lights:
		check(lamp.get_parent()==hall and lamp.light_color==Color("#d4b5a0") and is_equal_approx(lamp.light_energy,.7) and lamp.omni_range==7.0,"Original light moved or changed.")
		if lamp.shadow_enabled: shadows.append(roundi(lamp.position.x))
	shadows.sort()
	check(shadows==[-39,-33,-27] and hall.find_children("*","OmniLight3D",true,false).size()==5 and hall.find_children("*","CollisionShape3D",true,false).size()==collision_count and archive.walker.global_transform==pose and archive.walker.test_move(wall,Vector3.ZERO,null,.001,true),"Shadow count, visitor or collision changed.")
	key(KEY_F)
	check(archive.curtain_panel.is_open() and _curtain_original(city) and city._curtain_plans==plans and not toggle.is_visible_in_tree() and not archive._set_curtain_surface_detail(false),"Physical journal did not suspend high or rejected stale action.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(city._curtain_high_active and city._curtain_plans==plans,"Journal close lost retained profile.")
	key(KEY_F)
	archive.curtain_panel.dream_seed.text="42"
	archive.curtain_panel.dream_button.grab_focus()
	key(KEY_ENTER)
	for j in 4: await physics_frame
	await process_frame
	check(archive.dream.running and archive.active_room=="dream" and _curtain_original(city) and not toggle.is_visible_in_tree() and archive.dream.find_children("*","OmniLight3D",true,false).is_empty(),"Finite Dream inherited high or failed actual entry.")
	key(KEY_ESCAPE)
	for j in 4: await physics_frame
	await process_frame
	check(not archive.dream.running and city._curtain_high_active,"Finite Dream return did not resume original theatre profile.")
	var foreign:=Camera3D.new()
	archive.add_child(foreign)
	foreign.make_current()
	await process_frame
	await process_frame
	check(_curtain_original(city) and not toggle.is_visible_in_tree(),"Foreign camera inherited Curtain profile.")
	camera.make_current()
	foreign.queue_free()
	await process_frame
	await process_frame
	check(city._curtain_high_active,"Original camera did not restore.")
	archive._visit("city")
	await process_frame
	await process_frame
	check(_curtain_original(city) and city._curtain_plans==plans and toggle.text=="City surfaces: Lightweight" and not archive._set_curtain_surface_detail(true),"Independent Central route retained Curtain visuals or stale action accepted.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._central_active and _curtain_original(city),"Central high affected suspended Curtain.")
	archive._visit_city_approach(city.CURTAIN_START)
	await process_frame
	await process_frame
	check(city._curtain_high_active and city._curtain_plans==plans and not city._central_active and toggle.text=="Curtain surfaces: High detail","Independent return lost profile or Central remained applied.")
	if plans.is_empty():
		OS.low_processor_usage_mode=old_low
		return
	var visual:MeshInstance3D=plans.keys()[0]
	var slot:int=plans[visual].keys()[0]
	var independent:=StandardMaterial3D.new()
	visual.set_surface_override_material(slot,independent)
	await process_frame
	await process_frame
	check(not archive._curtain_surface_detail and city._curtain_plans.is_empty() and visual.get_surface_override_material(slot)==independent and toggle.text.contains("retry high"),"Foreign override was overwritten or partial plan retained.")
	visual.set_surface_override_material(slot,null)
	check(_curtain_original(city),"Original material state not restored.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._curtain_high_active,"Explicit restart after independent change failed.")
	var changed:OmniLight3D=city._curtain_lights.keys()[0]
	changed.light_energy=.62
	await process_frame
	await process_frame
	check(_curtain_original(city) and is_equal_approx(changed.light_energy,.62) and city._curtain_plans.is_empty(),"Independent light change overwritten or retained high.")
	changed.light_energy=.7
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._curtain_high_active,"Retry after original light restored failed.")
	changed.shadow_enabled=false
	await process_frame
	await process_frame
	check(_curtain_original(city) and not changed.shadow_enabled and city._curtain_plans.is_empty(),"Independent false shadow overridden or other owned shadows retained.")
	changed.shadow_enabled=true
	await process_frame
	await process_frame
	check(changed.shadow_enabled and not city._curtain_high_active and city._curtain_plans.is_empty(),"Released profile overwrote later independent true shadow.")
	archive._visit("city")
	await process_frame
	await process_frame
	check(changed.shadow_enabled,"Released profile overwrote later independent shadow while in other room.")
	changed.shadow_enabled=false
	archive._visit_city_approach(city.CURTAIN_START)
	await process_frame
	await process_frame
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._curtain_high_active,"Explicit retry after shadow ownership release failed.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(not archive._curtain_surface_detail and not archive._central_surface_detail and city._curtain_plans.is_empty() and city._central_materials.is_empty() and city._central_lights.is_empty() and _curtain_original(city) and toggle.disabled and not archive._set_curtain_surface_detail(true),"Low power retained either selected cache.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	check(not archive._curtain_surface_detail and city._curtain_plans.is_empty(),"Low-power return silently enabled high.")
	for bad:Variant in [null,1,0,"true",[]]: check(not archive._set_curtain_surface_detail(bad),"Malformed quality accepted.")
	toggle.grab_focus()
	key(KEY_ENTER)
	check(city._curtain_high_active,"Fresh high after low power failed.")
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(_curtain_original(city) and city._curtain_plans.is_empty(),"Original reset retained mapped resources.")
	check(root.msaa_3d==old_aa and camera.fov==old_fov and base.background_color==old_bg and base.ambient_light_energy==old_energy and city.registry==registry and city.kiosks==kiosks,"Original camera/world state changed.")
	check(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists("user://curtain-journal-v1.txt"),"Curtain profile wrote persistent state.")
	archive.queue_free()
	await process_frame
	await process_frame
	var reopened:Node=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	check(not reopened._curtain_surface_detail and reopened.city._curtain_plans.is_empty(),"Curtain quality persisted on restart.")
	OS.low_processor_usage_mode=old_low

func _curtain_high_pin_tests(archive:Node) -> void:
	var args:=OS.get_cmdline_user_args()
	var old_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var city:Node=archive.city
	archive._visit_city_approach(city.CURTAIN_START)
	await process_frame
	await process_frame
	if "missing" in args:
		check(city._curtain_models.size()<42 and archive.central_surface_toggle.disabled and not archive._set_curtain_surface_detail(true) and _curtain_original(city) and city._curtain_plans.is_empty(),"Missing raw pin did not retain original fallback.")
	else:
		# Tests may alter only a disposable marked project copy.
		if FileAccess.get_file_as_string("res://.curtain-high-test-copy")!="disposable curtain high pin fixture":
			check(false,"Missing disposable marker.")
			OS.low_processor_usage_mode=old_low
			return
		var path:="res://seating_assets/CURTAIN_BANQUETTE.glb.raw" if "seat" in args else "res://curtain_assets/CURTAIN_DRAPE.glb.raw"
		check(archive._set_curtain_surface_detail(true) and city._curtain_high_active,"Legitimate initial pinned profile refused.")
		archive._open_directory()
		check(_curtain_original(city),"Modal did not suspend pin test profile.")
		var file:=FileAccess.open(path,FileAccess.READ_WRITE)
		if file==null:
			check(false,"Disposable pin mutation setup failed.")
			OS.low_processor_usage_mode=old_low
			return
		file.seek(file.get_length()-1)
		var old:=file.get_8()
		file.seek(file.get_length()-1)
		file.store_8(old^1)
		file.close()
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
		check(_curtain_original(city) and city._curtain_plans.is_empty() and not archive._curtain_surface_detail and archive.central_surface_toggle.text.contains("retry high") and not archive._set_curtain_surface_detail(true),"Tampered raw pin resumed stale cached high plan.")
	await _graphics_open(archive)
	var graphics:Control=archive.graphics_profile_panel
	graphics.high_button.grab_focus();key(KEY_ENTER)
	check(graphics.status.text.contains("High requested: 3 / 4 · active now: 0 / 4") and not archive._curtain_surface_detail and city._curtain_plans.is_empty() and _graphics_maps(archive).is_empty(),"Unified request accepted missing/tampered Curtain pin or allocated room early.")
	graphics.reset_button.grab_focus();key(KEY_ENTER)
	check(graphics.status.text.contains("High requested: 0 / 4"),"Pin-failure group reset failed.")
	OS.low_processor_usage_mode=old_low


func _graphics_open(archive:Node) -> void:
	archive._open_directory()
	await process_frame
	await process_frame
	# Existing first entry unchanged; new final entry is reachable in reverse.
	check(archive.directory_panel.get_child(2).get_child(0).has_focus(),"Directory initial focus changed.")
	key(KEY_TAB,true)
	check(archive.graphics_profile_entry.has_focus(),"Graphics not keyboard reachable from directory.")
	key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive.session_panel==archive.graphics_profile_panel and archive.graphics_profile_panel.is_open() and not archive.main_hud.visible,"Graphics did not open through existing review owner.")

func _graphics_active_count(archive:Node) -> int:
	return [archive.atrium._surface_active,archive.city._transit_high_active,archive.city._central_active,archive.city._curtain_high_active].count(true)

func _graphics_maps(archive:Node) -> Dictionary:
	var materials:Dictionary={}
	for m:StandardMaterial3D in archive.atrium._surface_materials.values(): materials[m]=true
	for m:StandardMaterial3D in archive.city._central_materials.values(): materials[m]=true
	for m:StandardMaterial3D in archive.city._transit_high_materials.values(): materials[m]=true
	if archive.city._transit_frame_material!=null: materials[archive.city._transit_frame_material]=true
	for slots:Dictionary in archive.city._curtain_plans.values():
		for m:StandardMaterial3D in slots.values(): materials[m]=true
	var maps:Dictionary={}
	for m:StandardMaterial3D in materials:
		for map:Texture2D in [m.albedo_texture,m.roughness_texture,m.normal_texture]:
			if map!=null: maps[map]=true
	return maps

func _graphics_profile_tests(archive:Node,camera:Camera3D,base:Environment) -> void:
	var old_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var city:Node=archive.city
	var panel:Control=archive.graphics_profile_panel
	var prior_fov:=camera.fov
	var prior_aa:=root.msaa_3d
	var prior_bg:=base.background_color
	var prior_energy:=base.ambient_light_energy
	var registry:Dictionary=city.registry.duplicate(true)
	var kiosks:Dictionary=city.kiosks.duplicate(true)
	check(not archive._set_graphics_profile(true) and _graphics_maps(archive).is_empty() and _graphics_active_count(archive)==0,"Hidden group request accepted or startup allocated maps.")
	archive._visit("atrium")
	await process_frame
	await process_frame
	check(archive._set_atrium_light_mode(1),"Existing independent warm accent mode unavailable.")
	var pose:Transform3D=archive.walker.global_transform
	for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		archive._open_directory()
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(archive.directory_panel.get_global_rect()) and root.get_visible_rect().encloses(archive.graphics_profile_entry.get_global_rect()),"Graphics entry clipped directory at "+str(size)+" "+str(archive.directory_panel.get_global_rect()))
		key(KEY_TAB,true)
		check(archive.graphics_profile_entry.has_focus(),"Graphics keyboard entry lost.")
		key(KEY_ENTER)
		await process_frame
		await process_frame
		for item:Control in [panel.status,panel.high_button,panel.reset_button,panel.remember_button,panel.close_button]:
			check(root.get_visible_rect().encloses(item.get_global_rect()),"Graphics controls clipped at "+str(size))
		check(panel.high_button.has_focus(),"Initial high request focus missing.")
		key(KEY_TAB)
		check(panel.reset_button.has_focus(),"Reset not keyboard reachable.")
		key(KEY_TAB)
		check(panel.remember_button.has_focus(),"Remember not keyboard reachable.")
		key(KEY_TAB)
		check(panel.close_button.has_focus(),"Back not keyboard reachable.")
		key(KEY_TAB)
		check(panel.high_button.has_focus(),"Settings focus ring did not wrap.")
		key(KEY_ESCAPE)
		await process_frame
		check(archive.directory_panel.visible and archive.graphics_profile_entry.has_focus(),"Back did not return exact directory focus.")
		key(KEY_ESCAPE)
		await process_frame
	await _graphics_open(archive)
	var reported:=RenderingServer.get_current_rendering_method()+" / "+RenderingServer.get_current_rendering_driver_name()
	check(panel.status.text.contains(reported) and panel.status.text.contains("Headless: no rendered output") and panel.status.text.contains("High requested: 0 / 4 · active now: 0 / 4"),"Actual renderer status or request/active distinction incorrect.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(panel.high_button.disabled and not archive._set_graphics_profile(true) and panel.status.text.contains("Low-power mode") and _graphics_maps(archive).is_empty() and panel.reset_button.has_focus(),"Low-power group preflight allocated/accepted high or lost safe focus.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	panel.high_button.grab_focus()
	key(KEY_ENTER)
	check(panel.status.text.contains("High requested: 4 / 4 · active now: 0 / 4") and archive._atrium_surface_detail and archive._transit_quality_mode==2 and archive._central_surface_detail and archive._curtain_surface_detail and _graphics_maps(archive).is_empty() and city._transit_detail==null and archive._atrium_light_mode==1 and archive.walker.global_transform==pose,"Unified request allocated early, claimed active, moved or changed independent lights.")
	var stale:Button=panel.high_button
	key(KEY_ESCAPE)
	stale.pressed.emit()
	check(archive.directory_panel.visible and archive.graphics_profile_entry.has_focus() and not archive._set_graphics_profile(false),"Stale hidden group control acted.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(archive.atrium._surface_active and _graphics_active_count(archive)==1 and _graphics_maps(archive).size()==12 and city._central_materials.is_empty() and city._transit_high_materials.is_empty() and city._curtain_plans.is_empty() and archive._atrium_light_mode==1,"First actual room did not lazily activate only its existing maps.")
	archive._visit("city")
	await process_frame
	await process_frame
	check(city._central_active and _graphics_active_count(archive)==1 and _graphics_maps(archive).size()==21 and city._transit_high_materials.is_empty() and city._curtain_plans.is_empty(),"Central did not lazily activate its nine maps.")
	archive._visit_city_approach(city.TRANSIT_START)
	await process_frame
	await process_frame
	check(city._transit_high_active and city._transit_detail!=null and _graphics_active_count(archive)==1 and _graphics_maps(archive).size()==30 and city._curtain_plans.is_empty(),"Transit high/Wall did not lazily activate only its own maps.")
	archive._visit_city_approach(city.CURTAIN_START)
	await process_frame
	await process_frame
	var images:=_graphics_maps(archive)
	var bytes:=0
	for map:Texture2D in images: bytes+=map.get_image().get_data().size()
	check(city._curtain_high_active and _graphics_active_count(archive)==1 and images.size()==36 and bytes==11796444,"All four bounded requests did not lazily mount correct actual maps: "+str([images.size(),bytes]))
	print("GRAPHICS_PROFILE_SHARED_MAPS ",images.size()," raw_mip_bytes=",bytes)
	images.clear()
	# One actual room manual override remains independent of the shared action.
	archive.central_surface_toggle.grab_focus()
	key(KEY_ENTER)
	await process_frame
	check(not archive._curtain_surface_detail and city._curtain_plans.is_empty() and archive._atrium_surface_detail and archive._central_surface_detail and archive._transit_quality_mode==2,"Manual Curtain override did not remain independent.")
	await _graphics_open(archive)
	check(panel.status.text.contains("High requested: 3 / 4 · active now: 0 / 4"),"Manual override not reflected in shared status.")
	var foreign:=Camera3D.new()
	archive.add_child(foreign)
	foreign.make_current()
	await process_frame
	await process_frame
	check(panel.status.text.contains("owner or view changed") and panel.high_button.disabled and panel.reset_button.disabled and not archive._set_graphics_profile(true) and not archive._set_graphics_profile(false),"Foreign view could change graphics flags.")
	camera.make_current()
	foreign.queue_free()
	await process_frame
	await process_frame
	check(not panel.high_button.disabled and panel.status.text.contains("High requested: 3 / 4"),"Original owner did not return.")
	panel.high_button.grab_focus();key(KEY_ENTER)
	check(panel.status.text.contains("High requested: 4 / 4 · active now: 0 / 4") and city._curtain_plans.is_empty(),"Shared request reallocated while settings tool owned view.")
	key(KEY_ESCAPE);key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(city._curtain_high_active and _graphics_active_count(archive)==1,"Returning to Curtain did not resume request.")
	key(KEY_F)
	archive.curtain_panel.dream_seed.text="42"
	archive.curtain_panel.dream_button.grab_focus();key(KEY_ENTER)
	for j:int in 4: await physics_frame
	await process_frame
	check(archive.dream.running and archive.active_room=="dream" and _graphics_active_count(archive)==0,"Unified request changed unsupported finite Dream visuals.")
	await _graphics_open(archive)
	check(panel.status.text.contains("High requested: 4 / 4 · active now: 0 / 4"),"Dream modal status claimed active high visuals.")
	key(KEY_ESCAPE);key(KEY_ESCAPE);key(KEY_ESCAPE)
	for j:int in 4: await physics_frame
	await process_frame
	check(not archive.dream.running and city._curtain_high_active and _graphics_active_count(archive)==1,"Dream return lost independent profile.")
	archive._visit_city_approach(city.TRANSIT_START)
	await process_frame
	await process_frame
	archive.transit_detail_toggle.grab_focus();key(KEY_ENTER);key(KEY_ENTER)
	await process_frame
	await process_frame
	check(archive._transit_quality_mode==1 and city._transit_detail!=null and not city._transit_high_active and city._transit_high_materials.is_empty(),"Existing inexpensive Wall mode displaced by global request.")
	await _graphics_open(archive)
	check(panel.status.text.contains("Wall detail (separate inexpensive mode)") and panel.status.text.contains("High requested: 3 / 4"),"Shared status hid independent Wall selection.")
	panel.reset_button.grab_focus();key(KEY_ENTER)
	check(panel.status.text.contains("High requested: 0 / 4 · active now: 0 / 4") and archive._transit_quality_mode==1 and archive._atrium_light_mode==1 and _graphics_maps(archive).is_empty() and archive.atrium._bevel_meshes.is_empty() and city._transit_high_frames==null and city._central_lights.is_empty(),"Reset retained high resources or changed independent Wall/accent choices.")
	var kept_wall:Node3D=city._transit_detail
	key(KEY_ESCAPE);key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(city._transit_detail==kept_wall and kept_wall.visible and archive._transit_quality_mode==1,"Wall did not remain available after reset.")
	await _graphics_open(archive)
	panel.high_button.grab_focus();key(KEY_ENTER)
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(panel.high_button.disabled and panel.status.text.contains("High requested: 0 / 4") and _graphics_maps(archive).is_empty() and archive._transit_quality_mode==1 and archive._atrium_light_mode==1,"Low-power did not clear unvisited requests or preserve inexpensive settings.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	check(panel.status.text.contains("High requested: 0 / 4") and not archive._atrium_surface_detail and not archive._central_surface_detail,"Leaving low power silently resumed high.")
	city.registry={}
	panel.high_button.grab_focus();key(KEY_ENTER)
	check(panel.status.text.contains("High requested: 1 / 4 · active now: 0 / 4") and panel.status.text.contains("Central: unavailable") and panel.status.text.contains("Curtain: unavailable") and archive._atrium_surface_detail and not archive._central_surface_detail and not archive._curtain_surface_detail,"Missing routes misreported high request or applied unsupported resources.")
	panel.reset_button.grab_focus();key(KEY_ENTER)
	city.registry=registry
	for bad:Variant in [1,0,null,"true",[]]: check(not archive._set_graphics_profile(bad),"Malformed request accepted.")
	key(KEY_ESCAPE);key(KEY_ESCAPE)
	await process_frame
	await process_frame
	check(_graphics_active_count(archive)==0 and _graphics_maps(archive).is_empty() and city.registry==registry and city.kiosks==kiosks and camera.fov==prior_fov and root.msaa_3d==prior_aa and base.background_color==prior_bg and base.ambient_light_energy==prior_energy,"Graphics changed existing operational/camera state.")
	check(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists("user://curtain-journal-v1.txt") and not FileAccess.file_exists("user://display-v1.json"),"Group request saved state without Remember.")
	archive.queue_free()
	await process_frame
	await process_frame
	var reopened:Node=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	check(not reopened._atrium_surface_detail and reopened._transit_quality_mode==0 and not reopened._central_surface_detail and not reopened._curtain_surface_detail and _graphics_maps(reopened).is_empty(),"Group request persisted on restart.")
	OS.low_processor_usage_mode=old_low


func _atrium_terrazzo_fallback_tests(archive:Node) -> void:
	var args:=OS.get_cmdline_user_args()
	var old_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var atrium:Node=archive.atrium
	var toggle:Button=archive.atrium_surface_toggle
	var originals:=_atrium_originals(atrium)
	check(atrium._terrazzo_texels==0 and atrium._surface_materials.is_empty(),"Fallback test allocated maps at startup.")
	archive._visit("atrium")
	await process_frame
	await process_frame
	var tamper:="tamper" in args
	toggle.grab_focus();key(KEY_ENTER)
	if tamper:
		check(atrium._surface_active and atrium._terrazzo_texels==512 and toggle.text.contains("512"),"Actual initial verified baked map missing.")
		if FileAccess.get_file_as_string("res://.atrium-terrazzo-test-copy")!="disposable terrazzo pin fixture":
			check(false,"Missing disposable project marker.")
			OS.low_processor_usage_mode=old_low
			return
		var field:=""
		for f:String in ["albedo","roughness","normal","manifest"]:
			if f in args: field=f
		if field.is_empty():
			check(false,"Missing fixed tamper field.")
			OS.low_processor_usage_mode=old_low
			return
		var pin:Dictionary=atrium.TerrazzoPack.MANIFEST if field=="manifest" else atrium.TerrazzoPack.MAPS[field]
		var path:String=atrium.TerrazzoPack.BASE+pin.file
		var original_maps:Dictionary=atrium._surface_materials.duplicate()
		archive._open_directory()
		check(_surface_matches_original(archive,originals),"Tamper fixture modal did not restore original.")
		var file:=FileAccess.open(path,FileAccess.READ_WRITE)
		if file==null:
			check(false,"Disposable pin write unavailable.")
			OS.low_processor_usage_mode=old_low
			return
		file.seek(file.get_length()-1)
		var previous:=file.get_8()
		file.seek(file.get_length()-1);file.store_8(previous^1);file.close()
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
		check(atrium._surface_active and atrium._surface_materials!=original_maps and not atrium.TerrazzoPack.pins_current(),"Cached 512 material survived altered raw pin on resume.")
		original_maps.clear()
		# Restore only marked test fixture bytes, then explicit reset/retry.
		file=FileAccess.open(path,FileAccess.READ_WRITE)
		if file==null:
			check(false,"Disposable pin restoration unavailable.")
			OS.low_processor_usage_mode=old_low
			return
		file.seek(file.get_length()-1);file.store_8(previous);file.close()
		check(atrium.TerrazzoPack.pins_current(),"Exact pin restoration failed.")
	else:
		check(not atrium.TerrazzoPack.pins_current(),"Missing/linked fixture unexpectedly passed pins.")
	check(atrium._surface_active and archive._atrium_surface_detail and atrium._terrazzo_texels==256 and toggle.text.contains("256 fallback") and toggle.accessibility_name.contains("256-square fallback") and toggle.tooltip_text.contains("256-square"),"Fallback not physically mounted or resolution not truthful.")
	var materials:Dictionary=atrium._surface_materials
	var textures:Dictionary={}
	var baseline:Dictionary=atrium.Surfaces.maps("terrazzo")
	for target:MeshInstance3D in materials:
		var m:StandardMaterial3D=materials[target]
		for texture:Texture2D in [m.albedo_texture,m.roughness_texture,m.normal_texture]:
			textures[texture]=true
		if atrium._surface_targets[target].kind=="terrazzo":
			check(m.albedo_texture.get_image().get_data()==baseline.albedo.get_data() and m.roughness_texture.get_image().get_data()==baseline.roughness.get_data() and m.normal_texture.get_image().get_data()==baseline.normal.get_data(),"Fallback differed from original procedural bytes.")
	var bytes:=0
	for texture:Texture2D in textures:
		check(texture.get_width()==256 and texture.get_height()==256,"Fallback contained a partial 512 family.")
		bytes+=texture.get_image().get_data().size()
	check(textures.size()==12 and bytes==3145716 and atrium._bevel_meshes.size()==21 and materials.size()==64,"Fallback displaced existing other surfaces or bevel geometry.")
	for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(toggle.get_global_rect()),"Actual fallback label clipped.")
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	check(_surface_matches_original(archive,originals) and atrium._surface_materials.is_empty() and atrium._bevel_meshes.is_empty() and atrium._terrazzo_texels==0 and toggle.disabled,"Low-power fallback did not restore exact originals.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	check(not archive._atrium_surface_detail and atrium._surface_materials.is_empty(),"Low power return enabled fallback.")
	toggle.grab_focus();key(KEY_ENTER)
	check(atrium._surface_active and atrium._terrazzo_texels==(512 if tamper else 256),"Explicit retry did not use restored verified family or original fallback.")
	key(KEY_ENTER)
	check(_surface_matches_original(archive,originals) and atrium._surface_materials.is_empty() and atrium._terrazzo_texels==0,"Explicit reset retained fallback/512 resources.")
	OS.low_processor_usage_mode=old_low
