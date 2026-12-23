extends RefCounted
## Persistent identity records only. Creating a member grants no model or tool access.

const Exact = preload("res://src/exact_text.gd")
const LEADS := ["June","Kit","Moss"]
const LIMIT := 16
## Who reports to a sub-agent. The section is not in a profile until somebody does.
const TEAMS := "crew_teams"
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

# Return copies for the core to save together with the queue and policy. Somebody fired leaves
# their team to the lead they reported to themselves.
func employment_change(id: String, revision: String) -> Dictionary:
	var data := _snapshot()
	var row := _find(data.get("members",[]),id)
	if not row.has("lead") or row.revision != revision: return {}
	var leads := bosses()
	var moved := [id]
	if row.active:
		for other: String in leads:
			if leads[other] == id:
				leads[other] = leads[id]
				moved.append(other)
		leads.erase(id)
	else:
		leads[id] = row.lead
	row.active = not row.active
	return _changed(data,leads,moved)

## A roster in a layout this build cannot read. It is left as saved and nobody is listed from it.
func unreadable() -> bool:
	return _snapshot().is_empty()

## Teams led by sub-agents in a layout this build cannot read. They are left as saved, and
## everybody reports to the original lead on their staff file.
func teams_unreadable() -> bool:
	return _under() == null

## Who each sub-agent on staff reports to: one of the original crew, or another sub-agent's ID.
## A saved line counts only for the staff file it was written with, so that a file changed by a
## build that knows nothing of these teams falls back to the lead on it. So does a line that leads
## to nobody on staff, or round in a circle.
func bosses() -> Dictionary:
	var rows := {}
	for row: Dictionary in members():
		if row.has("lead") and row.active: rows[row.id] = row
	var under: Variant = _under()
	var result := {}
	for id: String in rows:
		var line: Dictionary = under.get(id,{}) if under is Dictionary else {}
		result[id] = line.lead if line.get("revision") == rows[id].revision and rows.has(line.lead) else rows[id].lead
	for id: String in rows:
		var path := []
		var at := id
		while not at in LEADS and not at in path:
			path.append(at)
			at = result[at]
		if at in path:
			for looped: String in path.slice(path.find(at)): result[looped] = rows[looped].lead
	return result

## Everybody below a sub-agent, however many teams down.
func below(id: String) -> Array:
	var leads := bosses()
	return leads.keys().filter(func(other: String) -> bool: return other != id and id in _chain(leads,other))

## Moves a sub-agent on staff to another lead, who may be a sub-agent too; their own team stays
## with them. Only staff files and teams change: a lead grants nothing, so permissions, tasks,
## memory and records are not looked at.
func change_lead(id: String, revision: String, lead: String) -> Dictionary:
	var data := _snapshot()
	var row := _find(data.get("members",[]),id)
	if not row.has("lead") or not row.active: return _error("Only sub-agents on staff report to a lead.")
	if row.revision != revision: return _error("The staff file changed. Review it again.")
	var leads := bosses()
	if not lead in LEADS and not leads.has(lead): return _error("Choose a lead from the original crew or a sub-agent on staff.")
	if teams_unreadable(): return _error("The saved teams could not be read, so nobody was moved.")
	if leads[id] == lead: return _error("They already report to this lead.")
	if lead == id or id in _chain(leads,lead): return _error("Nobody can report to themselves or to somebody on their own team.")
	leads[id] = lead
	var changed := _changed(data,leads,[id])
	if changed.is_empty(): return _error("Could not update this staff file.")
	var first: bool = changed.has(TEAMS) and not _profile.state.has(TEAMS)
	if first: _profile.state[TEAMS] = {}
	if _profile.set_values(changed) != OK:
		if first: _profile.state.erase(TEAMS)
		return _error("Could not save the custom crew roster.")
	return {"ok":true}

# The leads above somebody, nearest first, the original one last.
func _chain(leads: Dictionary, id: String) -> Array:
	var path := []
	while leads.has(id):
		id = leads[id]
		path.append(id)
	return path

# The sections to save for these leads. The staff file keeps the original lead at the top, in the
# layout older builds read; who stands between is saved beside it. Everybody whose lead or whose
# original lead changes gets a new revision, so that no earlier review of them still stands.
func _changed(data: Dictionary, leads: Dictionary, moved: Array) -> Dictionary:
	var under := {}
	for row: Dictionary in data.members:
		if not row.has("lead"): continue
		var top: String = _chain(leads,row.id)[-1] if leads.has(row.id) else row.lead
		if row.id in moved or row.lead != top:
			var fresh := _new_id()
			if not _valid_id(fresh) or fresh == row.revision: return {}
			row.lead = top
			row.revision = fresh
		if leads.has(row.id) and not leads[row.id] in LEADS:
			under[row.id] = {"lead":leads[row.id],"revision":row.revision}
	var sections := {"custom_crew":data}
	# A profile without such teams stays as it was, and teams that cannot be read are left alone.
	if not teams_unreadable() and (not under.is_empty() or not _profile.state.get(TEAMS,{}).is_empty()):
		sections[TEAMS] = {"version":1,"under":under}
	return sections

# The saved lines, or null when they cannot be read.
func _under() -> Variant:
	var raw: Variant = _profile.state.get(TEAMS,{})
	if not raw is Dictionary: return null
	if raw.is_empty(): return {}
	var lines: Variant = raw.get("under")
	if raw.size() != 2 or not Exact.is_number(raw.get("version"),1) or not lines is Dictionary or lines.size() > LIMIT: return null
	for id: Variant in lines:
		var line: Variant = lines[id]
		if not _valid_id(id) or not line is Dictionary or line.size() != 2 or not _valid_id(line.get("lead")) or not _valid_id(line.get("revision")): return null
	return lines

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
