extends SceneTree
## Verify Godot's actual GLB import, not the source GLB JSON or fixture meshes.
var failures := PackedStringArray()
const Assets := preload("res://city_assets.gd")
const EXPECTED := {
	"CITY_OfficeTower": {"bounds":AABB(Vector3(-6,0,-5),Vector3(12,27.7,10.975)), "triangles":3552},
	"CITY_HotelFacade": {"bounds":AABB(Vector3(-5.9,0,-4.7),Vector3(11.8,13.87,10.63)), "triangles":1848},
	"CITY_SubwayEntrance": {"bounds":AABB(Vector3(-2.85,-2.02,-3.575),Vector3(5.7,5.53,7.575)), "triangles":516},
	"CITY_StreetModule": {"bounds":AABB(Vector3(-2,-0.24,-4),Vector3(4,5.115,8)), "triangles":324},
}

func _initialize() -> void:
	call_deferred("_test")

func _need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func _facts(node: Node3D) -> Dictionary:
	var result := {"triangles":0,"material_count":0,"bounds":AABB(),"mesh_count":0,"valid":true}
	for child in node.find_children("*","MeshInstance3D",true,false):
		if not child is MeshInstance3D or child.mesh == null:
			result.valid = false
			continue
		var mesh := child.mesh as Mesh
		var bounds: AABB = node.global_transform.affine_inverse() * child.global_transform * mesh.get_aabb()
		result.bounds = bounds if result.mesh_count == 0 else result.bounds.merge(bounds)
		result.mesh_count += 1
		for i in mesh.get_surface_count():
			var vertices := mesh.surface_get_arrays(i)
			if not vertices[Mesh.ARRAY_VERTEX] is PackedVector3Array or not mesh.surface_get_material(i) is StandardMaterial3D:
				result.valid = false
			else:
				var indices: Variant = vertices[Mesh.ARRAY_INDEX]
				var count: int = indices.size() if indices is PackedInt32Array else vertices[Mesh.ARRAY_VERTEX].size()
				result.triangles += count / 3
				result.material_count += 1
	return result

## Actual rendered GLB triangles, not physics bodies or proxy bounds.
func _visible_path_clear(kit: Node3D, from: Vector3, to: Vector3) -> bool:
	for node in kit.find_children("*","MeshInstance3D",true,false):
		var mesh_instance := node as MeshInstance3D
		if not mesh_instance.is_visible_in_tree(): continue
		var faces := mesh_instance.mesh.get_faces()
		for i in range(0,faces.size(),3):
			var a := mesh_instance.global_transform * faces[i]
			var b := mesh_instance.global_transform * faces[i+1]
			var c := mesh_instance.global_transform * faces[i+2]
			if Geometry3D.segment_intersects_triangle(from,to,a,b,c) != null:
				return false
	return true

