extends SceneTree
const Expedition = preload("res://retail_expedition.gd")
var errors := PackedStringArray()
var seen: Dictionary = {}
var nodes_peak := 0
var mesh_peak := 0
var collision_peak := 0
var start_ticks := 0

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

func inspect_window(scene: Node) -> void:
	var expedition = scene.expedition
	need(expedition.chunks.size()==3 and expedition.get_child_count()==5 and expedition.chunks.has(expedition.current),"Resident chunk window wrong.")
	var mesh_count: int = expedition.find_children("*","MeshInstance3D",true,false).size()
	var collisions: int = expedition.find_children("*","CollisionShape3D",true,false).size()
	nodes_peak=maxi(nodes_peak,expedition.find_children("*","Node",true,false).size())
	mesh_peak=maxi(mesh_peak,mesh_count)
	collision_peak=maxi(collision_peak,collisions)
	need(mesh_count<=100 and collisions<=40,"Generated resident geometry exceeded declared bound.")
	for index in expedition.chunks:
		var room: Node3D=expedition.chunks[index]
		need(room.position.x==Expedition.ORIGIN_X+index*Expedition.CHUNK_LENGTH and room.get_meta("chunk_id")==Expedition.design(expedition.seed,index).id and room.get_meta("design_sha256")==Expedition.signature(expedition.seed,index),"Stable chunk metadata disagrees with actual position.")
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
		expedition.clear()
		await settle()
		need(expedition.get_child_count()==0 and expedition.chunks.is_empty(),"Teardown left resident nodes.")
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
	for i in 10: key(KEY_TAB)
	need(scene.retail_panel._expedition_button.has_focus(),"Physical expedition action unavailable by old focus ring.")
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
