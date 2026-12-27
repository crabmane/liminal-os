extends SceneTree
const Expedition = preload("res://retail_expedition.gd")
var errors := PackedStringArray()
var seen: Dictionary = {}
var nodes_peak := 0
var mesh_peak := 0
var collision_peak := 0
var start_ticks := 0
var original_pool: Dictionary={}
var prior_pool: Dictionary={}
var prior_indices: Array=[]

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: errors.append(message)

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

func actual_hash(room: Node3D) -> String:
	var data := PackedStringArray()
	for node in room.find_children("*","MeshInstance3D",true,false):
		var point: Vector3 = room.global_transform.affine_inverse()*node.global_position
		var mesh := node.mesh as BoxMesh
		data.append(str(point)+str(mesh.size)+str(node.material_override.albedo_color))
	return ("|".join(data)).sha256_text()

func visible_clear(node: Node3D, a: Vector3, b: Vector3) -> bool:
	for visual in node.find_children("*","MeshInstance3D",true,false):
		if not visual.is_visible_in_tree(): continue
		var faces: PackedVector3Array=visual.mesh.get_faces()
		for i in range(0,faces.size(),3):
			if Geometry3D.segment_intersects_triangle(a,b,visual.global_transform*faces[i],visual.global_transform*faces[i+1],visual.global_transform*faces[i+2])!=null: return false
	return true

func _pool_room(room:Node3D) -> Dictionary:
	var solid: Dictionary={}
	var visual: Dictionary={}
	var light_ids: Array[int]=[]
	var sign_ids: Array[int]=[]
	for child in room.get_children():
		if child is StaticBody3D:
			var mesh: MeshInstance3D=child.get_child(0)
			var collider: CollisionShape3D=child.get_child(1)
			solid[child.get_instance_id()]=[mesh.get_instance_id(),mesh.mesh.get_instance_id(),mesh.material_override.get_instance_id(),collider.get_instance_id(),collider.shape.get_instance_id()]
		elif child.get_class()=="Node3D" and child.name!="FictionalStory":
			var mesh: MeshInstance3D=child.get_child(0)
			visual[child.get_instance_id()]=[mesh.get_instance_id(),mesh.mesh.get_instance_id(),mesh.material_override.get_instance_id()]
		elif child is OmniLight3D: light_ids.append(child.get_instance_id())
		elif child is Label3D: sign_ids.append(child.get_instance_id())
	return {"solid":solid,"visual":visual,"lights":light_ids,"signs":sign_ids,"id":room.get_meta("chunk_id")}

func inspect_pool(scene:Node) -> void:
	var exp=scene.expedition
	var now: Dictionary={}
	var indexes: Array=exp.chunks.keys()
	for index in indexes:
		var room: Node3D=exp.chunks[index]
		var record:=_pool_room(room)
		now[room.get_instance_id()]=record
		need(record.solid.size()==10 and record.visual.size()>=10 and record.visual.size()<=22 and record.lights.size()==2 and record.signs.size()==1,"Pool base-slot bounds changed.")
		if exp.allocation_stats.rooms_reused>0:
			need(original_pool.has(room.get_instance_id()),"A new room root allocated after initial resident window.")
			var original: Dictionary=original_pool.get(room.get_instance_id(),{})
			need(original.get("solid")==record.solid and original.get("lights")==record.lights and original.get("signs")==record.signs,"Solid body/mesh/material/shape or lamp/sign resources were not reused.")
			var previous: Dictionary=prior_pool.get(room.get_instance_id(),{})
			if not previous.is_empty() and previous.id!=record.id:
				var common:=0
				for id in record.visual:
					if previous.visual.has(id):
						need(previous.visual[id]==record.visual[id],"Reused visual box changed its owned mesh/material resource.")
						common+=1
				need(common>=10,"Variable visual slots were rebuilt instead of reused.")
		# Verify actual label state and standard light reset when fiction is off.
		for child in room.get_children():
			if child is Label3D: need(child.text=="SAMPLE AISLE %02d / %02d\nF · DIRECTORY / RETURN"%[index+1,exp.sector_count],"Reused sign retained stale aisle identity.")
			if child is OmniLight3D and not exp.story.enabled: need(is_equal_approx(child.light_energy,.8),"Reused lamp retained fictional darkness.")
	if exp.allocation_stats.rooms_reused==0:
		original_pool=now
		prior_indices=[]
	for old in prior_indices:
		if old in indexes: continue
		# Actual physics from a departed aisle must be absent after recycling.
		for point in [Vector3(Expedition.ORIGIN_X+old*Expedition.CHUNK_LENGTH+3,.9,-2.85),Vector3(Expedition.ORIGIN_X+old*Expedition.CHUNK_LENGTH+8,-.1,0)]:
			need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,.001,true),"Evicted aisle left stale physics body in world.")
	prior_pool=now
	prior_indices=indexes

