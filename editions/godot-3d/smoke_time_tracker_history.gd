extends SceneTree
const Review=preload("res://time_tracker_review.gd")
const OperationsPanel=preload("res://operations_panel.gd")
var errors:=PackedStringArray()

func _initialize() -> void:
	_run.call_deferred()

func need(ok: bool,message: String) -> void:
	if not ok: errors.append(message)

func key(code: Key) -> void:
	for down: bool in [true,false]:
		var event:=InputEventKey.new()
		event.keycode=code
		event.physical_keycode=code
		event.pressed=down
		root.push_input(event,true)

func reach(target: Control) -> bool:
	for i: int in 100:
		if root.gui_get_focus_owner()==target: return true
		key(KEY_TAB)
	return false

func compact(control: Control) -> bool:
	var rect:=control.get_global_rect()
	return rect.position.x>=0 and rect.position.y>=0 and rect.end.x<=root.get_visible_rect().end.x and rect.end.y<=root.get_visible_rect().end.y

func find_button(host: Node,caption: String) -> Button:
	if host is Button and host.text==caption: return host
	for child: Node in host.get_children():
		var found:=find_button(child,caption)
		if found!=null: return found
	return null

func _cubicle_original(city:Node) -> bool:
	if not city._agent_cubicle_meshes.is_empty():return false
	for visual in city._agent_cubicle_targets:
		var spec:Dictionary=city._agent_cubicle_targets[visual]
		if visual.mesh!=spec.mesh or visual.material_override!=spec.material or visual.global_transform!=spec.world:return false
	return true

func _cubicle_math(city:Node) -> void:
	var counts:Array[int]=[]
	var total_bytes:=0
	for kind:String in ["desk","top","partition"]:
		var mesh:ArrayMesh=city._agent_cubicle_meshes[kind]
		var size:Vector3=city.AgentCubicleMesh.DESK_SIZE if kind=="desk" else (city.AgentCubicleMesh.TOP_SIZE if kind=="top" else city.AgentCubicleMesh.PARTITION_SIZE)
		need(mesh.get_aabb().size.is_equal_approx(size) and mesh.get_aabb().position.is_equal_approx(-size*.5),"Cubicle changed old visual bounds.")
		var triangles:Array=[]
		var count:=0
		for i in mesh.get_surface_count():
			var mat:=mesh.surface_get_material(i) as StandardMaterial3D
			need(mat!=null and not mat.emission_enabled and mat.shading_mode==BaseMaterial3D.SHADING_MODE_PER_PIXEL,"Cubicle simulated work light or missing physical material.")
			if kind=="partition" and i==1:
				need(mat.albedo_texture!=null and mat.normal_texture!=null and mat.roughness_texture!=null and mat.albedo_texture.get_width()==256 and mat.albedo_texture.get_height()==256 and mat.normal_enabled and mat.uv1_world_triplanar,"Original woven partition maps missing.")
			else:
				need(mat.albedo_texture==null and mat.normal_texture==null and mat.roughness_texture==null,"Unexpected furniture texture.")
			var arr:=mesh.surface_get_arrays(i)
			var verts:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
			var normals:PackedVector3Array=arr[Mesh.ARRAY_NORMAL]
			need(verts.size()%3==0 and normals.size()==verts.size() and arr[Mesh.ARRAY_INDEX]==null,"Unexpected cubicle vertex/index contract.")
			total_bytes+=(verts.size()+normals.size())*12
			for j in range(0,verts.size(),3):
				var n:=normals[j]
				var va:=verts[j]
				var vb:=verts[j+1]
				var vc:=verts[j+2]
				need(va.is_finite() and vb.is_finite() and vc.is_finite() and n.is_finite() and is_equal_approx(n.length(),1.0) and n.is_equal_approx(normals[j+1]) and n.is_equal_approx(normals[j+2]) and (vb-va).cross(vc-va).dot(n)<0.0,"Degenerate, nonfinite or reversed cubicle face.")
				for vertex:Vector3 in [va,vb,vc]:need(absf(vertex.x)<=size.x*.5+.00001 and absf(vertex.y)<=size.y*.5+.00001 and absf(vertex.z)<=size.z*.5+.00001,"Cubicle triangle leaves original bounds.")
				triangles.append([va,vb,vc])
				count+=1
		counts.append(count)
		if kind=="desk":
			for side:int in [-1,1]:
				for z:float in [0,.84]:
					var origin:=Vector3(side*2.0,-.04,z)
					var nearest:=INF
					for tri in triangles:
						var hit:Variant=Geometry3D.ray_intersects_triangle(origin,Vector3(-side,0,0),tri[0],tri[1],tri[2])
						if hit!=null:nearest=minf(nearest,origin.distance_to(hit))
					need(is_inf(nearest) if z==0 else is_equal_approx(nearest,1.2),"Open knee recess or inert drawer pulls not actual two-sided geometry.")
		if kind=="partition":
			for side:int in [-1,1]:
				for x:float in [0,1.55]:
					var origin:=Vector3(x,0,side)
					var nearest:=INF
					for tri in triangles:
						var hit:Variant=Geometry3D.ray_intersects_triangle(origin,Vector3(0,0,-side),tri[0],tri[1],tri[2])
						if hit!=null:nearest=minf(nearest,origin.distance_to(hit))
					need(is_equal_approx(nearest,.94 if x==0 else .91),"Partition face is not recessed behind its frame.")
	need(counts==[772,88,220] and total_bytes==77760,"Exact cubicle shared mesh budget changed: "+str([counts,total_bytes]))
	print("AGENT_CUBICLE_SURFACES shared_triangles=",counts," mounted_triangles=",counts[0]*6+counts[1]*6+counts[2]*6," raw_vertex_normal_bytes=",total_bytes)

