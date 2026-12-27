extends SceneTree
## Actual existing Atrium mesh, physical keyboard control and shared radio player.
const Assets=preload("res://city_assets.gd")
const RadioAsset=preload("res://lounge_radio_asset.gd")
const Radio=preload("res://dream_radio.gd")
const Atrium=preload("res://atrium.gd")
const City=preload("res://city.gd")
var failures:=PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok:bool,why:String) -> void:
	if not ok: failures.append(why)

func key(code:Key,ctrl:=false,modifier:Key=KEY_NONE) -> void:
	for down in [true,false]:
		var e:=InputEventKey.new()
		e.keycode=code
		e.physical_keycode=code
		e.ctrl_pressed=ctrl or modifier==KEY_CTRL
		e.alt_pressed=modifier==KEY_ALT
		e.meta_pressed=modifier==KEY_META
		e.shift_pressed=modifier==KEY_SHIFT
		e.pressed=down
		root.push_input(e,true)

func tamper(scene:PackedScene) -> bool:
	if FileAccess.get_file_as_string("res://.radio-test-copy")!="disposable radio cache fixture": return false
	var file:=FileAccess.open(RadioAsset.PATH,FileAccess.READ_WRITE)
	if file==null or file.get_length()!=RadioAsset.EXPECTED.bytes: return false
	file.seek(file.get_length()-1)
	var old:=file.get_8()
	file.seek(file.get_length()-1)
	file.store_8(old^1)
	file.close()
	return Assets.scenes.get(RadioAsset.ID)==scene and RadioAsset.load_radio()==null

