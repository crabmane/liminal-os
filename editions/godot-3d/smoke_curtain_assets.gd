extends SceneTree
## Actual imported mesh envelopes/UVs and original fallback with stale cache.
const Assets=preload("res://city_assets.gd")
const ID="CURTAIN_DRAPE"
const PATH="res://curtain_assets/CURTAIN_DRAPE.glb.raw"
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: failures.append(message)

func key(code: Key) -> void:
	for pressed in [true,false]:
		var e := InputEventKey.new()
		e.keycode=code
		e.physical_keycode=code
		e.pressed=pressed
		root.push_input(e,true)

func inside(p: Vector3,center: Vector3) -> bool:
	var offset := (p-center).abs()
	return offset.x<=0.2601 and offset.y<=2.0001 and offset.z<=0.0801

func tamper_fixture() -> bool:
	# This test may only alter a disposable, opt-in project copy made by
	# the Python harness. The production project and exported pack stay read-only.
	if not FileAccess.file_exists("res://.curtain-test-copy") or FileAccess.get_file_as_string("res://.curtain-test-copy")!="disposable curtain cache tamper fixture": return false
	var original := Assets.load_curtain_drape()
	if original==null or not Assets.scenes.has(ID): return false
	var file := FileAccess.open(PATH,FileAccess.READ_WRITE)
	if file==null or file.get_length()!=24188: return false
	file.seek(file.get_length()-1)
	var old := file.get_8()
	file.seek(file.get_length()-1)
	file.store_8(old^1)
	file.close()
	# A cached legitimate decode must not bypass an altered raw file.
	return Assets.scenes.has(ID) and Assets.scenes[ID]==original and Assets.load_curtain_drape()==null

func _test() -> void:
	var args:=OS.get_cmdline_user_args()
	var refused := "cache-tamper" in args or "missing" in args
	if "cache-tamper" in args:
		if not tamper_fixture():
			need(false,"Disposable actual cache-tamper setup/refusal failed.")
			_finish(refused)
			return
	var scene=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await physics_frame
	var city=scene.city
	var hall: Node3D=city.get_node_or_null("CurtainAnnex")
	need(hall!=null and city.kiosks.size()==13,"Original v10 Curtain registry unavailable.")
	need(Assets.ASSETS.size()==4 and Assets.verify_asset(ID).is_empty() and Assets.load_model(ID)==null and Assets.load_model("../curtain_assets/"+ID)==null,"Drape leaked into Retail asset paths.")
	need(Assets.BROADCAST_ASSETS.size()==1 and Assets.load_broadcast_console()!=null,"Separate prior Broadcast pin changed.")
	need((Assets.load_curtain_drape()==null)==refused,"Curtain pin/fallback inconsistent.")
	if hall==null:
		_finish(refused)
		return
	var mesh_ids := {}
	var actual_count:=0
	var fallbacks:=0
	for side in [-1,1]:
		var suffix := "North" if side<0 else "South"
		for i in range(20):
			var center:=Vector3(-23.5-i,2.05,22+side*7.65)
			var model: Node3D=hall.get_node_or_null("CurtainDrape_%s_%02d" % [suffix,i])
			var fallback: MeshInstance3D=hall.get_node_or_null("CurtainFoldFallback_%s_%02d" % [suffix,i])
			need((model==null)==refused and (fallback!=null)==refused,"Unexpected model/fallback at original fold.")
			if fallback!=null:
				fallbacks+=1
				need(fallback.mesh is BoxMesh and fallback.mesh.size.is_equal_approx(Vector3(0.52,4,0.16)) and fallback.global_position.is_equal_approx(center) and fallback.visible and fallback.get_parent()==hall,"Original fallback layout changed.")
				need(fallback.material_override.albedo_color==Color("#6b445e" if i%2==0 else "#4d3149"),"Original fallback material changed.")
			if model==null: continue
			actual_count+=1
			need(model.position.is_equal_approx(Vector3(center.x,0.05,center.z)) and is_equal_approx(model.rotation.y,0.0 if side<0 else PI) and model.get_meta("decorative_only"),"Original decorative fold position/facing changed.")
			need(Assets._mesh_only(model) and model.find_children("*","CollisionShape3D",true,false).is_empty(),"Drape gained collision or behavior.")
			var tris:=0
			for visual in model.find_children("*","MeshInstance3D",true,false):
				var mesh=visual.mesh
				mesh_ids[mesh.get_instance_id()]=true
				var faces: PackedVector3Array=mesh.get_faces()
				tris+=faces.size()/3
				for j in range(0,faces.size(),3):
					var points: Array[Vector3]=[visual.global_transform*faces[j],visual.global_transform*faces[j+1],visual.global_transform*faces[j+2]]
					need(points.all(func(p): return inside(p,center)),"Transformed fold triangle outside previous decorative envelope.")
					for route in [[Vector3(-9,1.6,22),Vector3(-36,1.6,22)],[Vector3(-36,1.6,22),Vector3(-36,1.6,23)],[Vector3(-23.5,1.6,15),Vector3(-42,1.6,15)],[Vector3(-23.5,1.6,29),Vector3(-42,1.6,29)]]:
						need(Geometry3D.segment_intersects_triangle(route[0],route[1],points[0],points[1],points[2])==null,"Rendered drape triangle crossed original walkable route.")
				for surface in mesh.get_surface_count():
					var arrays: Array=mesh.surface_get_arrays(surface)
					var uv: PackedVector2Array=arrays[Mesh.ARRAY_TEX_UV]
					need(uv.size()==arrays[Mesh.ARRAY_VERTEX].size() and uv.size()>0,"Actual imported UVs missing.")
					for pair in uv:
						need(pair.is_finite() and pair.x>=-0.0001 and pair.x<=1.0001 and pair.y>=-0.0001 and pair.y<=1.0001,"Imported UV outside normalized domain.")
					var mat=mesh.surface_get_material(surface)
					need(mat is StandardMaterial3D and not mat.emission_enabled and mat.albedo_texture==null,"Decorative cloth unexpectedly emissive/textured.")
			need(tris==268,"Actual drape triangle count changed.")
	need(actual_count==(0 if refused else 40) and fallbacks==(40 if refused else 0),"Forty previous fold placements not preserved.")
	if not refused: need(mesh_ids.size()==1,"Forty module placements did not share one decoded mesh resource.")
	for point in [Vector3(-33,0.9,14),Vector3(-33,0.9,30),Vector3(-31,0.9,16.5),Vector3(-31,0.9,27.5),Vector3(-43,0.9,22)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Original wall/bench collision missing: "+str(point))
	for point in [Vector3(-23,0.9,22),Vector3(-33,0.9,22),city.CURTAIN_START]:
		need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Original Curtain route obstructed: "+str(point))
	scene._open_directory()
	scene._visit_curtain()
	need(scene.walker.position==city.CURTAIN_START and scene.active_room=="curtain","Checked original Curtain approach failed.")
	key(KEY_F)
	need(scene.curtain_panel.is_open() and not scene.main_hud.visible,"Original reflection journal did not open by actual F.")
	key(KEY_ESCAPE)
	need(not scene.curtain_panel.is_open() and scene.walker.position==city.CURTAIN_START,"Reflection close unexpectedly changed location.")
	need(not FileAccess.file_exists("user://curtain-journal-v1.txt"),"Decorative asset wrote journal.")
	_finish(refused)

func _finish(refused: bool) -> void:
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_CURTAIN_ASSET_FALLBACK_OK" if refused else "GODOT_3D_CURTAIN_ASSET_OK")
	quit(0 if failures.is_empty() else 1)
