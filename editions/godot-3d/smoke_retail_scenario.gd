extends SceneTree
const Scenario = preload("res://retail_scenario.gd")
const Expedition = preload("res://retail_expedition.gd")
var errors := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok:
		errors.append(message)
		printerr(message)

func key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode=code
		event.physical_keycode=code
		event.pressed=pressed
		root.push_input(event,true)

func settle() -> void:
	await physics_frame
	await physics_frame
	await process_frame

func unit() -> void:
	var state := Scenario.new()
	need(not state.enabled and state.collected.is_empty(),"Fictional mode started automatically.")
	need(not state.start(-1,12,0) and not state.start(42,0,0),"Invalid story setup accepted.")
	need(state.start(42,12,0) and not state.start(43,12,0),"Explicit single start failed.")
	for index in range(12):
		var at := Scenario.marker_local(42,index,12)
		need(at==Scenario.marker_local(42,index,12) and at.x in [5.5,10.5] and is_equal_approx(absf(at.z),2.85),"Seeded supply marker invalid.")
	need(Scenario.marker_local(42,-1,12)==Vector3.INF and Scenario.marker_local(42,12,12)==Vector3.INF,"Out-of-bound marker accepted.")
	var differs := false
	for index in range(12):
		differs=differs or Scenario.marker_local(42,index,12)!=Scenario.marker_local(731,index,12)
	need(differs,"Seed change generated identical marker map.")
	need(not state.collect(0,false) and state.collect(0,true) and not state.collect(0,true) and state.supplies==1,"Bounded explicit one-per-chunk collection failed.")
	need(not state.use_supply() and state.supplies==1,"Full energy consumed supply.")
	for msec in range(250,24001,250): state.tick(msec,false,false)
	need(state.night() and state.energy==100 and state.elapsed_ms==24000,"Exact day/night boundary incorrect.")
	state.tick(24250,false,false)
	need(is_equal_approx(state.energy,99.25),"Night exposure drain incorrect.")
	state.tick(24500,true,false)
	need(state.safe and state.energy==100,"Rest recovery incorrect.")
	state.tick(24750,false,false)
	need(state.use_supply() and state.supplies==0 and state.energy==100,"Explicit supply use incorrect.")
	var prior := state.elapsed_ms
	state.tick(50000,false,true)
	need(state.elapsed_ms==prior,"Paused fictional clock advanced.")
	state.tick(100000,false,false)
	need(state.elapsed_ms==prior+250,"Resume jumped by unbounded elapsed time.")
	for msec in range(100250,280000,250): state.tick(msec,false,false)
	need(state.energy==0 and state.enabled,"Energy failed to clamp at zero or ended fictional mode.")
	state.disable()
	need(not state.enabled and state.energy==100 and state.supplies==0 and state.collected.is_empty() and state.elapsed_ms==0 and not state.calm,"Disable did not clear all local fictional state.")

func inspect(scene: Node,active: bool,expect_stockers: bool=false) -> void:
	var exp=scene.expedition
	need(exp.chunks.size()==3,"Fictional mode changed streamed resident count.")
	var groups: int=exp.find_children("FictionalStory","Node3D",true,false).size()
	var stockers: int=exp.find_children("FictionalStocker","Node3D",true,false).size()
	need(groups==(3 if active else 0),"Wrong resident fictional overlay count.")
	need(stockers==(3 if expect_stockers else 0),"Wrong bounded stocker silhouette count.")
	for room in exp.chunks.values():
		var lights: Array=room.find_children("*","OmniLight3D",true,false)
		for lamp in lights:
			need(is_equal_approx(lamp.light_energy,0.28 if expect_stockers else 0.8),"Wrong steady/night physical lighting.")
		var overlay: Node=room.get_node_or_null("FictionalStory")
		if overlay!=null:
			need(overlay.find_children("*","CollisionShape3D",true,false).is_empty(),"Fictional prop acquired collision authority.")
			var stocker: Node3D=overlay.get_node_or_null("FictionalStocker")
			if stocker!=null:
				var point:=Vector3(stocker.global_position.x,0.9,stocker.global_position.z)
				need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Fictional silhouette blocked visitor.")
			need(overlay.find_children("*","Node",true,false).size()<=19,"Fictional object count unbounded.")

