extends RefCounted

const SOURCE := "res://data/world_registry.json"
const IDS := ["mall", "eternal-transit", "somnia", "afterhours", "dead-signal", "crossroads", "abyssal", "poolnet"]
const ROW_FIELDS := ["id", "name", "description", "accent"]
var valid := false
var error := ""
var _rows := {}
var _graph := {}

func _init() -> void:
	var file := FileAccess.open(SOURCE, FileAccess.READ)
	if file == null or file.get_length() > 8192:
		error = "World directory is unavailable."
		return
	load_manifest(JSON.parse_string(file.get_as_text()))

func load_manifest(data: Variant) -> bool:
	valid = false
	error = "Invalid built-in world directory."
	_rows.clear()
	_graph.clear()
	if not data is Dictionary or data.size() != 3 or data.get("version") != 1:
		return false
	if not data.get("worlds") is Array or data.worlds.size() != IDS.size():
		return false
	if not data.get("links") is Array or data.links.size() != IDS.size() - 1:
		return false
	var rows := {}
	var graph := {}
	for row: Variant in data.worlds:
		if not row is Dictionary or row.size() != ROW_FIELDS.size(): return false
		for field: String in ROW_FIELDS:
			if not row.get(field) is String or row[field].strip_edges().is_empty(): return false
		if row.id not in IDS or rows.has(row.id) or row.name.length() > 64 or row.description.length() > 240:
			return false
		if not row.accent.begins_with("#") or row.accent.length() != 7 or not Color.html_is_valid(row.accent):
			return false
		rows[row.id] = row.duplicate(true)
		graph[row.id] = []
	for edge: Variant in data.links:
		if not edge is Array or edge.size() != 2: return false
		var a: Variant = edge[0]
		var b: Variant = edge[1]
		if not a is String or not b is String or not graph.has(a) or not graph.has(b): return false
		if a == b or b in graph[a] or (a != "eternal-transit" and b != "eternal-transit"):
			return false
		graph[a].append(b)
		graph[b].append(a)
	if graph["eternal-transit"].size() != IDS.size() - 1: return false
	_rows = rows
	_graph = graph
	error = ""
	valid = true
	return true

func worlds() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	if valid:
		for id: String in IDS:
			result.append(world(id))
	return result

func world(id: String) -> Dictionary:
	return _rows.get(id, {}).duplicate(true) if valid else {}

func connections(id: String) -> Array[String]:
	var result: Array[String] = []
	if valid:
		result.assign(_graph.get(id, []))
	return result

func can_travel(from_id: String, to_id: String) -> bool:
	return to_id in connections(from_id)

func route(from_id: String, to_id: String) -> Array[String]:
	var result: Array[String] = []
	if not valid or not _graph.has(from_id) or not _graph.has(to_id):
		return result
	var queue: Array[String] = [from_id]
	var previous := {from_id: ""}
	while not queue.is_empty():
		var cursor: String = queue.pop_front()
		if cursor == to_id:
			while not cursor.is_empty():
				result.push_front(cursor)
				cursor = previous[cursor]
			return result
		for neighbor: String in connections(cursor):
			if not previous.has(neighbor):
				queue.append(neighbor)
				previous[neighbor] = cursor
	return result