func verify_pool_released() -> void:
	for root_id in original_pool:
		need(not is_instance_id_valid(root_id),"A pooled room survived session teardown.")
		var record: Dictionary=original_pool[root_id]
		for id in record.solid:
			need(not is_instance_id_valid(id),"A recycled solid body survived session teardown.")
			for resource in record.solid[id]:
				need(not is_instance_id_valid(resource),"A recycled mesh/material/shape/node survived session teardown.")
		for id in record.lights+record.signs:
			need(not is_instance_id_valid(id),"A recycled lamp/sign survived session teardown.")
	for record in prior_pool.values():
		for id in record.visual:
			need(not is_instance_id_valid(id),"A recent visual box survived teardown.")
			for resource in record.visual[id]:
				need(not is_instance_id_valid(resource),"A recent visual mesh/material/node survived teardown.")

func verify_pool_totals(exp:Node,total:int) -> void:
	var a: Dictionary=exp.allocation_stats
	var reused:=2*(total-3)
	need(a.rooms_created==3 and a.rooms_reused==reused and a.solid_created==30 and a.solid_reused==10*reused and a.lights_created==6 and a.lights_reused==2*reused and a.signs_created==3 and a.signs_reused==reused and a.visual_reused>=10*reused,"Actual allocation/reuse counters disagree with full bidirectional traversal.")
	print("RETAIL_POOL ",total," ",JSON.stringify(a))

func inspect_window(scene: Node) -> void:
	var expedition = scene.expedition
	inspect_pool(scene)
	need(expedition.chunks.size()==3 and expedition.get_child_count()==5 and expedition.chunks.has(expedition.current),"Resident chunk window wrong.")
	var mesh_count: int = expedition.find_children("*","MeshInstance3D",true,false).size()
	var collisions: int = expedition.find_children("*","CollisionShape3D",true,false).size()
	nodes_peak=maxi(nodes_peak,expedition.find_children("*","Node",true,false).size())
	mesh_peak=maxi(mesh_peak,mesh_count)
	collision_peak=maxi(collision_peak,collisions)
	need(mesh_count<=100 and collisions<=40,"Generated resident geometry exceeded declared bound.")
	for index in expedition.chunks:
		var room: Node3D=expedition.chunks[index]
		need(room.position.x==Expedition.ORIGIN_X+index*Expedition.CHUNK_LENGTH and room.get_meta("chunk_id")==Expedition.design(expedition.seed,index,expedition.sector_count).id and room.get_meta("design_sha256")==Expedition.signature(expedition.seed,index,expedition.sector_count),"Stable chunk metadata disagrees with actual position.")
		var measured := actual_hash(room)
		if seen.has(index): need(seen[index]==measured,"Regenerated chunk actual mesh differed for same seed.")
		else:
			seen[index]=measured
			# Visible transformed triangles must also leave the center clear:
			# physics alone cannot catch a render-only shelf in the walking lane.
			for height in [0.6,1.6,2.1]:
				for z in [-0.25,0.0,0.25]:
					need(visible_clear(room,Vector3(room.position.x+0.3,height,z),Vector3(room.position.x+15.7,height,z)),"Generated rendered triangle blocks aisle.")
		for point in [Vector3(room.position.x+3,0.9,-2.85),Vector3(room.position.x+8,0.9,4)]:
			need(scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Shelf or wall solid absent.")
		for x in [1.0,4.0,8.0,12.0,15.0]:
			var point := Vector3(room.position.x+x,0.9,0)
			need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Generated center aisle obstructed.")
			# A real floor body below every sampled center is mandatory.
			need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(point.x,-0.1,0)),Vector3.ZERO,null,0.001,true),"Generated floor seam absent.")
	for cap in expedition.caps:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(cap.position.x,0.9,0)),Vector3.ZERO,null,0.001,true),"Frontier cap is not solid.")

