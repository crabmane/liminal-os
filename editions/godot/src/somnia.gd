extends RefCounted
## Procedural SOMNIA outpost planner. Assignments are manually recorded locations,
## not transit, work completion, permission grants, or job dispatch.

const Multiverse = preload("res://src/multiverse.gd")
const CustomCrew = preload("res://src/custom_crew.gd")
const Demo = preload("res://src/demo_check.gd")
const DEFAULT_SEED := "somnia"
const SEED_LIMIT := 80
const ROOM_TYPES := {
	"housing":"Crew Housing", "commons":"Cloud Commons", "archive":"Dream Archive",
	"greenhouse":"Glass Greenhouse", "lab":"Lucid Lab", "studio":"Art Studio",
	"workshop":"Signal Workshop", "lookout":"Fog Lookout",
}
const SITE_TITLES := ["Hushfield", "Moon Orchard", "Pale Horizon", "Stillwater", "Tern's Rest", "Lantern Drift"]

var _profile: RefCounted
var _roster: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile
	_roster = CustomCrew.new(profile)

func layout() -> Dictionary:
	var data := _snapshot()
	return {} if data.is_empty() else _generate(data.seed)

## The outpost of a saved seed, taken exactly as written; empty when this build would refuse it.
func layout_of(seed: String) -> Dictionary:
	return _generate(seed) if _valid_seed(seed) else {}

func preview(seed: String) -> Dictionary:
	seed = seed.strip_edges()
	if not _valid_seed(seed): return _failure("Enter a single-line seed up to 80 UTF-8 bytes.")
	var data := _snapshot()
	if data.is_empty(): return _failure("Could not read the saved SOMNIA outpost.")
	return {"ok":true, "layout":_generate(seed), "clears_assignments":data.seed != seed and not data.assignments.is_empty()}

func regenerate(seed: String, clear_assignments: bool = false) -> Dictionary:
	var proposed := preview(seed)
	if not proposed.ok: return proposed
	var data := _snapshot()
	seed = proposed.layout.seed
	if data.seed == seed: return {"ok":true, "layout":proposed.layout}
	if proposed.clears_assignments and not clear_assignments:
		return _failure("Changing this seed clears saved room assignments. Confirm that change before proceeding.")
	return _store({"version":1, "seed":seed, "assignments":{}}, {"ok":true, "layout":proposed.layout})

func assignments() -> Dictionary:
	return _snapshot().get("assignments", {})

func crew_ids() -> Array[String]:
	var ids: Array[String] = []
	for id: String in Multiverse.CREW: ids.append(id)
	for member: Dictionary in _roster.members(): ids.append(member.id)
	return ids

func assign(agent: String, room_id: String) -> Dictionary:
	if not Multiverse.CREW.has(agent) and not _roster.has(agent): return _failure("Choose an existing crew identity.")
	var data := _snapshot()
	if data.is_empty(): return _failure("Could not read the saved SOMNIA outpost.")
	if not _room_ids(data.seed).has(room_id): return _failure("Choose a room from the current outpost.")
	if data.assignments.get(agent) == room_id: return {"ok":true}
	if not Multiverse.CREW.has(agent): data.version = 2
	data.assignments[agent] = room_id
	return _store(data, {"ok":true})

func unassign(agent: String) -> Dictionary:
	if not Multiverse.CREW.has(agent) and not _roster.has(agent): return _failure("Choose an existing crew identity.")
	var data := _snapshot()
	if data.is_empty(): return _failure("Could not read the saved SOMNIA outpost.")
	if not data.assignments.has(agent): return {"ok":true}
	data.assignments.erase(agent)
	return _store(data, {"ok":true})

## Read-only projection from the shared task board; planned rooms are not a
## location at execution time. An independent job never counts as collaboration.
func collaborations(workbench: RefCounted) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	var assigned := assignments()
	if assigned.size() < 2: return result
	var rooms := {}
	for room: Dictionary in layout().get("rooms", []):
		rooms[room.id] = room.title
	for follow_up: Dictionary in workbench.tasks():
		var id := int(follow_up.id)
		var before := int(follow_up.after)
		var next_crew := str(follow_up.crew).to_lower()
		if before <= 0 or before >= id or not assigned.has(next_crew): continue
		var predecessor: Dictionary = workbench.task(before)
		if predecessor.is_empty(): continue
		var first_crew := str(predecessor.crew).to_lower()
		if first_crew == next_crew or not assigned.has(first_crew): continue
		result.append({
			"first_id":before, "next_id":id,
			"first_crew":first_crew, "next_crew":next_crew,
			"first_room":rooms[assigned[first_crew]], "next_room":rooms[assigned[next_crew]],
			"first_state":predecessor.state, "next_state":follow_up.state,
			"complete":predecessor.state == "done" and follow_up.state == "done",
		})
	return result

## Queue at most one follow-up of each kind after a completed predecessor.
## Both are dependencies only; neither adds the predecessor's data to the task.
const FOLLOWUP_TITLE := "SOMNIA · Arcade QA follow-up"
const MODEL_FOLLOWUP_TITLE := "SOMNIA · Local model follow-up"

func _followup_title(recipe: String) -> String:
	match recipe:
		"fixture": return FOLLOWUP_TITLE
		"local_model": return MODEL_FOLLOWUP_TITLE
	return ""