func _check_all_city_paths() -> void:
	var city := preload("res://city.gd").new()
	root.add_child(city)
	var kit := city.get_node("CityKit") as Node3D
	_need(not city.registry.is_empty() and kit.get_child_count()==4,"Actual city and four reviewed props required.")
	# Fixed visitor centerlines from all existing built spaces. Test three
	# heights and side offsets along each straight segment for actual triangles.
	var paths: Array = [
		[Vector2(0,-4),Vector2(0,128)], # connected original hubs and passage
		[Vector2(0,61),Vector2(-6,61)],[Vector2(0,61),Vector2(6,61)],
		[Vector2(0,73),Vector2(-6,73)],[Vector2(0,73),Vector2(6,73)],
		[Vector2(0,83),Vector2(1,83)],[Vector2(0,112),Vector2(1,112)], # fixed signs
		[Vector2(0,118),Vector2(34,118)],[Vector2(34,118),Vector2(34,119)],
		[Vector2(0,118),Vector2(-34,118)],[Vector2(-34,118),Vector2(-34,119)],
		[Vector2(-4,128),Vector2(-4,153)],[Vector2(6,128),Vector2(6,150)],
		[Vector2(6,150),Vector2(10,153)],[Vector2(16,150),Vector2(40,151)],
		[Vector2(0,22),Vector2(36,23)],[Vector2(0,22),Vector2(-36,23)],
		[Vector2(0,97.5),Vector2(24,97.5)],[Vector2(24,97.5),Vector2(24,98)],
		[Vector2(24,97.5),Vector2(24,72)],[Vector2(24,72),Vector2(28,71)]
	]
	# The relocated hotel is outside the entire known walkable footprints,
	# including the station corridor and hall, not merely the eye path.
	var footprints: Array[AABB] = [
		AABB(Vector3(-18,0,47),Vector3(36,3,40)),
		AABB(Vector3(-3,0,87),Vector3(6,3,21)),AABB(Vector3(-10,0,108),Vector3(20,3,20)),
		AABB(Vector3(3,0,95.5),Vector3(10,3,4)),AABB(Vector3(13,0,90.5),Vector3(18,3,14)),
		AABB(Vector3(22,0,78),Vector3(4,3,12.5)),AABB(Vector3(20,0,62),Vector3(16,3,16)),
		AABB(Vector3(10,0,116),Vector3(14,3,4)),AABB(Vector3(24,0,110),Vector3(16,3,16)),
		AABB(Vector3(-40,0,110),Vector3(30,3,16)),AABB(Vector3(-10,0,128),Vector3(64,3,32)),
		AABB(Vector3(-43,0,14),Vector3(86,3,16)),AABB(Vector3(-9,0,-5),Vector3(18,3,52))
	]
	var hotel: Node3D = kit.get_node("HotelBackdrop")
	# Negative control proves the triangle rehearsal catches the old visible
	# crossing even though the imported backdrop has no collision bodies.
	var relocated := hotel.position
	city.preview_decor("original")
	hotel.position = Vector3(12,0,97)
	_need(not _visible_path_clear(kit,Vector3(2.7,1.6,97.5),Vector3(24,1.6,97.5)),"Former HotelBackdrop crossing was not detected by actual mesh test.")
	hotel.position = relocated
	for mesh_node in hotel.find_children("*","MeshInstance3D",true,false):
		var actual_bounds: AABB = mesh_node.global_transform * mesh_node.mesh.get_aabb()
		for footprint in footprints:
			_need(not actual_bounds.intersects(footprint),"Hotel render geometry overlaps a walkable footprint: "+str(actual_bounds))
	for mode in city.DECOR_OPTIONS:
		_need(city.preview_decor(mode),"Known decorative selection failed.")
		for segment in paths:
			var perpendicular: Vector2 = (segment[1]-segment[0]).normalized().orthogonal()
			for lateral in [-0.25,0.0,0.25]:
				for height in [0.6,1.6,2.1]:
					var a2: Vector2 = segment[0]+perpendicular*lateral
					var b2: Vector2 = segment[1]+perpendicular*lateral
					_need(_visible_path_clear(kit,Vector3(a2.x,height,a2.y),Vector3(b2.x,height,b2.y)),"Rendered triangle blocks fixed route in "+mode+": "+str(segment))
	city.free()

func _test() -> void:
	if OS.get_cmdline_user_args().has("reject-street"):
		_need(Assets.load_model("CITY_StreetModule") == null,"Tampered or missing original asset was accepted.")
		var city := Node3D.new()
		root.add_child(city)
		var kit := Assets.decorate(city)
		_need(kit.get_child_count() == 2 and not kit.has_node("StreetEast") and not kit.has_node("StreetWest"),"Corrupt street should fail closed without removing valid backdrop.")
		city.free()
		_finish()
		return
	_need(Assets.load_model("../city-layout") == null and Assets.load_model("unknown") == null,"Arbitrary input path accepted.")
	for asset_id in EXPECTED:
		var packed := Assets.load_model(asset_id)
		_need(packed != null,"Missing actual import: "+asset_id)
		if packed == null: continue
		var asset := packed.instantiate() as Node3D
		root.add_child(asset)
		_need(Assets._mesh_only(asset),"Imported non-mesh nodes or code: "+asset_id)
		var facts := _facts(asset)
		var bounds: AABB = EXPECTED[asset_id].bounds
		_need(facts.valid and facts.mesh_count > 0 and facts.material_count > 0 and facts.triangles == EXPECTED[asset_id].triangles,"Wrong imported mesh facts: "+asset_id+" "+str(facts))
		_need(facts.bounds.position.distance_to(bounds.position) < 0.02 and facts.bounds.size.distance_to(bounds.size) < 0.02,"Wrong axis or metre scale: "+asset_id+" "+str(facts.bounds))
		asset.free()
	var city := Node3D.new()
	root.add_child(city)
	var kit := Assets.decorate(city)
	_need(kit == Assets.decorate(city) and kit.get_child_count() == 4,"City decoration must be idempotent.")
	_need(kit.find_child("StreetEast",false,false) != null and kit.find_child("StreetWest",false,false) != null,"Actual street scene instances missing.")
	for instance in kit.get_children():
		_need(instance.get_meta("decorative_only") == true and Assets._mesh_only(instance),"Bad decoration or unexpected runtime behavior.")
		_need(_facts(instance).mesh_count > 0,"Empty decoration instance.")
	var hostile := Node3D.new()
	hostile.add_child(StaticBody3D.new())
	_need(not Assets._mesh_only(hostile),"Collision body accepted as decorative import.")
	hostile.free()
	city.free()
	_check_all_city_paths()
	_finish()

func _finish() -> void:
	if failures.is_empty():
		print("City kit tamper refusal passed." if OS.get_cmdline_user_args().has("reject-street") else "City asset smoke passed: four imported GLBs, actual meshes/materials/bounds/triangles, four idempotent decorative placements, collision rejection.")
	else:
		for failure in failures: printerr(failure)
	quit(0 if failures.is_empty() else 1)
