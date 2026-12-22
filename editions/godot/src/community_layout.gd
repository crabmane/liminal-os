extends RefCounted
## Bounds and renders a data grid, never a path, scene, script, or capability request.

const Registry = preload("res://src/world_packages.gd")
const LIMIT := 960
## The pieces a schema 2 map may place, one letter each. All of them are part of this build.
const KIT := {"T":"a table","B":"a bench","L":"a lamp","P":"a plant","K":"a bookcase","C":"some crates","W":"still water","R":"a rug"}
## What is walked on. Everything else in a map stands in the way.
const FLOOR := ".SER"
const DIRECTIONS := [Vector2i.UP,Vector2i.DOWN,Vector2i.LEFT,Vector2i.RIGHT]
var _profile: RefCounted
var _catalog: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile
	_catalog = Registry.new(profile)

static func parse_layout(raw: String, manifest: Dictionary) -> Dictionary:
	if manifest.is_empty() or raw.length() > LIMIT or raw.to_utf8_buffer().size() > LIMIT: return {}
	var value: Variant = JSON.parse_string(raw)
	if not value is Dictionary: return {}
	# Schema 1 is written without a schema and knows no furniture. An older build refuses schema 2.
	var furnished: bool = value.has("schema")
	if furnished and (not (value.schema is int or value.schema is float) or value.schema != 2): return {}
	if value.size() != (4 if furnished else 3) or value.get("id") != manifest.id or value.get("version") != manifest.version:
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
				_:
					if not furnished or not KIT.has(row[x]): return {}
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
	return {"rows":value.rows.duplicate(),"start":start,"exit":exit,"wide":wide,"manifest":manifest,"schema":2 if furnished else 1}

static func step(rows: Array, from: Vector2i, delta: Vector2i) -> Vector2i:
	if delta not in DIRECTIONS: return from
	var next := from + delta
	return next if passable(rows,next) else from

## What the map has at a place; everything outside it is wall.
static func letter(rows: Array, q: Vector2i) -> String:
	return rows[q.y][q.x] if q.y >= 0 and q.y < rows.size() and q.x >= 0 and q.x < rows[q.y].length() else "#"

static func passable(rows: Array, q: Vector2i) -> bool:
	return FLOOR.contains(letter(rows,q))

## The shortest way from one place to another, without the first; empty when there is none.
static func path(rows: Array, from: Vector2i, goal: Vector2i) -> Array[Vector2i]:
	var steps: Array[Vector2i] = []
	var before := {from:from}
	var queue: Array[Vector2i] = [from]
	while not queue.is_empty() and not before.has(goal):
		var here: Vector2i = queue.pop_front()
		for delta: Vector2i in DIRECTIONS:
			var next := step(rows,here,delta)
			if not before.has(next):
				before[next] = here
				queue.append(next)
	if before.has(goal):
		while goal != from:
			steps.push_front(goal)
			goal = before[goal]
	return steps

## What a map places, counted.
static func furniture(rows: Array) -> String:
	var names := {"T":["table","tables"],"B":["bench","benches"],"L":["lamp","lamps"],"P":["plant","plants"],"K":["bookcase","bookcases"],
		"C":["stack of crates","stacks of crates"],"W":["tile of still water","tiles of still water"],"R":["tile of rug","tiles of rug"]}
	var parts := PackedStringArray()
	for piece: String in names:
		var count := "".join(PackedStringArray(rows)).count(piece)
		if count > 0: parts.append("%d %s" % [count,names[piece][0 if count == 1 else 1]])
	return "Furniture: %s." % ", ".join(parts) if not parts.is_empty() else "No furniture."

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

func load_room(id: String) -> Dictionary:
	var raw: Variant = _profile.state.world_layouts.get(id)
	if not raw is String: return {}
	return parse_layout(raw,_catalog.installed_manifest(id))