func walk_until(scene: Node,direction: Vector3,wanted: int) -> void:
	var old := int(scene.expedition.current)
	var iterations := 0
	while scene.expedition.current!=wanted and iterations<2000:
		await physics_frame
		scene._move(direction)
		iterations+=1
		if old != scene.expedition.current:
			old=scene.expedition.current
			await settle()
			inspect_window(scene)
	need(scene.expedition.current==wanted,"Actual walk could not cross requested boundary: "+str(wanted))

func lifecycle(scene: Node) -> void:
	var expedition=scene.expedition
	scene.set_physics_process(false)
	var began := Time.get_ticks_msec()
	var node_before := int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_before := int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	for cycle in range(3):
		seen.clear()
		need(expedition.prepare(42+cycle) and expedition.begin(),"Lifecycle prepare failed.")
		await settle()
		for index in range(Expedition.COUNT):
			need(expedition.track(Vector3(Expedition.ORIGIN_X+index*Expedition.CHUNK_LENGTH+2,0.9,0)),"Lifecycle adjacent chunk unavailable.")
			await settle()
			inspect_window(scene)
		need(expedition.current==Expedition.COUNT-1 and expedition.caps[1].position.x==Expedition.END_X and seen.size()==Expedition.COUNT,"Far bounded endpoint or logical chunk coverage absent.")
		for index in range(Expedition.COUNT-1,-1,-1):
			need(expedition.track(Vector3(Expedition.ORIGIN_X+index*Expedition.CHUNK_LENGTH+2,0.9,0)),"Lifecycle reverse window unavailable.")
			await settle()
			inspect_window(scene)
		need(expedition.caps[0].position.x==Expedition.ORIGIN_X and not expedition.track(Vector3(Expedition.ORIGIN_X-1,0.9,0)) and Expedition.index_at(Vector3.INF)==-1,"Out-of-range chunk request did not refuse.")
		verify_pool_totals(expedition,Expedition.COUNT)
		expedition.clear()
		await settle()
		need(expedition.get_child_count()==0 and expedition.chunks.is_empty() and expedition.allocation_stats.is_empty(),"Teardown left resident nodes or diagnostic state.")
		verify_pool_released()
	var nodes_after := int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_after := int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	print("Lifecycle cycles=3 chunk windows=72, peak descendant nodes=%d meshes=%d collision shapes=%d; engine node count before=%d after=%d resources before=%d after=%d elapsed_ms=%d" % [nodes_peak,mesh_peak,collision_peak,node_before,nodes_after,resources_before,resources_after,Time.get_ticks_msec()-began])
	need(nodes_after <= node_before+2 and resources_after <= resources_before+20,"Teardown retained unexpected scene objects/resources.")

