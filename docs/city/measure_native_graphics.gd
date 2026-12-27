extends SceneTree
## External source-only native benchmark. No production entry point or desktop capture.
const SIZE := Vector2i(960,600)
const WARMUP := 60
const SAMPLES := 240
const MARKER := "user://native-graphics-proof.marker"
const SOFTWARE := ["llvmpipe","softpipe","swiftshader","lavapipe","swrast","software","gdi generic","basic render driver","warp","osmesa","dummy"]
var archive: Node
var scope_lost := false
var camera_pose: Transform3D
var method := ""
var driver := ""
var captures := false
var deadline: int

func _initialize() -> void:
	call_deferred("_run")

func _refuse(reason: String) -> void:
	# Fixed categories, not raw OS errors, path, adapter or profile contents.
	print("NATIVE_GRAPHICS_REFUSED ",reason)
	quit(2)

static func profile_checked() -> bool:
	var expected := OS.get_environment("LIMINAL_GRAPHICS_QA_PROFILE").simplify_path()
	var nonce := OS.get_environment("LIMINAL_GRAPHICS_QA_NONCE")
	if expected.is_empty() or not expected.is_absolute_path() or nonce.length()!=32: return false
	for c in nonce:
		if not "0123456789abcdef".contains(c): return false
	if OS.get_user_data_dir().replace("\\","/").simplify_path()!=expected.replace("\\","/"): return false
	var folder := DirAccess.open("user://")
	if folder==null or folder.is_link("native-graphics-proof.marker"): return false
	var f := FileAccess.open(MARKER,FileAccess.READ)
	if f==null or f.get_length()!=32 or f.get_buffer(32).get_string_from_ascii()!=nonce: return false
	# Engine logs may be created at launch. No source scene identity/data may
	# already exist. The wrapper uses a fresh temp directory per run.
	for name in folder.get_files():
		if name!="native-graphics-proof.marker": return false
	for name in folder.get_directories():
		if name!="logs": return false
	return true

func _label(value: String) -> Variant:
	var clean := value.strip_edges()
	if clean.is_empty() or clean.length()>160: return null
	for i in clean.length():
		if clean.unicode_at(i)<32 or clean.unicode_at(i)>126: return null
	return clean

func _forbidden_launch() -> bool:
	for arg in OS.get_cmdline_args():
		for option in ["--fixed-fps","--frame-delay","--write-movie","--disable-render-loop","--max-fps","--gpu-profile","--headless"]:
			if arg==option or arg.begins_with(option+"="): return true
	return false

func _window_ok() -> bool:
	var texture := root.get_texture()
	return root.visible and root.has_focus() and root.mode==Window.MODE_WINDOWED and root.size==SIZE and DisplayServer.window_get_size()==SIZE and texture!=null and texture.get_size()==Vector2(SIZE) and not OS.low_processor_usage_mode

static func enter_atrium(scene: Node) -> bool:
	scene._open_directory()
	var entry: Button=scene.directory_panel.get_child(2).get_child(0)
	if not entry.is_visible_in_tree() or entry.text!="Visit Central Atrium": return false
	entry.pressed.emit()
	return true

static func quality_state(scene: Node,high: bool) -> bool:
	if scene.active_room!="atrium" or not scene.walker.position.is_equal_approx(scene.Atrium.START) or not scene.walker.rotation.is_zero_approx(): return false
	if not is_equal_approx(scene.first_person_camera.fov,scene.default_first_person_fov) or not scene.first_person_camera.rotation_degrees.is_equal_approx(Vector3(-8,0,0)): return false
	var atrium: Node=scene.atrium
	if atrium._surface_targets.size()!=64 or atrium._bevel_targets.size()!=21: return false
	if not high:
		for target in atrium._surface_targets:
			if target.material_override!=atrium._surface_targets[target].original: return false
		for target in atrium._bevel_targets:
			if target.mesh!=atrium._bevel_targets[target].original: return false
		return not scene._atrium_surface_detail and not atrium._surface_active and atrium._terrazzo_texels==0
	if not scene._atrium_surface_detail or not atrium._surface_active or atrium._terrazzo_texels!=512 or atrium._surface_materials.size()!=64 or atrium._bevel_meshes.size()!=21: return false
	var shared_meshes := {}
	for target in atrium._bevel_meshes:
		var mesh: Mesh=atrium._bevel_meshes[target]
		if target.mesh!=mesh or mesh==atrium._bevel_targets[target].original: return false
		shared_meshes[mesh]=true
	if shared_meshes.size()!=5: return false
	for target in atrium._surface_materials:
		var mat: StandardMaterial3D=atrium._surface_materials[target]
		if target.material_override!=mat or mat==atrium._surface_targets[target].original: return false
		var expected_size:=512 if atrium._surface_targets[target].kind=="terrazzo" else 256
		for texture in [mat.albedo_texture,mat.roughness_texture,mat.normal_texture]:
			if texture==null or texture.get_size()!=Vector2(expected_size,expected_size): return false
	return true

