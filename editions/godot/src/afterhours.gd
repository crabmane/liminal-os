extends RefCounted
## Local AFTERHOURS ledger. Links reference the existing Workbench without dispatching jobs.

const Workbench = preload("res://src/workbench.gd")
const DEPARTMENTS := {
	"operations":"Operations", "engineering":"Engineering", "research":"Research", "creative":"Creative",
}
const DEFAULT_ASSIGNMENTS := {"June":"research", "Kit":"engineering", "Moss":"operations"}
const BRIEF_LIMIT := 1500
const LINK_LIMIT := 64
const MAX_SAFE_ID := 9007199254740991

var _profile: RefCounted
var _workbench: RefCounted

func _init(profile: RefCounted, workbench: RefCounted) -> void:
	_profile = profile
	_workbench = workbench

func departments() -> Dictionary:
	return DEPARTMENTS.duplicate()

func assignment(agent: String) -> String:
	if not Workbench.CREW.has(agent): return ""
	return _snapshot().assignments.get(agent, DEFAULT_ASSIGNMENTS.get(agent, "operations"))

func assign(agent: String, department: String) -> Dictionary:
	if not Workbench.CREW.has(agent): return _failure("Choose an existing crew member.")
	if not DEPARTMENTS.has(department): return _failure("Choose a listed department.")
	var data := _snapshot()
	data.assignments[agent] = department
	return _store(data)

func brief(department: String) -> String:
	return _snapshot().briefs.get(department, "")

func save_brief(department: String, body: String) -> Dictionary:
	if not DEPARTMENTS.has(department): return _failure("Choose a listed department.")
	if body.length() > BRIEF_LIMIT:
		return _failure("Department briefs are limited to %d characters." % BRIEF_LIMIT)
	var data := _snapshot()
	if body.strip_edges().is_empty():
		data.briefs.erase(department)
	else:
		data.briefs[department] = body
	return _store(data)

func tasks(department: String) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	if not DEPARTMENTS.has(department): return rows
	var data := _snapshot()
	for id: int in data.links:
		var job: Dictionary = _workbench.task(id)
		if not job.is_empty() and _department_for_job(job, data) == department:
			rows.append({"id":id, "title":job.title, "crew":job.crew, "state":job.state})
	return rows

func link_task(department: String, id: int) -> Dictionary:
	if not DEPARTMENTS.has(department): return _failure("Choose a listed department.")
	if id < 1 or id > MAX_SAFE_ID: return _failure("Choose an existing Workbench task.")
	var job: Dictionary = _workbench.task(id)
	if job.is_empty(): return _failure("Choose an existing Workbench task.")
	var data := _snapshot()
	if _department_for_job(job, data) != department:
		return _failure("The task's assigned crew member belongs to another department.")
	if data.links.has(id): return {"ok":true}
	if data.links.size() >= LINK_LIMIT:
		return _failure("The department ledger is at its limit of %d task links." % LINK_LIMIT)
	data.links.append(id)
	return _store(data)

func unlink_task(department: String, id: int) -> Dictionary:
	if not DEPARTMENTS.has(department): return _failure("Choose a listed department.")
	var data := _snapshot()
	if not data.links.has(id): return _failure("That task is not linked.")
	var job: Dictionary = _workbench.task(id)
	if not job.is_empty() and _department_for_job(job, data) != department:
		return _failure("The task is linked in another department.")
	data.links.erase(id)
	return _store(data)

func _department_for_job(job: Dictionary, data: Dictionary) -> String:
	var agent: String = job.get("crew", "")
	if not Workbench.CREW.has(agent): return ""
	return data.assignments.get(agent, DEFAULT_ASSIGNMENTS.get(agent, "operations"))

func _snapshot() -> Dictionary:
	var data := {"assignments": {}, "briefs": {}, "links": []}
	var stored: Variant = _profile.state.get("afterhours", {})
	if not stored is Dictionary: return data
	var saved_assignments: Variant = stored.get("assignments")
	if saved_assignments is Dictionary:
		for agent: String in Workbench.CREW:
			var department: Variant = saved_assignments.get(agent)
			if department is String and DEPARTMENTS.has(department):
				data.assignments[agent] = department
	var saved_briefs: Variant = stored.get("briefs")
	if saved_briefs is Dictionary:
		for department: String in DEPARTMENTS:
			var body: Variant = saved_briefs.get(department)
			if body is String and body.length() <= BRIEF_LIMIT:
				data.briefs[department] = body
	var saved_links: Variant = stored.get("links")
	if saved_links is Array and saved_links.size() <= LINK_LIMIT:
		for value: Variant in saved_links:
			if not (value is int or value is float): continue
			if not is_finite(float(value)) or value < 1 or value > MAX_SAFE_ID or floor(float(value)) != value:
				continue
			var id := int(value)
			if not data.links.has(id): data.links.append(id)
	return data

func _store(data: Dictionary) -> Dictionary:
	if _profile.set_value("afterhours", "", data) != OK:
		return _failure("Could not save the department ledger.")
	return {"ok":true}

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