func _test() -> void:
	var modes:=OS.get_cmdline_user_args()
	var refused:bool="invalid" in modes or "missing" in modes or "cache-tamper" in modes
	need(Assets.ASSETS.size()==4 and Assets.verify_asset(RadioAsset.ID).is_empty() and Assets.load_model(RadioAsset.ID)==null,"Radio appeared in old Retail catalog.")
	var model_scene:=RadioAsset.load_radio()
	if "cache-tamper" in modes:
		need(model_scene!=null and tamper(model_scene),"Cached changed radio bytes not refused.")
	else:
		need((model_scene==null)==refused,"Radio pin result incorrect.")
	var host:Node=(load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(host)
	await physics_frame
	await physics_frame
	var atrium:Node3D=host.atrium
	var model:=atrium.get_node_or_null("LoungeRadio") as Node3D
	need((model==null)==refused,"Actual radio mount or legacy fallback incorrect.")
	var bench:MeshInstance3D
	var bench_body:StaticBody3D
	for child in atrium.get_children():
		if child is MeshInstance3D and child.position.is_equal_approx(Vector3(-6.8,.52,20)): bench=child
		if child is StaticBody3D and child.position.is_equal_approx(Vector3(-6.8,.24,20)): bench_body=child
	need(bench!=null and bench.visible and bench.mesh is BoxMesh and bench.mesh.size.is_equal_approx(Vector3(2.2,.07,.64)) and bench.material_override.albedo_color.is_equal_approx(Color("#af9b77")),"Original bench top altered.")
	if bench_body!=null:
		var box:=bench_body.get_child(1) as CollisionShape3D
		need(box!=null and not box.disabled and box.shape is BoxShape3D and box.shape.size.is_equal_approx(Vector3(2.2,.48,.64)),"Original bench collider changed.")
		var query:=PhysicsRayQueryParameters3D.create(Vector3(-6.8,.24,21),Vector3(-6.8,.24,20))
		var result:=bench_body.get_world_3d().direct_space_state.intersect_ray(query)
		need(result.get("collider")==bench_body and result.get("position",Vector3.ZERO).is_equal_approx(Vector3(-6.8,.24,20.32)),"Original real bench collider missing.")
	else: need(false,"Original bench body absent.")
	if model!=null:
		need(model.position==Atrium.RADIO and model.rotation.is_zero_approx() and model.scale==Vector3.ONE and Assets._mesh_only(model) and model.get_meta("decorative_only",false),"Radio changed passive mount contract.")
		var visuals:=model.find_children("*","MeshInstance3D",true,false)
		if model is MeshInstance3D: visuals.push_back(model)
		var mats:={}
		var triangles:=0
		for visual in visuals:
			var mesh:=visual.mesh as Mesh
			for i in mesh.get_surface_count():
				var mat:=mesh.surface_get_material(i) as StandardMaterial3D
				need(mat!=null and not mat.emission_enabled and mat.albedo_texture==null,"Unexpected radio material.")
				if mat!=null: mats[mat.resource_name]=true
			var faces:=mesh.get_faces()
			triangles+=faces.size()/3
			for p in faces:
				var world:Vector3=visual.global_transform*p
				var local:=world-Atrium.RADIO
				need(absf(local.x)<=.2601 and absf(local.z)<=.1151 and local.y>=-.0001 and local.y<=.3001,"Radio vertex outside tabletop envelope.")
				need(absf(world.x+6.8)<=1.1001 and absf(world.z-20)<=.3201 and world.y>=.5549,"Radio vertex leaves existing tabletop footprint.")
		need(triangles==682 and mats.size()==8 and atrium.find_children("LoungeRadio","Node3D",true,false).size()==1,"Mount changed actual geometry or duplication.")
	var player:AudioStreamPlayer=host.dream_radio
	var panel:Control=host.radio_panel
	var count:=0
	for child in host.get_children():
		if child is Radio: count+=1
	need(count==1 and not player.autoplay and not player.playing and panel.radio==player,"Duplicate player or autoplay.")
	var before_notes:=FileAccess.get_file_as_string(host.NOTE) if FileAccess.file_exists(host.NOTE) else ""
	var before_exists:=FileAccess.file_exists(host.NOTE)
	# First use a normal Directory route to travel, then actual physics
	# navigation from the existing safe arrival to the radio's front side.
	host._open_directory()
	host._visit("atrium")
	need(host.active_room=="atrium" and host.walker.position==Atrium.START,"Existing Atrium arrival changed.")
	key(KEY_F)
	need(not panel.is_open(),"Distant F activated radio.")
	for i in range(151):
		await physics_frame
		host._move(Vector3.LEFT)
	for i in range(60):
		await physics_frame
		host._move(Vector3.FORWARD)
	var nearby:Vector3=host.walker.position
	need(nearby.distance_to(Atrium.RADIO)<1.6 and nearby.z>20.36 and host.active_room=="atrium","Physical walker cannot approach the radio.")
	# Reverse orientation, modded F and open-directory modal are refused.
	host.walker.rotation.y=PI
	key(KEY_F)
	need(not panel.is_open(),"Looking away activated radio.")
	host.walker.rotation.y=0
	key(KEY_F,true)
	need(not panel.is_open(),"Modified F activated radio.")
	host._open_directory()
	key(KEY_F)
	need(not panel.is_open() and host.directory_panel.visible,"Directory modal leaked physical F.")
	key(KEY_ESCAPE)
	need(not host.directory_panel.visible,"Directory did not close.")
	# Wrong side/height and nonfinite heading checks are also independent of input events.
	need(not atrium.can_use_radio(Atrium.RADIO+Vector3(0,.345,-1),Vector3.BACK)
		and not atrium.can_use_radio(Atrium.RADIO+Vector3(0,3,1),Vector3.FORWARD)
		and not atrium.can_use_radio(nearby,Vector3(INF,0,0)),"Wrong-side/height/invalid heading accepted.")
	var foreign:=Camera3D.new()
	host.add_child(foreign)
	foreign.make_current()
	key(KEY_F)
	host._open_physical_radio()
	need(not panel.is_open() and foreign.is_current(),"Foreign camera accessed original Atrium radio.")
	host.first_person_camera.make_current()
	foreign.queue_free()
	await process_frame
	key(KEY_F)
	need(panel.is_open()==not refused and not player.playing,"Physical F routed wrongly or started playback.")
	if not refused:
		need(host.session_panel==panel and panel.close_button.text=="Back to Atrium" and host.walker.position==nearby,"Physical panel/focus-return contract changed.")
		key(KEY_F)
		need(panel.is_open() and not player.playing,"Repeated F activated playback.")
		if "audio-missing" in modes:
			need(player.stream==null and panel.play_button.disabled,"Missing audio not safely unavailable.")
		else:
			need(panel.play_button.has_focus(),"Physical Play button not focused.")
			key(KEY_ENTER)
			await create_timer(.10).timeout
			need(player.playing and not player.stream_paused,"Explicit physical Play failed.")
			key(KEY_TAB)
			key(KEY_ENTER)
			need(player.stream_paused,"Explicit physical Pause failed.")
		key(KEY_ESCAPE)
		need(not panel.is_open() and host.directory_button.has_focus() and host.walker.position==nearby and not host.directory_panel.visible,"Physical close did not restore Atrium HUD/focus.")
	# Directory remains available even with no prop, uses same player,
	# and returns to exact old entry instead of physical HUD.
	host._open_directory()
	host.radio_entry.grab_focus()
	key(KEY_ENTER)
	need(panel.is_open() and panel.radio==player and host.dream_radio==player and panel.close_button.text=="Back to Mall Directory","Conventional route changed or created a player.")
	if player.stream!=null:
		if player.stream_paused:
			need(panel.play_button.has_focus(),"Conventional resume not focused.")
			key(KEY_ENTER)
			await create_timer(.10).timeout
			need(player.playing and not player.stream_paused,"Conventional route did not resume same player.")
		panel.stop_button.grab_focus()
		key(KEY_ENTER)
		need(not player.playing and not player.stream_paused,"Conventional Stop failed.")
	key(KEY_ESCAPE)
	need(host.directory_panel.visible and host.radio_entry.has_focus() and host.walker.position==nearby,"Conventional return/focus changed.")
	await process_frame
	await process_frame
	await _enterprise_radio(host,player,panel,model,refused,"registry-invalid" in modes)
	need(FileAccess.file_exists(host.NOTE)==before_exists and (not before_exists or FileAccess.get_file_as_string(host.NOTE)==before_notes) and not FileAccess.file_exists("user://"+host.city.SAVE) and not FileAccess.file_exists(host.Traveler.CARD),"Radio route changed note/layout/card storage.")
	host.queue_free()
	await process_frame
	await process_frame
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("LOUNGE_RADIO_PHYSICAL_OK")
	quit(0 if failures.is_empty() else 1)

func _visual_meshes(prop: Node3D) -> Array[MeshInstance3D]:
	var result: Array[MeshInstance3D]=[]
	if prop is MeshInstance3D: result.append(prop)
	for child in prop.find_children("*","MeshInstance3D",true,false): result.append(child)
	return result

func _enterprise_radio(host: Node,player: AudioStreamPlayer,panel: Control,atrium_model: Node3D,art_refused: bool,registry_refused: bool) -> void:
	var city=host.city
	var hall: Node3D=city.get_node_or_null("EnterpriseAnnex")
	var prop: Node3D=city.get_node_or_null("EnterpriseAnnex/EnterpriseLoungeRadio")
	var sign: Label3D=city.enterprise_radio_status
	if registry_refused:
		need(city.registry.is_empty() and hall==null and prop==null and sign==null and not city.can_use_enterprise_radio(City.ENTERPRISE_RADIO+Vector3(0,0,1),Vector3.FORWARD),"Invalid registry mounted or enabled Enterprise radio.")
		# Original directory remains usable even when the additional site is absent.
		host.radio_entry.grab_focus()
		key(KEY_ENTER)
		need(panel.is_open() and panel.radio==player and panel.close_button.text=="Back to Mall Directory","Invalid registry disabled conventional radio.")
		key(KEY_ESCAPE)
		return
	need(hall!=null and (prop==null)==art_refused and (sign==null)==art_refused,"Enterprise pinned art/status mount result incorrect.")
	var table: MeshInstance3D
	var body: StaticBody3D
	for child in hall.get_children():
		if child is MeshInstance3D and child.position.is_equal_approx(Vector3(33,.85,144.2)): table=child
		if child is StaticBody3D and child.position.is_equal_approx(Vector3(33,.4,144.2)): body=child
	need(table!=null and table.mesh is BoxMesh and table.mesh.size.is_equal_approx(Vector3(3.2,.14,1.6)) and table.material_override.albedo_color==Color("#bab29e"),"Existing Enterprise tabletop changed.")
	if body!=null:
		var shape:=body.get_child(1) as CollisionShape3D
		need(shape!=null and not shape.disabled and shape.shape is BoxShape3D and shape.shape.size.is_equal_approx(Vector3(3.1,.8,1.5)),"Existing Enterprise desk collider changed.")
		var query:=PhysicsRayQueryParameters3D.create(Vector3(33,.4,145.6),Vector3(33,.4,144.2))
		var hit:=body.get_world_3d().direct_space_state.intersect_ray(query)
		need(hit.get("collider")==body and hit.get("position",Vector3.ZERO).is_equal_approx(Vector3(33,.4,144.95)),"Enterprise tabletop physical collider missing.")
	else: need(false,"Existing Enterprise desk body missing.")
	if prop!=null:
		need(prop.position==City.ENTERPRISE_RADIO and prop.rotation.is_zero_approx() and prop.scale==Vector3.ONE and Assets._mesh_only(prop) and prop.get_meta("decorative_only",false),"New radio not passive pinned original.")
		var triangles:=0
		var old_meshes: Array[int]=[]
		var new_meshes: Array[int]=[]
		for visual in _visual_meshes(atrium_model): old_meshes.append(visual.mesh.get_instance_id())
		for visual in _visual_meshes(prop):
			new_meshes.append(visual.mesh.get_instance_id())
			var faces: PackedVector3Array=visual.mesh.get_faces()
			triangles+=faces.size()/3
			for p in faces:
				var world: Vector3=visual.global_transform*p
				var local: Vector3=world-City.ENTERPRISE_RADIO
				need(absf(local.x)<=.2601 and absf(local.z)<=.1151 and local.y>=-.0001 and local.y<=.3001 and absf(world.x-33.0)<=1.6001 and absf(world.z-144.2)<=.8001 and world.y>=.9199,"Enterprise radio vertex escapes pinned tabletop envelope.")
		old_meshes.sort()
		new_meshes.sort()
		need(triangles==682 and old_meshes==new_meshes and hall.find_children("EnterpriseLoungeRadio","Node3D",true,false).size()==1,"Radio geometry/resource reuse changed or duplicated.")
		need(sign.get_parent()==hall and sign.get_child_count()==0 and sign.get_meta("decorative_only",false) and sign.text==("DREAM RADIO · F\nSTOPPED" if player.stream!=null else "DREAM RADIO · F\nUNAVAILABLE"),"Status plate does not reflect actual shared player.")
		city.set_enterprise_radio_status("private fixture not for display")
		need(sign.text=="DREAM RADIO · F\nSTATUS UNAVAILABLE","Arbitrary text echoed through radio status.")
		host._refresh_enterprise_radio_status()
	# Use the existing directory map and its exact signed Enterprise approach.
	host.city_map_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(host.city_map_panel.visible,"Existing map route unavailable.")
	host.city_map_buttons["enterprise.operations"].grab_focus()
	key(KEY_ENTER)
	await physics_frame
	need(host.active_room=="enterprise" and city.interact_at(host.walker.position)==City.ENTERPRISE_SERVICE,"Existing Enterprise approach changed.")
	var kiosk: Vector3=host.walker.position
	key(KEY_F)
	need(host.operations_panel.is_open() and not panel.is_open() and host.walker.position==kiosk,"Original Enterprise operations F was displaced by radio.")
	key(KEY_ESCAPE)
	await process_frame
	# Actual movement from the original kiosk: west, then north to the
	# existing table's unobstructed front, never a new teleport destination.
	for i in range(140):
		await physics_frame
		host._move(Vector3.LEFT)
	for i in range(106):
		await physics_frame
		host._move(Vector3.FORWARD)
	var nearby: Vector3=host.walker.position
	need(host.active_room=="enterprise" and nearby.distance_to(City.ENTERPRISE_RADIO)<1.6 and nearby.z>145.23,"Actual walker cannot approach Enterprise radio front: "+str(nearby))
	need(city.can_use_enterprise_radio(nearby,Vector3.FORWARD)==not art_refused,"Actual front-side pin contract mismatch.")
	need(not city.can_use_enterprise_radio(City.ENTERPRISE_RADIO+Vector3(0,0,-1),Vector3.BACK) and not city.can_use_enterprise_radio(City.ENTERPRISE_RADIO+Vector3(0,3,1),Vector3.FORWARD) and not city.can_use_enterprise_radio(City.ENTERPRISE_RADIO+Vector3(0,0,3),Vector3.FORWARD) and not city.can_use_enterprise_radio(nearby,Vector3(INF,0,0)),"Wrong side/distance/height/nonfinite heading accepted.")
	host.walker.rotation.y=PI
	key(KEY_F)
	need(not panel.is_open(),"Looking away opened Enterprise radio.")
	host.walker.rotation.y=0
	for modifier: Key in [KEY_ALT,KEY_CTRL,KEY_META,KEY_SHIFT]:
		key(KEY_F,false,modifier)
		need(not panel.is_open(),"Modified F opened Enterprise radio.")
	host._open_directory()
	key(KEY_F)
	host._open_physical_radio()
	need(not panel.is_open() and host.directory_panel.visible,"Hidden modal physical radio action leaked.")
	key(KEY_ESCAPE)
	var foreign:=Camera3D.new()
	host.add_child(foreign)
	foreign.make_current()
	key(KEY_F)
	host._open_physical_radio()
	need(not panel.is_open() and foreign.is_current(),"Foreign camera opened Enterprise radio or lost ownership.")
	host.first_person_camera.make_current()
	foreign.queue_free()
	await process_frame
	key(KEY_F)
	need(panel.is_open()==not art_refused and not player.playing and host.walker.position==nearby,"Enterprise F mounted art contract or no-autoplay failed.")
	if not art_refused:
		need(panel.radio==player and host.session_panel==panel and panel.close_button.text=="Back to Enterprise lounge","Enterprise did not reuse actual same player or physical Back label.")
		key(KEY_F)
		need(panel.is_open() and not player.playing,"Repeated Enterprise F started playback.")
		if player.stream==null:
			need(panel.play_button.disabled and panel.close_button.has_focus() and sign.text.contains("UNAVAILABLE"),"Missing recording falsely playable.")
		else:
			need(panel.play_button.has_focus(),"Enterprise Play not focused.")
			key(KEY_ENTER)
			await create_timer(.1).timeout
			await process_frame
			need(player.playing and not player.stream_paused and sign.text=="DREAM RADIO · F\nPLAYING OFFLINE","Physical Play or actual sign state failed.")
			key(KEY_TAB)
			key(KEY_ENTER)
			await process_frame
			await process_frame
			need(player.stream_paused and sign.text=="DREAM RADIO · F\nPAUSED","Physical Pause or actual sign state failed.")
		key(KEY_ESCAPE)
		need(not panel.is_open() and host.directory_button.has_focus() and host.walker.position==nearby and not host.directory_panel.visible,"Enterprise Back did not restore same physical visitor/focus.")
		panel.play_button.pressed.emit()
		need(player.stream==null or player.stream_paused,"Detached hidden button resumed playback.")
	# Existing conventional route still works, even when a physical prop
	# or recording is unavailable, and controls the exact same player.
	host._open_directory()
	host.radio_entry.grab_focus()
	key(KEY_ENTER)
	need(panel.is_open() and panel.radio==player and host.dream_radio==player and panel.close_button.text=="Back to Mall Directory","Conventional route after Enterprise changed.")
	if player.stream!=null:
		key(KEY_ENTER)
		await create_timer(.1).timeout
		need(player.playing and not player.stream_paused,"Conventional route failed to resume/start the same player.")
		if sign!=null:
			await process_frame
			need(sign.text=="DREAM RADIO · F\nPLAYING OFFLINE","Conventional Play did not update physical sign.")
		panel.stop_button.grab_focus()
		key(KEY_ENTER)
		await process_frame
		await process_frame
		need(not player.playing and not player.stream_paused and (sign==null or sign.text=="DREAM RADIO · F\nSTOPPED"),"Conventional Stop did not update shared actual sign.")
	key(KEY_ESCAPE)
	need(host.directory_panel.visible and host.radio_entry.has_focus() and host.walker.position==nearby,"Conventional return after Enterprise changed.")
	var count:=0
	for child in host.get_children():
		if child is Radio: count+=1
	need(count==1 and panel.radio==player and host.dream_radio==player and not player.autoplay,"Second physical site duplicated player/autoplay.")
