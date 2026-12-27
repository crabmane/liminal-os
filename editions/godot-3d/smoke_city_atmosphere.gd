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
	check(archive._atrium_surface_detail and archive.atrium._surface_active and toggle.text=="Surfaces: High detail" and archive.atrium._accent_lights==null,"Explicit high detail failed or duplicated lights.")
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
		for tex: Texture2D in [m.albedo_texture,m.normal_texture,m.roughness_texture]:
			check(tex!=null and tex.get_width()==256 and tex.get_height()==256,"Actual map missing or unbounded.")
			if tex==null or textures.has(tex): continue
			textures[tex]=true
			var image:=tex.get_image()
			check(image!=null and image.get_format()==Image.FORMAT_RGB8 and image.has_mipmaps() and image.get_size()==Vector2i(256,256),"Real map bytes/mips missing.")
			if image==null: continue
			bytes+=image.get_data().size()
	check(kinds.size()==4 and textures.size()==12 and bytes==3145716,"Expected exactly four shared 3-map families and bounded mip bytes: "+str(bytes))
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
		for y in range(0,256,7):
			for x in range(0,256,9):
				var rv:=rough.get_pixel(x,y).r
				low=minf(low,rv)
				high=maxf(high,rv)
				var n:=normals.get_pixel(x,y)
				normal_variation=maxf(normal_variation,absf(n.r-.5)+absf(n.g-.5))
		check(high-low>.025 and normal_variation>.006,"Flat roughness or normal detail for "+kind)
	var regenerated: Dictionary=archive.Atrium.Surfaces.maps("terrazzo")
	check(regenerated.albedo.get_data()==kinds.terrazzo.albedo_texture.get_image().get_data() and regenerated.normal.get_data()==kinds.terrazzo.normal_texture.get_image().get_data() and regenerated.roughness.get_data()==kinds.terrazzo.roughness_texture.get_image().get_data(),"Original procedural maps are not deterministic.")
	check(regenerated.albedo.get_pixel(0,0).r < regenerated.albedo.get_pixel(90,90).r and regenerated.roughness.get_pixel(0,0).r > regenerated.roughness.get_pixel(90,90).r,"Polished terrazzo lost its recessed less-polished grout.")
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
	check(archive.transit_detail_toggle.has_focus() and archive.transit_detail_toggle.text=="Station walls: Original","Detail keyboard route missing.")
	for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(archive.transit_detail_toggle.get_global_rect()) and root.get_visible_rect().encloses(archive.lift_button.get_global_rect()),"Station quality/lift overflow.")
	var nodes_before:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_before:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	key(KEY_ENTER)
	var group:Node3D=archive.city._transit_detail
	check(group!=null and group.is_visible_in_tree() and group.get_parent()==hall and archive._transit_detail_enabled,"Detail not mounted by explicit keyboard toggle.")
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