func walk_to(scene: Node,target_x: float,target_z: float) -> void:
	var steps := 0
	while absf(scene.walker.position.x-target_x)>0.075 and steps<1500:
		await physics_frame
		scene._move(Vector3.RIGHT if target_x>scene.walker.position.x else Vector3.LEFT)
		steps+=1
	need(absf(scene.walker.position.x-target_x)<=0.1,"Physical x path blocked: "+str(scene.walker.position))
	steps=0
	while absf(scene.walker.position.z-target_z)>0.075 and steps<120:
		await physics_frame
		scene._move(Vector3.BACK if target_z>scene.walker.position.z else Vector3.FORWARD)
		steps+=1
	need(absf(scene.walker.position.z-target_z)<=0.1,"Physical z path blocked: "+str(scene.walker.position))

func marker_signature(exp: Node3D) -> String:
	var positions := PackedStringArray()
	for index in range(12): positions.append(str(exp.story_marker(index)))
	return ("|".join(positions)).sha256_text()

func _test() -> void:
	unit()
	root.size=Vector2i(960,600)
	var scene=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await settle()
	var exp=scene.expedition
	var city=scene.city
	scene._open_directory()
	scene._expedition_action()
	await settle()
	need(exp.running and not exp.story.enabled and scene.story_toggle.visible,"Expedition did not start with explicit fiction OFF.")
	inspect(scene,false)
	if "reopen" in OS.get_cmdline_user_args():
		need(marker_signature(exp)==OS.get_cmdline_user_args()[1] and exp.story.collected.is_empty(),"Restart changed deterministic markers or retained fictional progress.")
		scene.story_toggle.grab_focus()
		key(KEY_ENTER)
		need(exp.story.enabled and exp.story.supplies==0 and exp.story.energy==100,"Restart did not begin fresh on explicit enable.")
		key(KEY_ESCAPE)
		inspect(scene,false)
		key(KEY_F)
		key(KEY_ENTER)
		need(not exp.running and not FileAccess.file_exists("user://"+city.SAVE),"Restart wrote layout or failed return.")
		for failure in errors: printerr(failure)
		if errors.is_empty(): print("GODOT_3D_RETAIL_SCENARIO_OK")
		quit(0 if errors.is_empty() else 1)
		return
	var initial_signature := marker_signature(exp)
	scene.directory_button.grab_focus()
	key(KEY_TAB)
	need(scene.story_toggle.has_focus(),"Optional mode not keyboard accessible.")
	key(KEY_ENTER)
	await process_frame
	need(exp.story.enabled and exp.story.seed==city.seed and not exp.story.night(),"Explicit toggle failed.")
	if not exp.story.enabled:
		quit(1)
		return
	inspect(scene,true,false)
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		for control in [scene.story_toggle,scene.story_calm,scene.story_collect,scene.story_use,scene.story_status]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Fictional control clipped: "+str(size))
	root.size=Vector2i(960,600)
	key(KEY_TAB)
	key(KEY_TAB)
	need(scene.story_collect.has_focus(),"Collect action missing keyboard focus.")
	key(KEY_ENTER)
	need(exp.story.supplies==0,"Distant collection consumed resource.")
	var marker: Vector3=exp.story_marker(0)
	await walk_to(scene,marker.x,marker.z)
	key(KEY_ENTER)
	need(exp.story.supplies==1 and exp.story.collected.has(0) and exp.chunks[0].get_node("FictionalStory").get_node_or_null("SupplyMarker")==null,"Near explicit collection failed or marker remained.")
	key(KEY_ENTER)
	need(exp.story.supplies==1,"Duplicate collection granted supply.")
	# F retains the real directory; simulation pauses while it is visible.
	key(KEY_F)
	need(scene.directory_panel.visible and not scene.story_controls.visible and scene.expedition_entry.has_focus(),"Fiction displaced real return directory.")
	await process_frame
	var paused: int=exp.story.elapsed_ms
	await create_timer(0.5).timeout
	need(exp.story.elapsed_ms==paused,"Fictional clock advanced during productivity directory.")
	# Conventional notebook is still functional and pauses the scenario too.
	scene._open()
	need(scene.panel.visible and scene.note.has_focus(),"Story interfered with actual notebook access.")
	await process_frame
	var note_paused: int=exp.story.elapsed_ms
	await create_timer(0.4).timeout
	need(exp.story.elapsed_ms==note_paused,"Fictional clock advanced in notebook tool.")
	key(KEY_ESCAPE)
	await process_frame
	var limit:=Time.get_ticks_msec()+30000
	while not exp.story.night() and Time.get_ticks_msec()<limit:
		await process_frame
	need(exp.story.night(),"Actual real elapsed local fictional clock did not reach night.")
	inspect(scene,true,true)
	await create_timer(0.7).timeout
	need(exp.story.energy<100,"Actual night outside rest zone failed to drain fictional energy.")
	scene.story_use.grab_focus()
	key(KEY_ENTER)
	need(exp.story.supplies==0 and exp.story.energy>=99.0,"Actual use supply action did not restore energy.")
	scene.story_calm.grab_focus()
	key(KEY_ENTER)
	need(exp.story.calm,"Calm visuals action failed.")
	inspect(scene,true,false)
	# Walk via the open center before moving along aisle; rest zone is real location.
	await walk_to(scene,marker.x,0)
	await walk_to(scene,Expedition.ORIGIN_X+13,0)
	need(exp.story.safe and exp.story.energy<100,"Actual rest zone detection or night drain failed.")
	var energy: float=exp.story.energy
	await create_timer(0.6).timeout
	need(exp.story.energy>energy,"Actual rest zone did not restore fictional energy.")
	# Stream index zero out then physically walk back; collected state persists.
	var old_root_id: int=exp.chunks[0].get_instance_id()
	var old_overlay_id: int=exp.chunks[0].get_node("FictionalStory").get_instance_id()
	await walk_to(scene,Expedition.ORIGIN_X+2*Expedition.CHUNK_LENGTH+0.6,0)
	need(exp.current==2 and not exp.chunks.has(0) and exp.story.collected.has(0),"Streaming lost fictional progress or old chunk remained.")
	inspect(scene,true,false)
	var recycled_room: Node3D=exp.chunks[3]
	var new_overlay: Node3D=recycled_room.get_node("FictionalStory")
	var new_marker: Node3D=new_overlay.get_node_or_null("SupplyMarker")
	need(recycled_room.get_instance_id()==old_root_id and new_overlay.get_instance_id()!=old_overlay_id and not is_instance_id_valid(old_overlay_id),"Recycled root retained old fictional overlay instance.")
	need(new_marker!=null and new_marker.global_position.is_equal_approx(exp.story_marker(3)) and not exp.story.collected.has(3),"Reassigned room inherited stale collection or marker coordinates.")
	await walk_to(scene,Expedition.ORIGIN_X+Expedition.CHUNK_LENGTH-0.6,0)
	var reloaded: Node = exp.chunks[0].get_node_or_null("FictionalStory") if exp.chunks.has(0) else null
	need(exp.current==0 and exp.chunks.has(0) and reloaded!=null and reloaded.get_node_or_null("SupplyMarker")==null and exp.chunks[0].get_instance_id()==old_root_id,"Collected marker respawned or overlay absent after actual reverse streaming, enabled="+str(exp.story.enabled))
	# Disable at boundary via Escape immediately removes all props and restores lights.
	var location: Vector3=scene.walker.position
	key(KEY_ESCAPE)
	need(not exp.story.enabled and exp.story.collected.is_empty() and exp.story.supplies==0 and exp.story.energy==100 and scene.walker.position==location,"Escape did not immediately clear fiction or changed visitor.")
	inspect(scene,false)
	await walk_to(scene,location.x+1,0)
	need(exp.running and scene.walker.position.x>location.x,"Disable trapped boundary visitor.")
	key(KEY_F)
	key(KEY_ENTER)
	need(not exp.running and not exp.story.enabled and exp.get_child_count()==0 and scene.walker.position==city.RETAIL_START,"Return failed or retained fictional state.")
	scene._open_directory()
	scene._expedition_action()
	await settle()
	need(exp.running and not exp.story.enabled and exp.story.collected.is_empty(),"Re-entering expedition retained opt-in or fictional data.")
	inspect(scene,false)
	key(KEY_F)
	key(KEY_ENTER)
	print("SCENARIO_SEED_SIGNATURE "+initial_signature)
	need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD) and not FileAccess.file_exists("user://"+city.SAVE),"Fictional survival wrote profile data.")
	for failure in errors: printerr(failure)
	if errors.is_empty(): print("GODOT_3D_RETAIL_SCENARIO_OK")
	quit(0 if errors.is_empty() else 1)
