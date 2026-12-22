extends RefCounted
## Bounds and renders a data grid, never a path, scene, script, or capability request.

const Registry = preload("res://src/world_packages.gd")
const LIMIT := 960
const DIRECTIONS := [Vector2i.UP,Vector2i.DOWN,Vector2i.LEFT,Vector2i.RIGHT]
var _profile: RefCounted
var _catalog: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile
	_catalog = Registry.new(profile)

static func parse_layout(raw: String, manifest: Dictionary) -> Dictionary:
	if manifest.is_empty() or raw.length() > LIMIT or raw.to_utf8_buffer().size() > LIMIT: return {}
	var value: Variant = JSON.parse_string(raw)
	if not value is Dictionary or value.size() != 3 or value.get("id") != manifest.id or value.get("version") != manifest.version:
		return {}
	if not (value.version is int or value.version is float): return {}
	if not value.get("rows") is Array or value.rows.size() < 3 or value.rows.size() > 10:
		return {}
	var wide := 0
	var start := Vector2i(-1,-1)
	var exit := Vector2i(-1,-1)
	for y: int in value.rows.size():
		var row: Variant = value.rows[y]
		if not row is String or row.length() < 3 or row.length() > 12: return {}
		if wide == 0: wide = row.length()
		if row.length() != wide: return {}
		for x: int in wide:
			match row[x]:
				"S":
					if start.x >= 0: return {}
					start = Vector2i(x,y)
				"E":
					if exit.x >= 0: return {}
					exit = Vector2i(x,y)
				"#",".": pass
				_: return {}
	if start.x < 0 or exit.x < 0: return {}
	var reachable := {start:true}
	var pending: Array[Vector2i] = [start]
	while not pending.is_empty():
		var here: Vector2i = pending.pop_front()
		for delta: Vector2i in DIRECTIONS:
			var next := step(value.rows,here,delta)
			if not reachable.has(next):
				reachable[next] = true
				pending.append(next)
	if not reachable.has(exit): return {}
	return {"rows":value.rows.duplicate(),"start":start,"exit":exit,"wide":wide,"manifest":manifest}

static func step(rows: Array, from: Vector2i, delta: Vector2i) -> Vector2i:
	if delta not in DIRECTIONS: return from
	var next := from + delta
	if next.y < 0 or next.y >= rows.size() or next.x < 0 or next.x >= rows[next.y].length() or rows[next.y][next.x] == "#":
		return from
	return next

func preview(id: String, raw: String) -> Dictionary:
	var layout := parse_layout(raw,_catalog.installed_manifest(id))
	if layout.is_empty(): return {"error":"Invalid or unreachable layout for this installed package version."}
	layout.proof = JSON.stringify(["community-layout-v1",layout.manifest,raw]).sha256_text()
	return layout

func save(id: String, raw: String, proof: String) -> Dictionary:
	var ready := preview(id,raw)
	if ready.has("error"): return ready
	if proof != ready.proof: return {"error":"The exact layout or installed package changed. Preview again."}
	if _profile.set_value("world_layouts",id,raw) != OK: return {"error":"Could not save the local layout."}
	return {"ok":true}

## True when anything is saved as this package's room, whether this build can read it or not.
func saved(id: String) -> bool:
	return _profile.state.world_layouts.has(id)

func load_room(id: String) -> Dictionary:
	var raw: Variant = _profile.state.world_layouts.get(id)
	if not raw is String: return {}
	return parse_layout(raw,_catalog.installed_manifest(id))
