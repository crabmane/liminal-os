extends RefCounted
## Fixed, reviewed original city-kit bytes. No player paths, plugin GLBs,
## external textures, collisions or operational services are accepted.
const ASSETS := {
	"CITY_OfficeTower":{"bytes":197684,"sha":"ede06513c6fdf4da912f58bfc0b511379c719f8e7d6d474cb1a5fa4c05becc62"},
	"CITY_HotelFacade":{"bytes":102916,"sha":"3d2a897337c6cdc10f2f7caf76912c1f1e021ba2c7ba2bd3fb319d02a00b0b94"},
	"CITY_SubwayEntrance":{"bytes":34108,"sha":"f0ce44bb40cc5d8aa54a2b09be0f6819105f47f9641f4d509d1fed107704e09a"},
	"CITY_StreetModule":{"bytes":24072,"sha":"c28d10bf4439084e4ae1fca7ca9d5427ca608a5e8680d8c47e1a35ee04b11ff2"},
}
# Separate original Broadcast prop; never part of the four-item Retail catalogue.
const BROADCAST_ASSETS := {"BROADCAST_CRT":{"bytes":40088,"sha":"0ded405a51a3d7f847d29583511fe6fd722a9d4601dc8be7e3fd4d9af8aa239c"}}
# Separate original Curtain drape, not a Retail or Broadcast catalogue entry.
const CURTAIN_ASSETS := {"CURTAIN_DRAPE":{"bytes":24188,"sha":"80c332eb43016960f93ab4436ca40c33b640fb5f23b359b2433ec7319e887d37"}}
# Separate passive seating prop; prior three asset allowlists remain unchanged.
const SEATING_ASSETS := {"CURTAIN_BANQUETTE":{"bytes":42124,"sha":"82cf2febf13a7c72482d92e106eb9c5bb1f00a7bb472bf75a5959a3762415dcf"}}
const FASCIA_ASSETS := {"RETAIL_FASCIA":{"bytes":21940,"sha":"01f20671bc8eadc87ca7e17d55a24457ac5287baba56ce5e360adc6a3d66f225"}}
static var scenes: Dictionary = {}

static func _mesh_only(node: Node) -> bool:
	# A future kit must not introduce a collision body, script or behavior.
	if not node.get_class() in ["Node3D","MeshInstance3D"] or node.get_script() != null:
		return false
	if node is MeshInstance3D and node.mesh == null:
		return false
	for child in node.get_children():
		if not _mesh_only(child): return false
	return true

static func _verified_bytes(asset_id: String) -> PackedByteArray:
	# Reject non-allowlisted IDs before constructing the fixed bundled path.
	if not ASSETS.has(asset_id): return PackedByteArray()
	return _read_pinned("res://city_assets/" + asset_id + ".glb.raw",ASSETS[asset_id])

static func _read_pinned(path: String,expected: Dictionary) -> PackedByteArray:
	var file := FileAccess.open(path,FileAccess.READ)
	if file == null: return PackedByteArray()
	if file.get_length() != expected.bytes:
		file.close()
		return PackedByteArray()
	var bytes := file.get_buffer(expected.bytes)
	var unchanged: bool = file.get_length() == expected.bytes
	file.close()
	var hash := HashingContext.new()
	if not unchanged or bytes.size() != expected.bytes or hash.start(HashingContext.HASH_SHA256) != OK or hash.update(bytes) != OK or hash.finish().hex_encode() != expected.sha: return PackedByteArray()
	return bytes

static func verify_asset(asset_id: String) -> Dictionary:
	# Explicit catalogue verification checks the actual bundled bytes anew,
	# even if the existing renderer has a previously verified cached model.
	# No model loading, arbitrary path access, or scene instantiation.
	var bytes := _verified_bytes(asset_id)
	if bytes.is_empty(): return {}
	return {"id":asset_id,"bytes":bytes.size(),"sha256":ASSETS[asset_id].sha}

## Explicit geometry inventory of the same four fixed original kit assets.
## Fresh pin check, transient unattached mesh-only decode, no render-cache use.
const INSPECT_MAX_NODES := 128
const INSPECT_MAX_DEPTH := 16
const INSPECT_MAX_SURFACES := 64
const INSPECT_MAX_VERTICES := 30000
const INSPECT_MAX_TRIANGLES := 10000
const INSPECT_MAX_COORD := 10000.0

