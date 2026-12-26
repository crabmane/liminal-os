extends SceneTree
## Actual loaded GLB triangle and fallback checks; no graphics-driver claim.
const Assets=preload("res://city_assets.gd")
var failures := PackedStringArray()
const ID := "BROADCAST_CRT"

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: failures.append(message)

func inside(point: Vector3,at: Vector3,size: Vector3) -> bool:
	var local := (point-at).abs()
	var limit := size*0.5+Vector3.ONE*0.0001
	return local.x<=limit.x and local.y<=limit.y and local.z<=limit.z

func _test() -> void:
	var scene=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await physics_frame
	var city=scene.city
	var hall: Node3D=city.get_node_or_null("BroadcastAnnex")
	var refused := "invalid" in OS.get_cmdline_user_args()
	need(hall!=null and city.kiosks.size()==13,"Original v10 studio registry unavailable.")
	need(Assets.ASSETS.size()==4 and Assets.verify_asset(ID).is_empty() and Assets.load_model(ID)==null,"CRT leaked into existing Retail asset catalogue.")
	need(Assets.load_model("../broadcast_assets/"+ID)==null,"Unapproved asset ID accepted.")
	need((Assets.load_broadcast_console()==null)==refused,"CRT pin failure or incorrect fallback.")
	if hall==null:
		_finish()
		return
	var zs := [65.5,69.0,74.0]
	for index in zs.size():
		var z: float=zs[index]
		var base: StaticBody3D=hall.get_node("BroadcastCabinetCollider_%02d" % index)
		var top: StaticBody3D=hall.get_node("BroadcastMonitorCollider_%02d" % index)
		var screen: MeshInstance3D=hall.get_node("BroadcastScreenFallback_%02d" % index)
		var model: Node3D=hall.get_node_or_null("BroadcastCRT_%02d" % index)
		var base_at:=Vector3(34.4,0.55,z)
		var top_at:=Vector3(34.4,1.65,z)
		var base_size:=Vector3(1.6,1.1,2.4)
		var top_size:=Vector3(1.3,1.1,1.4)
		need(base.global_position.is_equal_approx(base_at) and top.global_position.is_equal_approx(top_at),"Existing collider coordinates changed.")
		for entry in [[base,base_size],[top,top_size]]:
			var body: StaticBody3D=entry[0]
			var collision: CollisionShape3D=body.get_child(1)
			need(collision.shape is BoxShape3D and collision.shape.size.is_equal_approx(entry[1]) and body.collision_layer==1 and not collision.disabled,"Original physical collision changed.")
			need(body.get_child(0).visible==refused,"Fallback original box visibility contradicts pin state.")
		need(screen.visible==refused and (model==null)==refused,"Fallback monitor face or loaded CRT state wrong.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(34.4,0.9,z)),Vector3.ZERO,null,0.001,true),"Existing side cabinet collision missing.")
		need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(32.8,0.9,z)),Vector3.ZERO,null,0.001,true),"Retained studio aisle obstructed.")
		if model==null: continue
		need(model.position.is_equal_approx(Vector3(34.4,0,z)) and is_equal_approx(model.rotation.y,-PI/2) and model.get_meta("decorative_only"),"CRT placement/facing metadata changed.")
		need(Assets._mesh_only(model),"Loaded model gained script, collider or nonmesh node.")
		var triangles:=0
		var min_x:=INF
		var max_x:=-INF
		for visual in model.find_children("*","MeshInstance3D",true,false):
			var mesh=visual.mesh
			var faces: PackedVector3Array=mesh.get_faces()
			triangles+=faces.size()/3
			for i in range(0,faces.size(),3):
				var points: Array[Vector3]=[visual.global_transform*faces[i],visual.global_transform*faces[i+1],visual.global_transform*faces[i+2]]
				var in_base := points.all(func(p): return inside(p,base_at,base_size))
				var in_top := points.all(func(p): return inside(p,top_at,top_size))
				need(in_base or in_top,"Actual transformed rendered triangle left original collider envelope.")
				for point in points:
					min_x=minf(min_x,point.x)
					max_x=maxf(max_x,point.x)
				for route in [[Vector3(24,1.6,90.5),Vector3(24,1.6,72)],[Vector3(24,1.6,72),Vector3(28,1.6,71)],[Vector3(32.8,1.6,64),Vector3(32.8,1.6,76)]]:
					need(Geometry3D.segment_intersects_triangle(route[0],route[1],points[0],points[1],points[2])==null,"Imported visible mesh crossed retained studio route.")
			for surface in mesh.get_surface_count():
				var mat=mesh.surface_get_material(surface)
				need(mat is StandardMaterial3D and not mat.emission_enabled,"Inactive CRT material unexpectedly emits.")
		need(triangles==624 and min_x>33.6 and max_x<35.2,"Actual CRT triangle count or world orientation/bounds changed: "+str(triangles))
	# The actual existing functional status terminal remains accessible.
	need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,city.BROADCAST_START),Vector3.ZERO,null,0.001,true),"Existing CRT placement obstructed status desk approach.")
	need(city.interact_at(city.BROADCAST_START)==city.BROADCAST_SERVICE,"Existing status desk registration changed.")
	scene._open_directory()
	scene._visit_broadcast()
	scene._open_broadcast()
	need(scene.broadcast_panel.is_open() and scene.broadcast_panel._peer==null,"Original status terminal unavailable or performed unrequested read.")
	_finish()

func _finish() -> void:
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_BROADCAST_ASSET_FALLBACK_OK" if "invalid" in OS.get_cmdline_user_args() else "GODOT_3D_BROADCAST_ASSET_OK")
	quit(0 if failures.is_empty() else 1)
