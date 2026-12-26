extends SceneTree
const Dream=preload("res://curtain_dream.gd")
const City=preload("res://city.gd")
const Assets=preload("res://city_assets.gd")
var failures:=PackedStringArray()
func _initialize() -> void: call_deferred("_run")
func need(ok: bool,message:String) -> void:
	if not ok: failures.append(message)
func key(code: Key) -> void:
	for down in [true,false]:
		var event:=InputEventKey.new()
		event.keycode=code;event.physical_keycode=code;event.pressed=down
		root.push_input(event,true)
func type_text(value:String) -> void:
	for i in value.length():
		for down in [true,false]:
			var event:=InputEventKey.new()
			event.unicode=value.unicode_at(i);event.pressed=down
			root.push_input(event,true)
func open_physical(scene:Node) -> void:
	scene._open_directory();scene._visit_curtain();key(KEY_F)
	need(scene.curtain_panel.is_open(),"Actual Curtain physical F unavailable.")
func start(scene:Node,value:String) -> void:
	var panel=scene.curtain_panel
	panel.dream_seed.grab_focus();panel.dream_seed.clear();type_text(value)
	key(KEY_TAB)
	need(panel.dream_button.has_focus(),"Explicit dream button inaccessible.")
	key(KEY_ENTER)
func settle() -> void:
	for i in range(4): await physics_frame
	await process_frame
func go(scene:Node,target:Vector3) -> void:
	for i in range(1000):
		if scene.walker.position.distance_to(target)<.08: return
		await physics_frame
		var delta: Vector3=target-scene.walker.position
		scene._move(Vector3(delta.x,0,delta.z))
	need(false,"Physical walk did not reach target "+str(target)+" from "+str(scene.walker.position))
func blocker(scene:Node,at:Vector3) -> StaticBody3D:
	var b:=StaticBody3D.new();b.position=at
	var shape:=CollisionShape3D.new();shape.shape=BoxShape3D.new();shape.shape.size=Vector3(1,2,1);b.add_child(shape)
	scene.add_child(b)
	return b
func geometry_hash(dream:Node) -> String:
	var rows:=PackedStringArray()
	for visual in dream.find_children("*","MeshInstance3D",true,false):
		var points: PackedVector3Array=visual.mesh.get_faces()
		rows.append(str(visual.global_transform)+"|"+str(points)+"|"+str(visual.visible))
	return "\n".join(rows).sha256_text()

