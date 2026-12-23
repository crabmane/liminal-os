extends RefCounted
## Persistent identity records only. Creating a member grants no model or tool access.

const Exact = preload("res://src/exact_text.gd")
const LEADS := ["June","Kit","Moss"]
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

func on_staff(id: String) -> bool:
	var row := _find(members(),id)
	return not row.is_empty() and row.get("active",true)

func staff() -> Array[Dictionary]:
	return members().filter(func(row: Dictionary) -> bool: return row.get("active",true))

func create(name: String) -> Dictionary:
	return _add(name,"")

func hire(name: String, lead: String) -> Dictionary:
	if not lead in LEADS: return _error("Choose a lead from the original crew.")
	return _add(name,lead)

func _add(name: String, lead: String) -> Dictionary:
	name = name.strip_edges()
	if not _valid_name(name): return _error("Enter a single-line name up to 64 UTF-8 bytes.")
	var data := _snapshot()
	if data.is_empty(): return _error("The stored crew roster could not be read.")
	if data.members.size() >= LIMIT: return _error("The custom crew limit was reached.")
	for attempt in 4:
		var id := _new_id()
		if not _valid_id(id) or not _find(data.members, id).is_empty(): continue
		var row := {"id":id,"name":name}
		if not lead.is_empty():
			row.merge({"lead":lead,"active":true,"revision":id})
		data.members.append(row)
		return _store(data, {"ok":true, "id":id})
	return _error("Could not generate a unique crew identity.")

## Takes in an identity made elsewhere under the ID it already has. Like create, it grants
## nothing. An ID this profile already holds anything under is refused, so that whatever was
## once saved for it (a switch, a trip, a note) cannot come back to life with the newcomer.
func adopt(id: String, name: String) -> Dictionary:
	name = name.strip_edges()
	if not _valid_id(id): return _error("That identity's ID cannot be used here.")
	if not _valid_name(name): return _error("Enter a single-line name up to 64 UTF-8 bytes.")
	var data := _snapshot()
	if data.is_empty(): return _error("The stored crew roster could not be read.")
	if not _find(data.members, id).is_empty(): return _error("That identity is already on this roster.")
	if JSON.stringify(_profile.state).contains(id): return _error("This profile already holds records under that ID, so it was not added.")
	if data.members.size() >= LIMIT: return _error("The custom crew limit was reached.")
	data.members.append({"id":id,"name":name})
	return _store(data, {"ok":true, "id":id})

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

# Return a copy for the core to save together with the queue and policy.
func employment_change(id: String, revision: String) -> Dictionary:
	var data := _snapshot()
	var row := _find(data.get("members",[]),id)
	if not row.has("lead") or row.revision != revision: return {}
	row.active = not row.active
	row.revision = _new_id()
	if not _valid_id(row.revision) or row.revision == revision: return {}
	return data

## A roster in a layout this build cannot read. It is left as saved and nobody is listed from it.
func unreadable() -> bool:
	return _snapshot().is_empty()

## Moves a sub-agent on staff to another lead. Only the staff file changes: the lead is a line on
## it and grants nothing, so permissions, tasks, memory and records are not looked at.
func change_lead(id: String, revision: String, lead: String) -> Dictionary:
	if not lead in LEADS: return _error("Choose a lead from the original crew.")
	var data := _snapshot()
	var row := _find(data.get("members",[]),id)
	if not row.has("lead") or not row.active: return _error("Only sub-agents on staff report to a lead.")
	if row.revision != revision: return _error("The staff file changed. Review it again.")
	if row.lead == lead: return _error("They already report to " + lead + ".")
	row.lead = lead
	row.revision = _new_id()
	if not _valid_id(row.revision) or row.revision == revision: return _error("Could not update this staff file.")
	return _store(data,{"ok":true})

## The roster's own rules, for a reader that must judge a name or an ID before anything is saved.
static func allows_id(id: Variant) -> bool:
	return _valid_id(id)

static func allows_name(name: Variant) -> bool:
	return _valid_name(name)

func _new_id() -> String:
	return "crew-" + _crypto.generate_random_bytes(16).hex_encode()

func _find(rows: Array, id: String) -> Dictionary:
	for row: Dictionary in rows:
		if row.id == id: return row
	return {}

static func _valid_id(id: Variant) -> bool:
	if not id is String or id.length() != 37 or not id.begins_with("crew-"): return false
	for index in range(5, 37):
		if not "0123456789abcdef".contains(id[index]): return false
	return true

static func _valid_name(name: Variant) -> bool:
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
	if raw.size() != 2 or not Exact.is_number(raw.get("version"),1) or not entries is Array or entries.size() > LIMIT: return {}
	var seen := {}
	for row: Variant in entries:
		if not row is Dictionary or not _valid_id(row.get("id")) or not _valid_name(row.get("name")) or seen.has(row.id): return {}
		# Travelers created outside HR retain their original two-field schema.
		if row.size() != 2:
			if row.size() != 5 or not row.get("lead") in LEADS or not row.get("active") is bool or not _valid_id(row.get("revision")): return {}
		seen[row.id] = true
		data.members.append(row.duplicate(true))
	return data

func _store(data: Dictionary, result: Dictionary) -> Dictionary:
	if _profile.set_value("custom_crew", "", data) != OK: return _error("Could not save the custom crew roster.")
	return result

func _error(message: String) -> Dictionary:
	return {"ok":false, "error":message}
