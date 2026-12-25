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
	_finish()

func _finish() -> void:
	if failures.is_empty():
		print("City kit tamper refusal passed." if OS.get_cmdline_user_args().has("reject-street") else "City asset smoke passed: four imported GLBs, actual meshes/materials/bounds/triangles, four idempotent decorative placements, collision rejection.")
	else:
		for failure in failures: printerr(failure)
	quit(0 if failures.is_empty() else 1)