func _run() -> void:
	root.size=Vector2i(960,600)
	var scene=load("res://archive.tscn").instantiate();root.add_child(scene)
	await settle()
	var dream=scene.dream
	var panel=scene.curtain_panel
	need(not dream.running and not dream.prepared and dream.get_child_count()==0,"Optional dream built before explicit entry.")
	open_physical(scene)
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size;await process_frame;await process_frame
		for item in [panel.editor,panel.save_button,panel.close_button,panel.dream_seed,panel.dream_button,panel.dream_status]:
			need(root.get_visible_rect().encloses(item.get_global_rect()),"Curtain control clipped "+str(size))
	root.size=Vector2i(960,600)
	for invalid in ["","-1","10000","abcd"]:
		start(scene,invalid)
		need(not dream.prepared and panel.is_open(),"Malformed seed started corridor.")
	# Cancel same-frame before the new physics geometry is ready.
	start(scene,"42");key(KEY_ESCAPE);await settle()
	need(not dream.running and not dream.prepared and dream.get_child_count()==0,"Pending Escape retained dream geometry.")
	open_physical(scene)
	var stop:=blocker(scene,Dream.START)
	await settle()
	start(scene,"42");await settle()
	need(panel.is_open() and not dream.running and dream.get_child_count()==0 and panel.dream_status.text.contains("refused"),"Obstructed arrival was not refused.")
	stop.queue_free();await settle()
	var seeds: Dictionary={}
	for seed in range(100):
		var spec:=Dream.design(seed)
		if not seeds.has(spec.variant): seeds[spec.variant]=seed
		if seeds.size()==3: break
	need(seeds.size()==3,"Missing seed configurations.")
	var initial_nodes:=Performance.get_monitor(Performance.OBJECT_NODE_COUNT)
	var initial_resources:=Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT)
	var hashes: Dictionary={}
	for variant in [0,1,2]:
		if not panel.is_open():open_physical(scene)
		var seed: int=seeds[variant]
		var expected:=Dream.design(seed)
		start(scene,str(seed));await settle()
		need(dream.running and scene.active_room=="dream" and dream.spec==expected and scene.walker.position.distance_to(Dream.START)<.1,"Dream configuration did not open.")
		need(dream.get_child_count()<75,"Dream geometry unbounded.")
		hashes[variant]=geometry_hash(dream)
		for mesh in dream.find_children("*","MeshInstance3D",true,false):
			var faces: PackedVector3Array=mesh.mesh.get_faces()
			for j in range(0,faces.size(),3):
				var a: Vector3=mesh.global_transform*faces[j]
				var b: Vector3=mesh.global_transform*faces[j+1]
				var c: Vector3=mesh.global_transform*faces[j+2]
				for branch in range(2):
					var x: float=expected.branches[branch]
					var z:= -7.0 if branch==0 else 7.0
					for y in [.6,1.6,2.0]:
						need(Geometry3D.segment_intersects_triangle(Dream.ORIGIN+Vector3(2,y,0),Dream.ORIGIN+Vector3(32,y,0),a,b,c)==null,"Visible geometry crosses fixed main route.")
						need(Geometry3D.segment_intersects_triangle(Dream.ORIGIN+Vector3(x,y,0),Dream.ORIGIN+Vector3(x,y,z),a,b,c)==null,"Visible geometry crosses branch approach.")
		for i in range(2):
			var side:= -1 if i==0 else 1
			var x: float=expected.branches[i]
			await go(scene,Dream.ORIGIN+Vector3(x,.9,0))
			await go(scene,Dream.ORIGIN+Vector3(x,.9,6*side))
			need(dream.running and dream.contains(scene.walker.position),"Branch physical crossing lost dream.")
			# Actual walls and seats remain solid, the aisle and return open.
			need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Dream.ORIGIN+Vector3(x,.9,9.1*side)),Vector3.ZERO,null,.001,true),"Waiting-room solid bench missing.")
			need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Dream.ORIGIN+Vector3(x+4,.9,7*side)),Vector3.ZERO,null,.001,true),"Waiting-room boundary missing.")
			await go(scene,Dream.ORIGIN+Vector3(x,.9,0))
		await go(scene,Dream.ORIGIN+Vector3(32,.9,0))
		key(KEY_F)
		need(scene.directory_panel.visible and scene.curtain_entry.has_focus(),"Dream F conventional directory inaccessible.")
		key(KEY_ENTER)
		need(panel.is_open() and panel.dream_active,"Journal inaccessible from dream.")
		key(KEY_ESCAPE)
		need(scene.directory_panel.visible,"Existing journal return to ordinary directory changed.")
		key(KEY_ESCAPE)
		key(KEY_ESCAPE)
		await settle()
		need(not dream.running and dream.get_child_count()==0 and scene.walker.position.is_equal_approx(City.CURTAIN_START),"Escape did not return and unload.")
	# Re-enter exact seed; same spec, explicit return with blocked primary fallback.
	open_physical(scene);start(scene,str(seeds[0]));await settle()
	need(dream.spec==Dream.design(seeds[0]) and geometry_hash(dream)==hashes[0],"Repeated seed changed actual geometry.")
	stop=blocker(scene,City.CURTAIN_START);await settle()
	key(KEY_ESCAPE);await settle()
	need(not dream.running and scene.walker.position.is_equal_approx(City.START),"Blocked primary return did not use checked Central fallback.")
	stop.queue_free();await settle()
	# When all three fixed exits are blocked, do not teleport or unload
	# under the visitor. An existing conventional tool route remains usable.
	open_physical(scene);start(scene,"42");await settle()
	var blockers: Array[StaticBody3D]=[]
	for target in [City.CURTAIN_START,City.START,scene.ARCHIVE_START]:
		blockers.append(blocker(scene,target))
	await settle()
	var at: Vector3=scene.walker.position
	key(KEY_ESCAPE);await settle()
	need(dream.running and scene.walker.position==at and scene.location_label.text.contains("obstructed"),"All-blocked exit removed the visitor floor or lied.")
	key(KEY_F);scene._visit_memory();await settle()
	need(not dream.running and scene.walker.position.is_equal_approx(City.MEMORY_START),"Safe alternate directory route unavailable after blocked return.")
	for b in blockers: b.queue_free()
	await settle()
	# Actual explicit return button, not a simulated narrative event.
	open_physical(scene);start(scene,"0");await settle()
	key(KEY_F);key(KEY_ENTER)
	panel.dream_button.grab_focus();key(KEY_ENTER);await settle()
	need(not dream.running and scene.walker.position.is_equal_approx(City.CURTAIN_START),"Explicit journal return did not unload.")
	# Conventional access without movement; ordinary checked travel leaves dream.
	scene._open_directory();scene._visit("city");scene._open_directory();scene.curtain_entry.grab_focus();key(KEY_ENTER)
	need(panel.is_open() and scene.walker.position.is_equal_approx(City.START),"Conventional journal entry moved visitor.")
	start(scene,"9999");await settle()
	key(KEY_F);scene._visit_memory();await settle()
	need(not dream.running and dream.get_child_count()==0 and scene.walker.position.is_equal_approx(City.MEMORY_START),"Ordinary checked travel retained fictional geometry.")
	need(not FileAccess.file_exists("user://curtain-journal-v1.txt") and not FileAccess.file_exists("user://city-layout-v1.json") and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Dream wrote operational or profile files.")
	var last_nodes:=Performance.get_monitor(Performance.OBJECT_NODE_COUNT)
	var last_resources:=Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT)
	need(last_nodes==initial_nodes and last_resources==initial_resources,"Session dream node/resource lifetime leaked.")
	print("Dream lifecycle nodes ",initial_nodes," -> ",last_nodes," resources ",initial_resources," -> ",last_resources)
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_CURTAIN_DREAM_OK")
	quit(0 if failures.is_empty() else 1)