func _run() -> void:
	var args:=OS.get_cmdline_user_args()
	if args.size()!=2 or args[0] not in ["review","reopen"]:quit(2);return
	var corpus:Array=JSON.parse_string(FileAccess.get_file_as_string(args[1]))
	var records:=[]
	for row:Dictionary in corpus:
		var r:=Review.review(row.text)
		need(r.ok==row.valid,"Oracle case mismatch "+str(records.size()))
		if r.ok:
			need(r.total==int(row.total) and r.stopped==int(row.stopped) and r.interrupted==int(row.interrupted) and r.recordedWallMs==int(row.recordedWallMs),"Historical numeric mismatch.")
			need(Review.duration_summary(r)==row.summary and Review.format_review(r).contains(row.summary),"Exact shared duration display mismatch.")
			records.append(r)
		else:records.append({"ok":false})
	print("TIME_TRACKER_ORACLE:",JSON.stringify(records))
	root.size=Vector2i(960,600)
	var scene:Node=(load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var origin:Vector3=scene.walker.position
	var city:Node=scene.city
	var cubicle_hall:Node3D=city.get_node("AgentAnnex")
	var original_nodes:=cubicle_hall.get_child_count()
	need(city._agent_cubicle_targets.size()==18 and _cubicle_original(city),"Startup allocated or lost original cubicle visuals.")
	var old_power:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var panel:Control=scene.time_tracker_history
	need(reach(scene.directory_button),"Directory not reachable.")
	key(KEY_ENTER)
	await process_frame
	need(scene.directory_panel.visible and compact(scene.directory_panel),"Initial directory overflow.")
	need(reach(scene.time_tracker_entry),"Conventional history route missing.")
	key(KEY_ENTER)
	await process_frame
	need(panel.is_open() and panel.source.has_focus() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed.","History not opened empty/focused.")
	need(scene.walker.position==origin and not scene.main_hud.visible,"Opening history moved visitor or left HUD.")
	need(compact(panel) and compact(panel.source) and compact(panel.close_button),"Landscape history overflow.")
	if args[0]=="review":
		var source:TextEdit=panel.source
		var output:Label=panel.result
		var old_review:Button=panel.review_button
		var old_back:Button=panel.close_button
		source.insert_text_at_caret(corpus[1].text)
		need(reach(panel.review_button),"Manual Review unreachable.")
		key(KEY_ENTER)
		await process_frame
		need(output.text.contains(corpus[1].summary) and output.text.contains("Interrupted (duration unknown): 1") and output.text.contains("NOT live or authenticated"),"Actual historical review missing or deferred edit erased it.")
		for index: int in [5,6]:
			need(reach(source),"Edge duration input unreachable.")
			source.text=corpus[index].text
			need(reach(panel.review_button),"Edge duration Review unreachable.")
			key(KEY_ENTER)
			await process_frame
			need(output.text.contains(corpus[index].summary),"Mounted edge duration differs.")
		need(reach(source),"Input unreachable after Review.")
		need(output.text=="No historical counts reviewed.","Input focus retained old count.")
		source.text=corpus.filter(func(row): return not row.valid)[0].text
		need(reach(panel.review_button),"Hostile Review unreachable.")
		key(KEY_ENTER)
		await process_frame
		need(output.text.begins_with("Not reviewed"),"Hostile input accepted.")
		need(reach(panel.clear_button),"Clear unreachable.")
		key(KEY_ENTER)
		need(source.text.is_empty() and not source.has_undo() and source.has_focus(),"Clear did not scrub source/undo/focus.")
		source.insert_text_at_caret("x".repeat(300))
		need(reach(panel.review_button),"Immediate oversized Review unreachable.")
		key(KEY_ENTER)
		need(source.text.is_empty() and not source.has_undo() and panel._reviewed_digest.is_empty() and output.text.begins_with("Not reviewed"),"Immediate oversize accepted or retained.")
		need(reach(panel.clear_button),"Second Clear unreachable.")
		key(KEY_ENTER)
		source.insert_text_at_caret(corpus[3].text)
		need(reach(panel.review_button),"Maximum aggregate Review unreachable.")
		key(KEY_ENTER)
		await process_frame
		need(output.text.contains(corpus[3].summary),"Maximum aggregate not exact.")
		need(not OperationsPanel.review(corpus[3].text).ok,"Existing operations/workforce receiver accepted the distinct history format.")
		need(compact(panel) and compact(output) and compact(panel.close_button),"Landscape reviewed history overflow.")
		root.size=Vector2i(600,960)
		await process_frame
		need(compact(panel) and compact(output) and compact(panel.close_button),"Portrait reviewed history overflow.")
		root.size=Vector2i(960,600)
		await process_frame
		# Escape closes; old direct/submit controls cannot navigate/repaint a newer panel.
		key(KEY_ESCAPE)
		need(scene.directory_panel.visible and scene.time_tracker_entry.has_focus() and source.text.is_empty() and not source.has_undo() and output.text=="No historical counts reviewed.","Escape did not scrub/restore exact directory focus.")
		key(KEY_ENTER)
		need(panel.is_open() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed.","Reopen retained report.")
		old_review.pressed.emit()
		old_back.pressed.emit()
		need(panel.is_open() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed.","Stale controls affected reopened history.")
		root.size=Vector2i(600,960)
		await process_frame
		need(compact(panel) and compact(panel.source) and compact(panel.close_button),"Portrait history overflow.")
		need(reach(panel.close_button),"Back unreachable.")
		key(KEY_ENTER)
		await process_frame
		need(scene.directory_panel.visible and scene.time_tracker_entry.has_focus() and compact(scene.directory_panel),"Portrait directory Back failed.")
		root.size=Vector2i(960,600)
		await process_frame
		# Existing registered Enterprise operations kiosk via checked shortcut
		# and actual F physical interaction. History is an explicit separate
		# action; it neither changes registry nor accepts workforce URLs.
		var enterprise:=find_button(scene.directory_panel,"Visit Enterprise annex")
		need(enterprise!=null and reach(enterprise),"Enterprise route unavailable.")
		key(KEY_ENTER)
		await physics_frame
		need(scene.active_room=="enterprise" and scene.city.interact_at(scene.walker.position)=="operations-report","Registered operations kiosk approach failed.")
		var kiosk:Vector3=scene.walker.position
		key(KEY_F)
		need(scene.operations_panel.is_open() and not panel.is_open(),"Physical F did not open existing operations review.")
		scene.operations_panel._source.insert_text_at_caret("Private operations fixture, not transferred.")
		need(reach(scene.operations_panel._history_entry),"Physical operations history action unreachable.")
		key(KEY_ENTER)
		need(panel.is_open() and panel.source.has_focus() and not scene.operations_panel.is_open() and scene.operations_panel._source.text.is_empty() and not scene.operations_panel._source.has_undo(),"Physical explicit transition did not scrub old operations review.")
		need(scene.walker.position==kiosk and panel.source.text.is_empty(),"Physical history moved visitor or carried source.")
		panel.source.insert_text_at_caret(corpus[0].text)
		need(reach(panel.review_button),"Physical history Review unavailable.")
		key(KEY_ENTER)
		await process_frame
		need(panel.result.text.contains(corpus[0].summary),"Empty report fabricated measured duration.")
		key(KEY_ESCAPE)
		need(scene.directory_button.has_focus() and scene.walker.position==kiosk and not panel.is_open(),"Physical history exit moved visitor or lost focus.")
		scene.time_tracker_entry.pressed.emit()
		scene.operations_panel._history_entry.pressed.emit()
		need(not panel.is_open() and scene.main_hud.visible,"Hidden launch controls opened History.")
	if panel.is_open(): key(KEY_ESCAPE)
	if scene.directory_panel.visible: scene._close_directory()
	# Independent Agent Annex original history station. Existing signed
	# Crew route is preserved; station is a passive 7-mesh/2-label object.
	scene._open_city_map()
	scene._travel_city_kiosk("agent.crew")
	await physics_frame
	need(scene.active_room=="agent" and scene.city.interact_at(scene.walker.position)==scene.city.AGENT_SERVICE,"Existing signed crew approach unavailable.")
	await process_frame
	await process_frame
	need(city._agent_cubicle_meshes.size()==3 and city._agent_cubicle_sources_ok(true),"Actual Agent visit did not mount shared cubicle visuals.")
	if city._agent_cubicle_meshes.size()==3:
		_cubicle_math(city)
		var shared:Mesh=city._agent_cubicle_meshes.desk
		for visual in city._agent_cubicle_targets:
			var spec:Dictionary=city._agent_cubicle_targets[visual]
			if spec.kind!="top":
				need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(visual.global_position.x,.9,visual.global_position.z)),Vector3.ZERO,null,.001,true),"Original cubicle collision disappeared.")
		await process_frame
		need(city._agent_cubicle_meshes.get("desk")==shared and cubicle_hall.get_child_count()==original_nodes,"Repeated frame reallocated or inserted furniture nodes.")
		OS.low_processor_usage_mode=true
		await process_frame
		await process_frame
		need(_cubicle_original(city),"Low power failed to restore old cubicle geometry.")
		OS.low_processor_usage_mode=false
		await process_frame
		await process_frame
		need(city._agent_cubicle_meshes.size()==3 and city._agent_cubicle_meshes.get("desk")!=shared,"Qualified ordinary view did not rebuild.")
		var foreign_view:=Camera3D.new()
		root.add_child(foreign_view)
		foreign_view.make_current()
		await process_frame
		await process_frame
		need(_cubicle_original(city) and foreign_view.is_current(),"Foreign camera retained cubicle detail or lost ownership.")
		scene.first_person_camera.make_current()
		foreign_view.queue_free()
		await process_frame
		await process_frame
		var target:MeshInstance3D=city._agent_cubicle_targets.keys()[0]
		var original:Dictionary=city._agent_cubicle_targets[target]
		var independent:=StandardMaterial3D.new()
		var replacement:=BoxMesh.new()
		target.mesh=replacement
		target.material_override=independent
		await process_frame
		await process_frame
		need(city._agent_cubicle_meshes.is_empty() and target.mesh==replacement and target.material_override==independent and city._agent_cubicle_refused,"Foreign geometry/material conflict overwritten or visuals retained.")
		for visual in city._agent_cubicle_targets:
			if visual!=target:need(visual.mesh==city._agent_cubicle_targets[visual].mesh and visual.material_override==city._agent_cubicle_targets[visual].material,"Unrelated original cubicle visual not restored.")
		target.mesh=original.mesh
		target.material_override=original.material
		await process_frame
		need(city._agent_cubicle_meshes.is_empty(),"Conflicted owner reallocated in same context.")
		scene._open_directory()
		need(_cubicle_original(city),"Directory did not restore original cubicles.")
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
		need(city._agent_cubicle_meshes.size()==3,"Safe context did not reapply corrected cubicles.")
	key(KEY_H)
	need(not panel.is_open(),"Signed crew kiosk mistakenly opened History.")
	key(KEY_F)
	need(scene.roster_panel.visible and _cubicle_original(city),"Old signed crew F route changed or retained cubicle resources.")
	key(KEY_ESCAPE)
	var station:Node3D=scene.city.get_node("AgentAnnex/WorkHistoryStation")
	need(station.get_child_count()==9 and station.get_children().all(func(n):return n is MeshInstance3D or n is Label3D) and station.get_children().filter(func(n):return n is Label3D).size()==2,"Station is not bounded passive geometry and grouped signage.")
	need(scene.location_label.text.contains("press H"),"No visible keyboard instruction.")
	scene.walker.position=Vector3(-6.6,.9,156.02)
	scene.walker.rotation.y=0
	await physics_frame
	key(KEY_H)
	need(not panel.is_open(),"Wrong facing accepted.")
	scene.walker.rotation.y=PI
	await physics_frame
	var physical:Vector3=scene.walker.position
	need(scene._physical_history_available() and scene._city_approach_clear(Vector3(-6.6,.9,156.02)),"History approach is unavailable or obstructed.")
	var modified:=InputEventKey.new()
	modified.keycode=KEY_H
	modified.physical_keycode=KEY_H
	modified.pressed=true
	modified.alt_pressed=true
	root.push_input(modified,true)
	need(not panel.is_open(),"Modified H accepted.")
	scene._open_directory()
	key(KEY_H)
	scene._open_physical_history()
	need(not panel.is_open(),"Modal behind physical entry accepted.")
	scene._close_directory()
	var foreign:=Camera3D.new()
	root.add_child(foreign)
	foreign.make_current()
	key(KEY_H)
	scene._open_physical_history()
	need(not panel.is_open() and root.get_camera_3d()==foreign,"Foreign camera seized.")
	scene.first_person_camera.make_current()
	foreign.queue_free()
	station.hide()
	key(KEY_H)
	need(not panel.is_open() and station.get_children().all(func(n):return not n.is_visible_in_tree()),"Hidden prop or signage remained active.")
	station.show()
	var anchor:Transform3D=station.transform
	station.position.z-=.4
	key(KEY_H)
	need(not panel.is_open(),"Relocated object accepted expected old location.")
	station.transform=anchor
	station.rotation.y=.2
	key(KEY_H)
	need(not panel.is_open(),"Rotated object accepted.")
	station.transform=anchor
	station.name="DetachedHistory"
	var substitute:=Node3D.new()
	substitute.name="WorkHistoryStation"
	substitute.position=station.position
	station.get_parent().add_child(substitute)
	key(KEY_H)
	need(not panel.is_open(),"Same-name substitute accepted.")
	station.get_parent().remove_child(substitute)
	substitute.queue_free()
	station.name="WorkHistoryStation"
	var registry:Dictionary=scene.city.registry
	scene.city.registry={}
	key(KEY_H)
	need(not panel.is_open(),"Invalid registry allowed History station.")
	scene.city.registry=registry
	key(KEY_H)
	need(panel.is_open() and panel.source.has_focus() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed." and panel._link==null and panel.close_button.text=="Back to Agent annex" and scene.walker.position.distance_to(physical)<.02 and _cubicle_original(city),"Physical H not an empty mounted review.")
	root.size=Vector2i(600,960)
	await process_frame
	need(compact(panel) and compact(panel.source) and compact(panel.close_button),"Physical portrait overflow.")
	panel.source.insert_text_at_caret(corpus[1].text)
	need(reach(panel.review_button),"Physical Review inaccessible.")
	key(KEY_ENTER)
	await process_frame
	need(panel.result.text.contains("12345 ms") and panel._link==null,"Direct station not real historical review.")
	var stale_review:Button=panel.review_button
	var stale_back:Button=panel.close_button
	var stale_local:Button=panel.local_button
	var stale_source:TextEdit=panel.source
	var stale_result:Label=panel.result
	need(reach(panel.close_button),"Physical Back inaccessible.")
	key(KEY_ENTER)
	need(not panel.is_open() and stale_source.text.is_empty() and not stale_source.has_undo() and stale_result.text=="No historical counts reviewed." and scene.directory_button.has_focus() and scene.walker.position.distance_to(physical)<.02,"Physical Back failed to scrub and return.")
	scene._open_directory()
	scene._open_time_tracker_history()
	stale_review.pressed.emit()
	stale_back.pressed.emit()
	stale_local.pressed.emit()
	need(panel.is_open() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed." and panel._link==null and panel.close_button.text=="Back","Held physical callbacks affected later conventional history.")
	key(KEY_ESCAPE)
	need(scene.directory_panel.visible and scene.time_tracker_entry.has_focus(),"Conventional Escape altered by physical station.")
	scene._close_directory()
	key(KEY_H)
	need(panel.is_open() and panel._link==null and panel.source.text.is_empty(),"Physical reopen retained history or receiver.")
	key(KEY_ESCAPE)
	need(not panel.is_open() and scene.directory_button.has_focus() and scene.walker.position.distance_to(physical)<.02,"Physical Escape did not return visitor.")
	# Exercise repeated actual open/close and deferred disposal. Count actual
	# mesh faces and steady state Godot object monitors (not frame performance).
	var triangles:=0
	for child:Node in station.get_children():
		if child is MeshInstance3D: triangles+=child.mesh.get_faces().size()/3
	need(triangles==84,"Unexpected original geometry triangle count.")
	await process_frame
	await process_frame
	var nodes_before:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_before:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	var peak:=nodes_before
	for i:int in 10:
		key(KEY_H)
		need(panel.is_open() and panel.source.text.is_empty() and panel._link==null,"Repeat physical session not fresh.")
		peak=maxi(peak,int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)))
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
	var nodes_after:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_after:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	need(nodes_after==nodes_before and resources_after==resources_before and station.get_child_count()==9,"Repeated sessions retained nodes/resources.")
	print("HISTORY_STATION_LIFETIME triangles=",triangles," nodes=",nodes_before,"->",nodes_after," peak=",peak," resources=",resources_before,"->",resources_after)
	OS.low_processor_usage_mode=old_power
	for error:String in errors:printerr(error)
	if errors.is_empty():print("GODOT_3D_TIME_TRACKER_HISTORY_OK:",args[0],":",records.size())
	quit(0 if errors.is_empty() else 1)