func followup_sources(workbench: RefCounted, recipe: String = "fixture") -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	var title := _followup_title(recipe)
	var assigned := assignments()
	if title.is_empty() or assigned.size() < 2 or workbench.profile != _profile: return rows
	var jobs: Array = workbench.tasks()
	var linked := {}
	for job: Dictionary in jobs:
		if job.recipe == recipe and job.title == title:
			linked[int(job.after)] = true
	for job: Dictionary in jobs:
		if job.state == "done" and assigned.has(str(job.crew).to_lower()) and not linked.has(int(job.id)):
			rows.append({"id":int(job.id),"crew":job.crew})
	return rows

func preview_followup(workbench: RefCounted, id: int, crew: String, recipe: String = "fixture") -> Dictionary:
	var data := _snapshot()
	if data.is_empty() or workbench.profile != _profile or workbench.board.paused:
		return _failure("The outpost or dispatch is unavailable.")
	if _followup_title(recipe).is_empty():
		return _failure("Choose a listed follow-up recipe.")
	var assigned: Dictionary = data.assignments
	var job: Dictionary = workbench.task(id)
	var owner := str(job.get("crew","")).to_lower()
	var receiver := crew.to_lower()
	if job.get("state") != "done" or not workbench.eligible(crew,recipe) or owner == receiver or not assigned.has(owner) or not assigned.has(receiver):
		return _failure("Choose a completed task and a different crew member with a saved room and permission for this recipe.")
	if not followup_sources(workbench,recipe).any(func(row: Dictionary) -> bool: return row.id == id):
		return _failure("This predecessor already has a SOMNIA follow-up of that kind.")
	var input := Demo.approval() if recipe == "fixture" else ""
	var proof := JSON.stringify(["somnia-followup-v2",recipe,data.seed,id,job.crew,assigned[owner],crew,assigned[receiver],input]).sha256_text()
	var review := "Bundled original: %s\nBundled draft: %s" % [Demo.ORIGINAL,Demo.DRAFT] if recipe == "fixture" else (
		"No prompt, Archive note, or task output is attached. Open the queued task to enter an instruction, select a local Ollama model, and approve its exact request.")
	return {"ok":true, "id":id, "crew":crew, "source_crew":job.crew, "recipe":recipe, "proof":proof, "input":review}

func queue_followup(workbench: RefCounted, id: int, crew: String, proof: String, recipe: String = "fixture") -> Dictionary:
	var current := preview_followup(workbench,id,crew,recipe)
	if not current.ok: return current
	if proof.is_empty() or proof != current.proof:
		return _failure("The reviewed outpost assignments or recipe changed. Preview again.")
	return workbench.add(_followup_title(recipe),recipe,crew,"",id)

func _valid_seed(seed: String) -> bool:
	if seed.is_empty() or seed.length() > SEED_LIMIT or seed.to_utf8_buffer().size() > SEED_LIMIT:
		return false
	for index in seed.length():
		var point := seed.unicode_at(index)
		if point < 32 or (point >= 127 and point <= 159) or point in [8232, 8233]:
			return false
	return true

func _generate(seed: String) -> Dictionary:
	# Select four secondary uses, then independently order them with the two
	# always-present spaces. Sorting complete hashes plus type gives a stable tie break.
	var optional: Array[String] = []
	for kind: String in ROOM_TYPES:
		if kind not in ["housing", "commons"]:
			optional.append("%s:%s" % [JSON.stringify(["somnia-v1", "choose", seed, kind]).sha256_text(), kind])
	optional.sort()
	var order: Array[String] = []
	var selected: Array[String] = ["housing", "commons"]
	for index in 4:
		selected.append(optional[index].get_slice(":", 1))
	for kind: String in selected:
		order.append("%s:%s" % [JSON.stringify(["somnia-v1", "place", seed, kind]).sha256_text(), kind])
	order.sort()
	var digest := JSON.stringify(["somnia-v1", "site", seed]).sha256_text()
	var rooms: Array[Dictionary] = []
	for index in order.size():
		var kind := order[index].get_slice(":", 1)
		rooms.append({"id":"%s-%s" % [digest.left(24), kind], "type":kind, "title":ROOM_TYPES[kind],
			"x": index % 3, "y": 0 if index < 3 else 1})
	var site_index := digest.substr(24, 2).hex_to_int() % SITE_TITLES.size()
	return {"seed":seed, "site":SITE_TITLES[site_index], "rooms":rooms}

func _room_ids(seed: String) -> Array[String]:
	var ids: Array[String] = []
	for room: Dictionary in _generate(seed).rooms:
		ids.append(room.id)
	return ids

func _snapshot() -> Dictionary:
	var raw: Variant = _profile.state.get("somnia", {})
	if not raw is Dictionary: return {}
	if raw.is_empty(): return {"version":1, "seed":DEFAULT_SEED, "assignments":{}}
	var seed: Variant = raw.get("seed")
	var assigned: Variant = raw.get("assignments")
	var version: Variant = raw.get("version")
	if (version != 1 and version != 2) or not seed is String or not _valid_seed(seed) or not assigned is Dictionary:
		return {}
	var known: Array = crew_ids() if version == 2 else Multiverse.CREW.keys()
	if assigned.size() > known.size():
		return {}
	var verified := {}
	var room_ids := _room_ids(seed)
	for id: Variant in assigned:
		var room: Variant = assigned[id]
		if not id is String or id not in known or not room is String or not room_ids.has(room):
			return {}
		verified[id] = room
	return {"version":int(version), "seed":seed, "assignments":verified}

func _store(data: Dictionary, result: Dictionary) -> Dictionary:
	if _profile.set_value("somnia", "", data) != OK:
		return _failure("Could not save the SOMNIA outpost.")
	return result

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
