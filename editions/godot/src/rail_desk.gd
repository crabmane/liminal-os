extends RefCounted
## Persistent local workspace independent of the train's motion.

const MODES := ["Writing desk","Research desk","Quiet cabin"]
const LIMIT := 1200
const UNREADABLE := "This saved carriage desk uses a format this build cannot read. Nothing was changed."
var _profile: RefCounted
var _travel: RefCounted
var _workbench: RefCounted

func _init(profile: RefCounted, travel: RefCounted, workbench: RefCounted) -> void:
	_profile = profile
	_travel = travel
	_workbench = workbench

## Whether the rider is at ETERNAL TRANSIT or on a train serving it. The desk itself is offered
## in the World Directory wherever the traveler is.
func accessible(rider: String) -> bool:
	var traveler: Dictionary = _travel.visitor(rider)
	return not traveler.is_empty() and (traveler.world == "eternal-transit" or traveler.ride.get("to") == "eternal-transit")

## A saved row holding something this build would leave out of its next save: another shape,
## another field, an unknown cabin, notes over the limit or a task it cannot read.
func unreadable(rider: String) -> bool:
	var raw: Variant = _profile.state.rail_desks.get(rider)
	if raw == null: return false
	if raw is not Dictionary: return true
	for key: Variant in raw:
		if key not in ["mode","notes","task","destination"]: return true
	if raw.has("mode") and raw.mode not in MODES: return true
	if raw.has("notes") and (raw.notes is not String or raw.notes.to_utf8_buffer().size() > LIMIT): return true
	if raw.has("task") and (not (raw.task is int or raw.task is float) or raw.task < 0 or raw.task > 9007199254740991 or raw.task != floor(raw.task)):
		return true
	return raw.has("destination") and raw.destination is not String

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

## One optional waypoint per traveler. Saving a plan never boards a train.
func destination(rider: String) -> String:
	if rider not in _travel.rider_ids(): return ""
	var raw: Variant = _profile.state.rail_desks.get(rider)
	var goal: Variant = raw.get("destination") if raw is Dictionary else null
	return goal if goal is String and not _travel.registry.world(goal).is_empty() else ""

func preview_plan(rider: String, goal: String) -> Dictionary:
	var actor: Dictionary = _travel.visitor(rider)
	if actor.is_empty(): return {"error":"Choose an existing traveler."}
	var end_of_leg: String = actor.ride.get("to",actor.world)
	var route: Array = [] if goal.is_empty() else _travel.registry.route(end_of_leg,goal)
	if not goal.is_empty() and route.is_empty(): return {"error":"This destination is not reachable on a registered route."}
	var proof := JSON.stringify(["rail-plan-v1",rider,actor.world,end_of_leg,
		actor.ride.get("started",0),destination(rider),goal,route]).sha256_text()
	return {"ok":true,"destination":goal,"route":route,"riding":not actor.ride.is_empty(),"proof":proof}

func save_plan(rider: String, goal: String, proof: String) -> Dictionary:
	var current := preview_plan(rider,goal)
	if current.has("error"): return current
	if proof.is_empty() or current.proof != proof: return {"error":"The route or saved destination changed. Review it again."}
	var raw: Variant = _profile.state.rail_desks.get(rider)
	if raw != null and raw is not Dictionary: return {"error":UNREADABLE}
	var row: Dictionary = raw.duplicate(true) if raw is Dictionary else {}
	if goal.is_empty(): row.erase("destination")
	else: row.destination = goal
	if _profile.set_value("rail_desks",rider,row) != OK: return {"error":"Could not save the local destination."}
	return {"ok":true}

func task_for(rider: String, id: int) -> Dictionary:
	if id <= 0 or rider not in _travel.rider_ids(): return {}
	var task: Dictionary = _workbench.task(id)
	var identity: String = _travel.CREW.get(rider,rider)
	if task.is_empty() or (rider != "you" and task.crew != identity): return {}
	return {"id":id,"title":task.title,"state":task.state}

func save(rider: String, mode: String, notes: String, id: int, revision: String) -> Dictionary:
	var current := desk(rider)
	if current.is_empty() or revision != current.revision: return {"error":"This desk changed. Reopen it before saving."}
	if unreadable(rider): return {"error":UNREADABLE}
	if mode not in MODES or notes.length() > LIMIT or notes.to_utf8_buffer().size() > LIMIT:
		return {"error":"Choose a listed cabin and enter at most 1,200 bytes of notes."}
	if id != 0 and task_for(rider,id).is_empty():
		return {"error":"Choose one available Workbench task for this traveler."}
	var row := {"mode":mode,"notes":notes,"task":id}
	var goal := destination(rider)
	if not goal.is_empty(): row.destination = goal
	if _profile.set_value("rail_desks",rider,row) != OK:
		return {"error":"Could not save the local carriage desk."}
	return {"ok":true}