static func inspect_asset_geometry(asset_id: String, include_materials: bool = false) -> Dictionary:
	var bytes := _verified_bytes(asset_id)
	if bytes.is_empty(): return {}
	var model := _generate_pinned(bytes)
	if model == null: return {}
	var facts := _geometry_facts(model,include_materials)
	model.free()
	if facts.is_empty(): return {}
	facts["id"] = asset_id
	facts["bytes"] = bytes.size()
	facts["sha256"] = ASSETS[asset_id].sha
	return facts

static func _bounded_point(value: Vector3) -> bool:
	return value.is_finite() and absf(value.x)<=INSPECT_MAX_COORD and absf(value.y)<=INSPECT_MAX_COORD and absf(value.z)<=INSPECT_MAX_COORD

static func _bounded_transform(value: Transform3D) -> bool:
	return _bounded_point(value.origin) and _bounded_point(value.basis.x) and _bounded_point(value.basis.y) and _bounded_point(value.basis.z)

## Root-local referenced triangle bounds, including nested mesh transforms.
## Inspect only the newly decoded passive, unattached scene; every refusal
## returns no partial metrics. Count before retrieving surface arrays.
@warning_ignore("integer_division")
static func _geometry_facts(model: Node, include_materials: bool = false) -> Dictionary:
	if not is_instance_valid(model) or model.is_inside_tree(): return {}
	var stack: Array[Dictionary] = [{"node":model,"transform":Transform3D.IDENTITY,"depth":0}]
	var nodes := 0
	var meshes := 0
	var surfaces := 0
	var vertices_total := 0
	var materials: Array[String] = []
	var triangles := 0
	var bounds := AABB()
	var started := false
	while not stack.is_empty():
		var item: Dictionary = stack.pop_back()
		var node: Node = item.node
		var transform: Transform3D = item.transform
		nodes += 1
		if nodes>INSPECT_MAX_NODES or item.depth>INSPECT_MAX_DEPTH or not node.get_class() in ["Node3D","MeshInstance3D"] or node.get_script()!=null or not _bounded_transform(node.transform) or not _bounded_transform(transform): return {}
		if node is MeshInstance3D:
			var mesh: Mesh = node.mesh
			if not mesh is ArrayMesh or mesh.get_surface_count()<1 or mesh.get_surface_count()>INSPECT_MAX_SURFACES-surfaces: return {}
			meshes += 1
			for surface in mesh.get_surface_count():
				if mesh.surface_get_primitive_type(surface)!=Mesh.PRIMITIVE_TRIANGLES: return {}
				if include_materials:
					var material := mesh.surface_get_material(surface)
					if not material is StandardMaterial3D or material.resource_name.is_empty() or material.resource_name.length()>64: return {}
					if material.resource_name in materials: return {}
					materials.append(material.resource_name)
				var count: int = mesh.surface_get_array_len(surface)
				var index_count: int = mesh.surface_get_array_index_len(surface)
				if count<1 or count>INSPECT_MAX_VERTICES-vertices_total or index_count<0: return {}
				var corners: int = index_count if index_count>0 else count
				if corners%3!=0 or corners/3>INSPECT_MAX_TRIANGLES-triangles: return {}
				var arrays: Array = mesh.surface_get_arrays(surface)
				if arrays.size()!=Mesh.ARRAY_MAX or not arrays[Mesh.ARRAY_VERTEX] is PackedVector3Array or arrays[Mesh.ARRAY_VERTEX].size()!=count: return {}
				var indices: Variant = arrays[Mesh.ARRAY_INDEX]
				if index_count>0:
					if not indices is PackedInt32Array or indices.size()!=index_count: return {}
				elif indices!=null and (not indices is PackedInt32Array or not indices.is_empty()): return {}
				var points: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
				# Validate every supplied vertex, not just referenced corners.
				for point: Vector3 in points:
					if not _bounded_point(point) or not _bounded_point(transform*point): return {}
				for corner in corners:
					var index: int = indices[corner] if index_count>0 else corner
					if index<0 or index>=count: return {}
					var measured := transform*points[index]
					bounds = bounds.expand(measured) if started else AABB(measured,Vector3.ZERO)
					started = true
				vertices_total += count
				triangles += corners/3
				surfaces += 1
		if node.get_child_count()>INSPECT_MAX_NODES-nodes-stack.size(): return {}
		for child: Node in node.get_children():
			if not child is Node3D: return {}
			stack.append({"node":child,"transform":transform*child.transform,"depth":item.depth+1})
	if not started or meshes<1 or triangles<1 or not bounds.position.is_finite() or not bounds.size.is_finite(): return {}
	var result := {"triangles":triangles,"meshes":meshes,"surfaces":surfaces,"bounds":bounds}
	if include_materials:
		materials.sort()
		result["materials"]=materials
	return result

