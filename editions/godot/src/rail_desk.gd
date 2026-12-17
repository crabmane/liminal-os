extends RefCounted
## Persistent local workspace independent of the train's motion.

const MODES := ["Writing desk","Research desk","Quiet cabin"]
const LIMIT := 1200
var _profile: RefCounted
var _travel: RefCounted
var _workbench: RefCounted

func _init(profile: RefCounted, travel: RefCounted, workbench: RefCounted) -> void:
	_profile = profile
	_travel = travel
	_workbench = workbench

func accessible(rider: String) -> bool:
	var traveler: Dictionary = _travel.visitor(rider)
	return not traveler.is_empty() and (traveler.world == "eternal-transit" or traveler.ride.get("to") == "eternal-transit")

func desk(rider: String) -> Dictionary:
	if not rider in _travel.rider_ids(): return {}
	var base := {"mode":MODES[0],"notes":"","task":0}
	var raw: Variant = _profile.state.rail_desks.get(rider)
	if raw is Dictionary:
		if raw.get("mode") in MODES: base.mode = raw.mode
		if raw.get("notes") is String and raw.notes.to_utf8_buffer().size() <= LIMIT: base.notes = raw.notes
		if (raw.get("task") is int or raw.get("task") is float) and raw.task >= 0 and raw.task <= 9007199254740991 and raw.task == floor(raw.task):
			base.task = int(raw.task)
	base.revision = JSON.stringify([rider,base.mode,base.notes,base.task]).sha256_text()
	return base

func task_for(rider: String, id: int) -> Dictionary:
	if id <= 0 or rider not in _travel.rider_ids(): return {}
	var task: Dictionary = _workbench.task(id)
	var identity: String = _travel.CREW.get(rider,rider)
	if task.is_empty() or (rider != "you" and task.crew != identity): return {}
	return {"id":id,"title":task.title,"state":task.state}

func save(rider: String, mode: String, notes: String, id: int, revision: String) -> Dictionary:
	var current := desk(rider)
	if current.is_empty() or revision != current.revision: return {"error":"This desk changed. Reopen it before saving."}
	if mode not in MODES or notes.length() > LIMIT or notes.to_utf8_buffer().size() > LIMIT:
		return {"error":"Choose a listed cabin and enter at most 1,200 bytes of notes."}
	if id != 0 and task_for(rider,id).is_empty():
		return {"error":"Choose one available Workbench task for this traveler."}
	if _profile.set_value("rail_desks",rider,{"mode":mode,"notes":notes,"task":id}) != OK:
		return {"error":"Could not save the local carriage desk."}
	return {"ok":true}