func _scene_ok(high: bool) -> bool:
	if scope_lost or not _window_ok() or Time.get_ticks_usec()>deadline: return false
	if RenderingServer.get_current_rendering_method()!=method or RenderingServer.get_current_rendering_driver_name()!=driver: return false
	if not is_instance_valid(archive) or archive.active_room!="atrium" or not archive.signed_in.is_empty() or not archive._atrium_lighting_available(): return false
	if archive.city_overview.active() or archive.dream.running or archive.expedition.running: return false
	if root.get_camera_3d()!=archive.first_person_camera or not archive.first_person_camera.global_transform.is_equal_approx(camera_pose): return false
	if archive.observer_request!=null or archive.crew_live_request!=null or archive.update_checker.waiting: return false
	if archive.atrium._surface_targets.size()!=64 or archive.atrium._bevel_targets.size()!=21 or archive.atrium._accent_lights!=null: return false
	if high:
		return archive._atrium_surface_detail and archive.atrium._surface_active and archive.atrium._terrazzo_texels==512 and archive.atrium_surface_toggle.text=="Surfaces: High detail · 512" and archive.atrium._surface_materials.size()==64 and archive.atrium._bevel_meshes.size()==21
	return not archive._atrium_surface_detail and not archive.atrium._surface_active and archive.atrium._terrazzo_texels==0 and archive.atrium_surface_toggle.text=="Surfaces: Lightweight" and archive.atrium._surface_materials.is_empty() and archive.atrium._bevel_meshes.is_empty()

func _capture(high: bool) -> bool:
	if not captures or not _scene_ok(high): return false
	var texture := root.get_texture()
	if texture==null: return false
	var img := texture.get_image()
	if img==null or img.is_empty() or img.get_size()!=SIZE: return false
	# Sample the world below HUD. A blank/stale flat target is not visual proof.
	var colors := {}
	for y in range(320,570,13):
		for x in range(40,920,13):
			colors[img.get_pixel(x,y).to_rgba32()]=true
	if colors.size()<16 or not _scene_ok(high): return false
	var name := "high512.png" if high else "original.png"
	if FileAccess.file_exists("user://"+name) or DirAccess.dir_exists_absolute("user://"+name): return false
	return img.save_png("user://"+name)==OK and _scene_ok(high)

func _phase(high: bool) -> Dictionary:
	deadline=Time.get_ticks_usec()+35_000_000
	# Real post-draw signals only; never use process delta or simulated fixed FPS.
	for _i in WARMUP:
		await RenderingServer.frame_post_draw
		if not _scene_ok(high): return {}
	var values: Array[int]=[]
	var last := Time.get_ticks_usec()
	var frame := Engine.get_frames_drawn()
	for _i in SAMPLES:
		await RenderingServer.frame_post_draw
		var now := Time.get_ticks_usec()
		var drawn := Engine.get_frames_drawn()
		if not _scene_ok(high) or drawn!=frame+1 or now<=last or now-last>10_000_000: return {}
		values.append(now-last)
		last=now
		frame=drawn
	var counters := {}
	# These are actual engine last-frame totals, not GPU time/VRAM. Omit
	# unavailable/nonpositive counters rather than inventing measurements.
	for pair in [["objects",RenderingServer.RENDERING_INFO_TOTAL_OBJECTS_IN_FRAME],["primitives",RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME],["draw_calls",RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME]]:
		var n:=RenderingServer.get_rendering_info(pair[1])
		if n>0: counters[pair[0]]=n
	if not quality_state(archive,high): return {}
	if captures and not _capture(high): return {}
	return {"intervals_us":values,"last_frame_counters":counters}