static func load_model(asset_id: String) -> PackedScene:
	if not ASSETS.has(asset_id): return null
	if scenes.has(asset_id): return scenes[asset_id]
	var bytes := _verified_bytes(asset_id)
	return _decode_pinned(asset_id,bytes)

static func load_broadcast_console() -> PackedScene:
	# Separate exact fixed path and hash, rechecked on each studio construction.
	var bytes := _read_pinned("res://broadcast_assets/BROADCAST_CRT.glb.raw",BROADCAST_ASSETS.BROADCAST_CRT)
	if bytes.is_empty(): return null
	if scenes.has("BROADCAST_CRT"): return scenes["BROADCAST_CRT"]
	return _decode_pinned("BROADCAST_CRT",bytes)

static func load_curtain_drape() -> PackedScene:
	# Recheck exact bundled bytes before any previously decoded cache entry.
	var bytes := _read_pinned("res://curtain_assets/CURTAIN_DRAPE.glb.raw",CURTAIN_ASSETS.CURTAIN_DRAPE)
	if bytes.is_empty(): return null
	if scenes.has("CURTAIN_DRAPE"): return scenes["CURTAIN_DRAPE"]
	return _decode_pinned("CURTAIN_DRAPE",bytes)

static func load_curtain_banquette() -> PackedScene:
	# Exact pinned bytes always take precedence over a previous decode.
	var bytes := _read_pinned("res://seating_assets/CURTAIN_BANQUETTE.glb.raw",SEATING_ASSETS.CURTAIN_BANQUETTE)
	if bytes.is_empty(): return null
	if scenes.has("CURTAIN_BANQUETTE"): return scenes["CURTAIN_BANQUETTE"]
	return _decode_pinned("CURTAIN_BANQUETTE",bytes)

static func load_retail_fascia() -> PackedScene:
	var bytes := _read_pinned("res://retail_fascia_assets/RETAIL_FASCIA.glb.raw",FASCIA_ASSETS.RETAIL_FASCIA)
	if bytes.is_empty(): return null
	if scenes.has("RETAIL_FASCIA"): return scenes["RETAIL_FASCIA"]
	return _decode_pinned("RETAIL_FASCIA",bytes)

static func _generate_pinned(bytes: PackedByteArray) -> Node:
	if bytes.is_empty(): return null
	# Only exact bundled bytes reach the parser. They contain no external URIs.
	# Runtime decode avoids Godot's nondeterministic imported .scn node IDs.
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_buffer(bytes,"",state) != OK: return null
	return doc.generate_scene(state)

static func _decode_pinned(asset_id: String,bytes: PackedByteArray) -> PackedScene:
	var model := _generate_pinned(bytes)
	if model == null: return null
	if not _mesh_only(model):
		model.free()
		return null
	var packed := PackedScene.new()
	var result := packed.pack(model)
	model.free()
	if result != OK: return null
	scenes[asset_id] = packed
	return packed

static func _place(parent: Node3D, model_id: String, asset_id: String, at: Vector3, yaw: float = 0.0) -> bool:
	var scene := load_model(model_id)
	if scene == null: return false
	var instance := scene.instantiate() as Node3D
	if instance == null: return false
	instance.name = asset_id
	instance.position = at
	instance.rotation.y = yaw
	instance.set_meta("city_kit_asset",model_id)
	instance.set_meta("decorative_only",true)
	parent.add_child(instance)
	return true

static func decorate(parent: Node3D) -> Node3D:
	# Separate from city registration, collision geometry and interactions.
	# Invalid or absent decorative assets cannot remove the working plaza.
	if parent.has_node("CityKit"): return parent.get_node("CityKit") as Node3D
	var kit := Node3D.new()
	kit.name = "CityKit"
	parent.add_child(kit)
	# Keep street modules clear of the four kiosks and center road.
	# Skyline shells are outside the walkable passage and annex footprints.
	_place(kit,"CITY_StreetModule","StreetEast",Vector3(5.5,0.08,81))
	_place(kit,"CITY_StreetModule","StreetWest",Vector3(-5.5,0.08,81),PI)
	_place(kit,"CITY_OfficeTower","OfficeBackdrop",Vector3(-12,0,97),PI)
	_place(kit,"CITY_HotelFacade","HotelBackdrop",Vector3(38,0,97),PI)
	return kit
