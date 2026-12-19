extends RefCounted
## Reference-only, local per-agent memories. Nothing here dispatches providers.

const CustomCrew = preload("res://src/custom_crew.gd")
const MEMBERS := ["June","Kit","Moss"]
const KINDS := ["Decision","Preference","Reference"]
const MAX_ENTRIES := 24
const UNREADABLE := "These saved memory references use a format this build cannot read. Nothing was changed."
var profile: RefCounted
var roster: RefCounted

func _init(p: RefCounted) -> void:
	profile = p
	roster = CustomCrew.new(p)

func _known(agent: String) -> bool:
	return agent in MEMBERS or roster.has(agent)

## Saved references this build would leave out of its next save: another shape, or more than it lists.
func unreadable(agent: String) -> bool:
	var value: Variant = profile.state.crew_memory.get(agent)
	return value != null and (value is not Array or value.size() > MAX_ENTRIES)

func entries(agent: String) -> Array:
	if not _known(agent): return []
	var stored: Variant = profile.state.crew_memory.get(agent,[])
	var result: Array = []
	if stored is not Array: return result
	for row: Variant in stored.slice(0,MAX_ENTRIES):
		if row is not Dictionary or row.get("kind") not in KINDS or row.get("title") is not String or row.get("proof") is not String or row.get("at") is not String:
			continue
		var current := preview(agent,row.title,row.kind)
		var entry: Dictionary = row.duplicate(true)
		entry.state = "missing" if current.has("error") else ("current" if current.proof == row.proof else "changed")
		result.append(entry)
	return result

func preview(agent: String, title: String, kind: String) -> Dictionary:
	if not _known(agent) or kind not in KINDS or title.is_empty() or title.length() > 80:
		return {"error":"Choose a crew member, memory type, and Archive note."}
	var body: Variant = profile.state.notes.get(title)
	if body is not String:
		return {"error":"That Archive note is no longer available."}
	return {"title":title,"kind":kind,"body":body,"proof":JSON.stringify([agent,title,kind,body]).sha256_text()}

func verify_reference(agent: String, title: String, kind: String, reviewed_proof: String) -> Dictionary:
	var current := preview(agent,title,kind)
	if current.has("error"): return current
	if reviewed_proof.is_empty() or current.proof != reviewed_proof:
		return {"error":"This memory is stale. Review the current note and queue a new task."}
	for row: Dictionary in entries(agent):
		if row.title == title and row.kind == kind and row.proof == reviewed_proof and row.state == "current":
			return {"ok":true}
	return {"error":"This memory reference was removed or replaced. Queue a new reviewed task."}

func remember(agent: String, title: String, kind: String, proof: String) -> Dictionary:
	var exact := preview(agent,title,kind)
	if exact.has("error"): return exact
	if exact.proof != proof:
		return {"error":"The note changed since this preview. Review it again before saving."}
	if unreadable(agent): return {"error":UNREADABLE}
	var values := _raw(agent)
	for index: int in range(values.size()):
		var row: Variant = values[index]
		if row is Dictionary and row.get("title") == title and row.get("kind") == kind:
			values.remove_at(index)
			break
	if values.size() >= MAX_ENTRIES: return {"error":"Remove a memory reference before adding another one."}
	values.push_front({"title":title,"kind":kind,"proof":proof,"at":Time.get_datetime_string_from_system(true)})
	return _persist(agent,values)

func forget(agent: String, title: String, kind: String, expected: String) -> Dictionary:
	if not _known(agent): return {"error":"Unknown crew member."}
	if unreadable(agent): return {"error":UNREADABLE}
	var values := _raw(agent)
	for index: int in range(values.size()):
		var row: Variant = values[index]
		if row is Dictionary and row.get("title") == title and row.get("kind") == kind and row.get("proof") == expected:
			values.remove_at(index)
			return _persist(agent,values)
	return {"error":"The memory reference changed. Open it again."}

func _raw(agent: String) -> Array:
	var value: Variant = profile.state.crew_memory.get(agent,[])
	return value.slice(0,MAX_ENTRIES).duplicate(true) if value is Array else []

func _persist(agent: String, entries_to_save: Array) -> Dictionary:
	var result: Error = profile.set_value("crew_memory",agent,entries_to_save)
	return {"ok":true} if result == OK else {"error":"Could not save crew memory: " + error_string(result)}