func _test() -> void:
	root.size=Vector2i(960,600)
	var scene=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await physics_frame
	var city=scene.city
	var expedition=scene.expedition
	need(not city.registry.is_empty() and city.kiosks.size()==13,"Existing v10 registry changed.")
	need(expedition.get_child_count()==0 and not expedition.running,"Expedition loaded automatically.")
	if "long" in OS.get_cmdline_user_args():
		await long_test(scene)
		_finish()
		return
	if "lifecycle" in OS.get_cmdline_user_args():
		await lifecycle(scene)
		_finish()
		return
	if "reopen" in OS.get_cmdline_user_args():
		need(city.seed==731,"Existing persisted city seed did not reopen.")
		scene._open_directory()
		for i in 27: key(KEY_TAB)
		need(scene.expedition_entry.has_focus(),"Conventional entry appended focus unavailable.")
		key(KEY_ENTER)
		await settle()
		need(expedition.running and expedition.seed==731 and expedition.current==0 and actual_hash(expedition.chunks[0])==OS.get_cmdline_user_args()[1],"Reopened seed changed actual initial geometry.")
		key(KEY_F)
		key(KEY_ENTER)
		need(not expedition.running and expedition.get_child_count()==0 and scene.walker.position==city.RETAIL_START,"Reopened expedition failed actual return.")
		_finish()
		return
	# Actual checked existing Retail desk and physical F open previous tool.
	scene._open_directory()
	scene._visit_retail()
	key(KEY_F)
	need(scene.retail_panel.is_open() and not expedition.prepared,"Physical old Retail terminal was replaced or started implicitly.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		need(root.get_visible_rect().encloses(scene.retail_panel._expedition_button.get_global_rect()),"Expedition button clipped at "+str(size))
	root.size=Vector2i(960,600)
	scene.retail_panel._room_choice.select(1)
	scene.retail_panel._preview_room()
	need(city.retail_layout=="display-counters","Physical furniture preview not active before expedition.")
	# Include the earlier actual Inspect geometry control in the existing
	# sequence; retain exact keyboard checks for every former control.
	var desk=scene.retail_panel
	for control: Control in [desk._verify,desk._inspect,desk._report,desk._seed,desk._preview,desk._save,desk._room_choice,desk._room_preview,desk._room_cancel,desk._close_button,desk._expedition_button]:
		key(KEY_TAB)
		need(control.has_focus(),"Existing expedition focus route changed at "+str(control.get_path()))
	need(desk._expedition_button.has_focus(),"Physical expedition action unavailable by existing focus ring.")
	key(KEY_ENTER)
	await settle()
	need(expedition.running and expedition.seed==city.seed and scene.active_room=="expedition" and scene.walker.position==Expedition.START and not scene.retail_panel.is_open() and city.retail_layout=="original","Physical explicit expedition entry failed or left unsaved furniture active.")
	start_ticks=Time.get_ticks_msec()
	var imported: Node3D=city.get_node("CityKit")
	need(visible_clear(imported,Vector3(Expedition.ORIGIN_X,1.6,0),Vector3(Expedition.END_X,1.6,0)),"Imported visible city asset crosses isolated expedition anchor.")
	inspect_window(scene)
	var initial_hash: String=actual_hash(expedition.chunks[0])
	await walk_until(scene,Vector3.RIGHT,4)
	need(not expedition.chunks.has(0) and seen.has(0) and seen.size()>=6,"Far chunk never unloaded.")
	await walk_until(scene,Vector3.LEFT,0)
	need(expedition.chunks.has(0) and actual_hash(expedition.chunks[0])==initial_hash,"Reverse walking failed reproducible regeneration.")
	need(expedition.get_child_count()==5 and nodes_peak>0,"Resident geometry metrics absent.")
	var location: Vector3=scene.walker.position
	# F anywhere in active aisle opens the same explicit directory Return.
	key(KEY_F)
	need(scene.directory_panel.visible and scene.expedition_entry.has_focus() and scene.expedition_entry.text=="Return to Retail","Physical return not offered.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		need(root.get_visible_rect().encloses(scene.directory_panel.get_global_rect()) and root.get_visible_rect().encloses(scene.expedition_entry.get_global_rect()),"Expedition directory clipped at "+str(size))
	root.size=Vector2i(960,600)
	# Refuse real obstructed Retail return; Central remains independently checked.
	scene._solid(city.RETAIL_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var blockage: Node=scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position==location and expedition.running and scene.directory_panel.visible and scene.directory_room.text.contains("obstructed"),"Blocked Retail return moved visitor.")
	blockage.queue_free()
	await settle()
	key(KEY_ENTER)
	need(scene.walker.position==city.RETAIL_START and not expedition.running and expedition.get_child_count()==0,"Return did not unload all chunks.")
	need(not FileAccess.file_exists("user://"+city.SAVE),"Generated excursion wrote layout without explicit save.")
	# A start obstruction and same-frame Escape both leave no resident state.
	scene._open_directory()
	scene._solid(Expedition.START,Vector3(0.8,1.6,0.8),Color.WHITE)
	blockage=scene.get_child(scene.get_child_count()-1)
	await physics_frame
	scene._expedition_action()
	await settle()
	need(not expedition.running and not expedition.prepared and expedition.get_child_count()==0 and scene.walker.position==city.RETAIL_START,"Occupied start accepted.")
	blockage.queue_free()
	await settle()
	scene._expedition_action()
	key(KEY_ESCAPE)
	await settle()
	need(not expedition.running and not expedition.prepared and expedition.get_child_count()==0 and scene.walker.position==city.RETAIL_START,"Cancelled entry arrived late.")
	# Use explicit existing City cosmetic save. No second expedition store.
	scene._open_directory()
	scene._open_retail()
	scene.retail_panel._seed.text="731"
	scene.retail_panel._preview_seed()
	scene.retail_panel._save_preview()
	need(city.saved_seed==731,"Existing cosmetic save did not persist new seed.")
	scene.retail_panel._expedition_button.grab_focus()
	key(KEY_ENTER)
	await settle()
	need(expedition.running and expedition.seed==731 and actual_hash(expedition.chunks[0])!=initial_hash,"Different saved seed did not change actual generated geometry.")
	var new_hash: String=actual_hash(expedition.chunks[0])
	# Ordinary Central shortcut remains checked independently and unloads state.
	key(KEY_F)
	for i in 9: key(KEY_TAB) # F focused last; next wraps to index 0
	# Select the existing button by text without changing its binding.
	for row in scene.directory_panel.get_children():
		for control in row.get_children():
			if control is Button and control.text=="Visit City Central": control.grab_focus()
	scene._solid(city.START,Vector3(0.8,1.6,0.8),Color.WHITE)
	blockage=scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(expedition.running and scene.directory_room.text.contains("obstructed"),"Central return bypassed actual collision.")
	blockage.queue_free()
	await settle()
	key(KEY_ENTER)
	need(scene.walker.position==city.START and not expedition.running and expedition.get_child_count()==0,"Central return failed or leaked chunks.")
	need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Expedition wrote unrelated profile.")
	print("RETAIL_EXPEDITION_MESH_HASH "+new_hash)
	print("Resident peak descendant nodes=%d meshes=%d collision_shapes=%d; actual traversed window elapsed_ms=%d" % [nodes_peak,mesh_peak,collision_peak,Time.get_ticks_msec()-start_ticks])
	_finish()

func _finish() -> void:
	for failure in errors: printerr(failure)
	if errors.is_empty(): print("GODOT_3D_RETAIL_EXPEDITION_OK")
	quit(0 if errors.is_empty() else 1)

func choose_length(scene: Node,total: int) -> void:
	var panel=scene.retail_panel
	panel._document_button.grab_focus()
	key(KEY_TAB)
	need(panel._expedition_length.has_focus(),"Finite length selector missing after old keyboard ring.")
	key(KEY_ENTER)
	for i in Expedition.SECTOR_COUNTS.find(total):
		key(KEY_DOWN)
	key(KEY_ENTER)
	need(panel._expedition_length.get_selected_id()==total,"Actual length selection failed.")
	panel._expedition_button.grab_focus()
	key(KEY_ENTER)

func walk_coordinate(scene: Node,x: float,z: float) -> void:
	for step in range(500):
		if absf(scene.walker.position.x-x)<.08:break
		await physics_frame
		scene._move(Vector3.RIGHT if scene.walker.position.x<x else Vector3.LEFT)
	need(absf(scene.walker.position.x-x)<.1,"Long aisle x walk blocked.")
	for step in range(100):
		if absf(scene.walker.position.z-z)<.08:break
		await physics_frame
		scene._move(Vector3.BACK if scene.walker.position.z<z else Vector3.FORWARD)
	need(absf(scene.walker.position.z-z)<.1,"Long aisle side route blocked.")

func long_test(scene: Node) -> void:
	var began:=Time.get_ticks_msec()
	var exp=scene.expedition
	var city=scene.city
	need(not exp.prepare(42,13) and not exp.prepare(42,49) and Expedition.design(42,12).is_empty() and Expedition.design(42,48,48).is_empty(),"Unsupported sector count/index accepted.")
	var before_nodes:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var before_resources:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	var shared: Dictionary={}
	var seed: int=city.seed
	for total in [24,48]:
		seen.clear()
		scene._open_directory()
		scene._visit_retail()
		key(KEY_F)
		var panel=scene.retail_panel
		need(panel.is_open() and panel._expedition_length.get_selected_id()==12,"Default length changed.")
		for size in [Vector2i(960,600),Vector2i(600,960)]:
			root.size=size;await process_frame;await process_frame
			need(root.get_visible_rect().encloses(panel._expedition_length.get_global_rect()),"Length selector clipped.")
		root.size=Vector2i(960,600)
		choose_length(scene,total)
		await settle()
		need(exp.running and exp.sector_count==total and exp.seed==seed and exp.current==0 and not exp.story.enabled,"Explicit extended entry failed or fiction auto-enabled.")
		inspect_window(scene)
		for index in range(1,total):await walk_until(scene,Vector3.RIGHT,index)
		need(exp.current==total-1 and seen.size()==total and exp.caps[1].position.x==Expedition.ORIGIN_X+total*Expedition.CHUNK_LENGTH,"Far endpoint or complete physical chunk coverage missing.")
		need(not exp.track(Vector3(Expedition.ORIGIN_X+total*Expedition.CHUNK_LENGTH+1,.9,0)),"Request outside selected extent accepted.")
		await walk_coordinate(scene,Expedition.ORIGIN_X+total*Expedition.CHUNK_LENGTH-1,0)
		var far: Vector3=scene.walker.position
		key(KEY_F)
		need(scene.directory_panel.visible and scene.expedition_entry.has_focus(),"Far-end ordinary tool directory unavailable.")
		scene.retail_entry.grab_focus();key(KEY_ENTER)
		need(panel.is_open() and panel._expedition_length.disabled and panel._expedition_length.get_selected_id()==total and scene.walker.position==far,"Far-end catalogue changed active length or visitor.")
		panel._document_button.grab_focus();key(KEY_TAB)
		need(panel._recovery_button.has_focus(),"Locked active length skipped appended recovery action.")
		key(KEY_TAB)
		need(panel._blender_receipt_button.has_focus(),"Appended receipt action inaccessible with active expedition.")
		key(KEY_TAB)
		need(panel._choice.has_focus(),"Locked active length trapped keyboard focus.")
		key(KEY_ESCAPE);key(KEY_ESCAPE)
		need(exp.running and scene.walker.position==far,"Far-end tool close changed expedition.")
		# Upper cap remains solid at real final position. Story operates
		# at the actual far aisle, not just the former 12-chunk boundary.
		var marker: Vector3=exp.story_marker(total-1)
		scene.directory_button.grab_focus();key(KEY_TAB);key(KEY_ENTER)
		need(exp.story.enabled and exp.story.count==total and marker.is_finite(),"Extended optional story count/marker mismatch.")
		await walk_coordinate(scene,marker.x,signf(marker.z)*1.8)
		scene.story_collect.grab_focus();key(KEY_ENTER)
		need(exp.story.collected.has(total-1) and exp.story.supplies==1,"Actual far-aisle collection refused or miscounted.")
		await walk_coordinate(scene,marker.x,0)
		key(KEY_ESCAPE)
		need(not exp.story.enabled and exp.story.collected.is_empty(),"Extended fiction did not clear.")
		for index in range(total-2,-1,-1):await walk_until(scene,Vector3.LEFT,index)
		need(exp.current==0 and exp.chunks.has(0) and exp.caps[0].position.x==Expedition.ORIGIN_X,"Return physical traversal failed.")
		for i in range(12):
			need(Expedition.signature(seed,i,total)==Expedition.signature(seed,i),"Old v1 design signature changed with length.")
		verify_pool_totals(exp,total)
		if total==24: shared=seen.duplicate()
		else:
			for i in range(24):need(shared[i]==seen[i],"Overlapping actual chunk geometry changed with selected length.")
		key(KEY_F)
		need(scene.expedition_entry.has_focus() and scene.expedition_entry.text=="Return to Retail","Ordinary return not reachable in extended expedition.")
		# Blocked return leaves the current floor/chunks intact.
		scene._solid(city.RETAIL_START,Vector3(.8,1.6,.8),Color.WHITE)
		var blocked:=scene.get_child(scene.get_child_count()-1)
		await settle()
		var location: Vector3=scene.walker.position
		key(KEY_ENTER)
		need(exp.running and exp.chunks.size()==3 and scene.walker.position==location and scene.directory_room.text.contains("obstructed"),"Extended return bypassed collision or unloaded under visitor.")
		blocked.queue_free();await settle()
		key(KEY_ENTER);await settle()
		need(not exp.running and exp.sector_count==12 and exp.get_child_count()==0 and exp.chunks.is_empty() and exp.allocation_stats.is_empty(),"Extended return did not reset/unload.")
		verify_pool_released()
	# Pending cancellation and occupied start from actual longer selection.
	scene._open_directory();scene._visit_retail();key(KEY_F)
	choose_length(scene,48);key(KEY_ESCAPE);await settle()
	need(not exp.running and not exp.prepared and exp.sector_count==12 and exp.get_child_count()==0,"Cancelled 48 arrived late or retained state.")
	key(KEY_F)
	scene._solid(Expedition.START,Vector3(.8,1.6,.8),Color.WHITE)
	var obstruction:=scene.get_child(scene.get_child_count()-1)
	await settle()
	choose_length(scene,24);await settle()
	need(not exp.running and not exp.prepared and exp.sector_count==12 and exp.get_child_count()==0,"Occupied extended start accepted.")
	obstruction.queue_free();await settle()
	# Existing conventional directory direct action still defaults to 12.
	scene._expedition_action();await settle()
	need(exp.running and exp.sector_count==12,"Conventional default changed.")
	key(KEY_F);key(KEY_ENTER);await settle()
	need(not exp.running and exp.get_child_count()==0,"Conventional return failed.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Length selection/travel wrote profile.")
	var after_nodes:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var after_resources:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	need(before_nodes==after_nodes and before_resources==after_resources,"Extended expedition retained scene nodes/resources.")
	print("EXTENDED actual forward/reverse 24+48 sectors; peak descendants=",nodes_peak," meshes=",mesh_peak," shapes=",collision_peak," nodes=",before_nodes,"→",after_nodes," resources=",before_resources,"→",after_resources," local headless elapsed_ms=",Time.get_ticks_msec()-began)