func _run() -> void:
	# Refuse before loading, instantiating or reading any original scene/profile.
	if DisplayServer.get_name()=="headless":
		_refuse("headless")
		return
	var args := OS.get_cmdline_user_args()
	if args not in [["native-graphics-proof"],["native-graphics-proof","capture-viewport"]] or _forbidden_launch() or not profile_checked():
		_refuse("isolated-scope")
		return
	captures=args.size()==2
	method=RenderingServer.get_current_rendering_method()
	driver=RenderingServer.get_current_rendering_driver_name()
	var adapter: Variant=_label(RenderingServer.get_video_adapter_name())
	var vendor: Variant=_label(RenderingServer.get_video_adapter_vendor())
	if method not in ["gl_compatibility","forward_plus"] or method!=OS.get_environment("LIMINAL_GRAPHICS_QA_RENDERER") or driver.is_empty() or adapter==null or driver=="dummy":
		_refuse("renderer-unavailable")
		return
	var description := (str(adapter)+" "+str(vendor)+" "+driver).to_lower()
	for word in SOFTWARE:
		if description.contains(word):
			_refuse("software-renderer")
			return
	if OS.low_processor_usage_mode:
		_refuse("low-power")
		return
	# Allow native window startup a short bounded interval to receive focus.
	deadline=Time.get_ticks_usec()+5_000_000
	while not _window_ok() and Time.get_ticks_usec()<deadline:
		await process_frame
	if not _window_ok():
		_refuse("window-scope")
		return
	root.focus_exited.connect(func(): scope_lost=true)
	root.size_changed.connect(func(): scope_lost=true)
	var packed: PackedScene=load("res://archive.tscn")
	if packed==null:
		_refuse("scene-unavailable")
		return
	archive=packed.instantiate()
	root.add_child(archive)
	await process_frame
	# Same existing directory entry and registered quality button signal as
	# conventional user route, no separate model or renderer scene.
	if not enter_atrium(archive):
		_refuse("route-unavailable")
		return
	await process_frame
	await physics_frame
	await process_frame
	# The benchmark owns only this synthetic scene; disable interactive GUI
	# and scene input while timing. Existing scene physics/rendering still run.
	root.gui_disable_input=true
	archive.set_process_input(false)
	camera_pose=archive.first_person_camera.global_transform
	deadline=Time.get_ticks_usec()+35_000_000
	if not _scene_ok(false) or not quality_state(archive,false):
		_refuse("original-state")
		return
	var original:=await _phase(false)
	if original.is_empty():
		_refuse("original-interrupted")
		return
	archive.atrium_surface_toggle.pressed.emit()
	await process_frame
	deadline=Time.get_ticks_usec()+35_000_000
	if not _scene_ok(true) or not quality_state(archive,true):
		_refuse("high512-unavailable")
		return
	var high:=await _phase(true)
	if high.is_empty():
		_refuse("high512-interrupted")
		return
	# Original profile is still empty; screenshots are the only optional
	# explicit local files. Avoid emitting path, username or arbitrary logs.
	for name in DirAccess.get_files_at("user://"):
		if name!="native-graphics-proof.marker" and not (captures and name in ["original.png","high512.png"]):
			_refuse("unexpected-profile-write")
			return
	for name in DirAccess.get_directories_at("user://"):
		if name!="logs":
			_refuse("unexpected-profile-write")
			return
	var refresh := DisplayServer.screen_get_refresh_rate(root.current_screen)
	print("NATIVE_GRAPHICS_RAW ",JSON.stringify({"schema":"liminal-native-graphics-raw/1","platform":OS.get_name(),"display_server":DisplayServer.get_name(),"method":method,"driver":driver,"adapter":adapter,"vendor":vendor,"api_version":_label(RenderingServer.get_video_adapter_api_version()),"width":SIZE.x,"height":SIZE.y,"refresh_hz":refresh if is_finite(refresh) and refresh>0 else null,"vsync":DisplayServer.window_get_vsync_mode(),"max_fps":Engine.max_fps,"captures":captures,"original":original,"high512":high}))
	quit(0)
