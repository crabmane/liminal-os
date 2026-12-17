extends RefCounted
## Persistent identity records only. Creating a member grants no model or tool access.

const LIMIT := 16
const NAME_LIMIT := 64
var _profile: RefCounted
var _crypto := Crypto.new()

func _init(profile: RefCounted) -> void:
	_profile = profile

func members() -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	for row: Dictionary in _snapshot().get("members", []): rows.append(row)
	return rows

func has(id: String) -> bool:
	return not _find(members(), id).is_empty()

func create(name: String) -> Dictionary:
	name = name.strip_edges()
	if not _valid_name(name): return _error("Enter a single-line name up to 64 UTF-8 bytes.")
	var data := _snapshot()
	if data.is_empty(): return _error("The stored crew roster could not be read.")
	if data.members.size() >= LIMIT: return _error("The custom crew limit was reached.")
	for attempt in 4:
		var id := _new_id()
		if not _valid_id(id) or not _find(data.members, id).is_empty(): continue
		data.members.append({"id":id, "name":name})
		return _store(data, {"ok":true, "id":id})
	return _error("Could not generate a unique crew identity.")

func rename(id: String, name: String) -> Dictionary:
	name = name.strip_edges()
	if not _valid_name(name): return _error("Enter a single-line name up to 64 UTF-8 bytes.")
	var data := _snapshot()
	if data.is_empty(): return _error("The stored crew roster could not be read.")
	var row := _find(data.members, id)
	if row.is_empty(): return _error("Choose an existing custom crew identity.")
	if row.name == name: return {"ok":true}
	row.name = name
	return _store(data, {"ok":true})

func _new_id() -> String:
	return "crew-" + _crypto.generate_random_bytes(16).hex_encode()

func _find(rows: Array, id: String) -> Dictionary:
	for row: Dictionary in rows:
		if row.id == id: return row
	return {}

func _valid_id(id: Variant) -> bool:
	if not id is String or id.length() != 37 or not id.begins_with("crew-"): return false
	for index in range(5, 37):
		if not "0123456789abcdef".contains(id[index]): return false
	return true

func _valid_name(name: Variant) -> bool:
	if not name is String or name.is_empty() or name.length() > NAME_LIMIT or name.to_utf8_buffer().size() > NAME_LIMIT or name.strip_edges() != name: return false
	for index in name.length():
		var code: int = name.unicode_at(index)
		if code < 32 or (code >= 127 and code <= 159) or code in [8232, 8233] or (code >= 8234 and code <= 8238) or (code >= 8294 and code <= 8297):
			return false
	return true

func _snapshot() -> Dictionary:
	var raw: Variant = _profile.state.get("custom_crew", {})
	if not raw is Dictionary: return {}
	var data := {"version":1, "members":[]}
	if raw.is_empty(): return data
	var entries: Variant = raw.get("members")
	if raw.size() != 2 or raw.get("version") != 1 or not entries is Array or entries.size() > LIMIT: return {}
	var seen := {}
	for row: Variant in entries:
		if not row is Dictionary or row.size() != 2 or not _valid_id(row.get("id")) or not _valid_name(row.get("name")) or seen.has(row.id): return {}
		seen[row.id] = true
		data.members.append({"id":row.id, "name":row.name})
	return data

func _store(data: Dictionary, result: Dictionary) -> Dictionary:
	if _profile.set_value("custom_crew", "", data) != OK: return _error("Could not save the custom crew roster.")
	return result

func _error(message: String) -> Dictionary:
	return {"ok":false, "error":message}
