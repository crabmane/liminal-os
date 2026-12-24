extends RefCounted
## Local AFTERHOURS ledger. Links reference the existing Workbench without dispatching jobs.

const Exact = preload("res://src/exact_text.gd")
const Workbench = preload("res://src/workbench.gd")
const CustomCrew = preload("res://src/custom_crew.gd")
const Providers = preload("res://src/providers.gd")
const LocalReport = preload("res://src/local_report.gd")
const TypedExpenses = preload("res://src/typed_expenses.gd")
const DEPARTMENTS := {
	"operations":"Operations", "engineering":"Engineering", "research":"Research", "creative":"Creative",
}
const DEFAULT_ASSIGNMENTS := {"June":"research", "Kit":"engineering", "Moss":"operations"}
const BRIEF_LIMIT := 1500
const LINK_LIMIT := 64
const HANDOFF_LIMIT := 48
const MAX_SAFE_ID := 9007199254740991
const UNREADABLE := "The saved department ledger uses a format this build cannot read. Nothing was changed."

var _profile: RefCounted
var _workbench: RefCounted
var _roster: RefCounted
var expenses: RefCounted

func _init(profile: RefCounted, workbench: RefCounted) -> void:
	_profile = profile
	_workbench = workbench
	_roster = CustomCrew.new(profile)
	expenses = TypedExpenses.new(profile,DEPARTMENTS.keys())

## A saved ledger holding something this build would leave out of its next save: another field,
## a field in another shape or over its limit, or a row it cannot validate. An empty one is new.
func unreadable() -> bool:
	var stored: Variant = _profile.state.get("afterhours", {})
	if not stored is Dictionary or stored.is_empty(): return false
	var data := _snapshot()
	for key: Variant in stored:
		if not data.has(key): return true
		var value: Variant = stored[key]
		if typeof(value) != typeof(data[key]) or value.size() != data[key].size(): return true
	return false

func departments() -> Dictionary:
	return DEPARTMENTS.duplicate()

func crew_ids(include_former: bool = false) -> Array[String]:
	var ids: Array[String] = []
	ids.assign(Workbench.CREW.keys())
	for row: Dictionary in _roster.members():
		if include_former or row.get("active",true): ids.append(row.id)
	return ids

func assignment(agent: String) -> String:
	return _snapshot().assignments.get(agent, DEFAULT_ASSIGNMENTS.get(agent, ""))

func assign(agent: String, department: String) -> Dictionary:
	if not agent in crew_ids(): return _failure("Choose an existing crew member.")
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

## What the ledger holds of one task: whether it is linked, the state of its handoff, and whether a
## follow-up to that handoff can still be prepared.
func ties(id: int) -> Dictionary:
	var data := _snapshot()
	var row: Dictionary = data.handoffs.get(str(id),{})
	var open: bool = row.get("state") == "received" and not row.has("followup") and row.revision == _revision(data,row.source,id)
	return {"linked":id in data.links,"handoff":row.get("state",""),"open":open}

## The ledger without the links of these tasks, for one save together with the board. Empty when
## none of them is linked. Handoffs stay: they are the record of what passed between departments.
func without_links(ids: Array) -> Dictionary:
	var data := _snapshot()
	if not data.links.any(func(id: int) -> bool: return id in ids): return {}
	data.links = data.links.filter(func(id: int) -> bool: return id not in ids)
	return data

func metrics(department: String) -> Dictionary:
	var counts := {"queued":0,"running":0,"done":0,"failed":0,"cancelled":0,"inbox":0}
	for task: Dictionary in tasks(department):
		if counts.has(task.state): counts[task.state] += 1
	for row: Dictionary in handoffs(department):
		if row.destination == department and row.state == "pending": counts.inbox += 1
	return counts

## Project current task links onto measured, completed Workbench results.
## Moving a crew member moves their links; this is not historical attribution.
func linked_usage(department: String) -> Dictionary:
	if not DEPARTMENTS.has(department): return {}
	var report := {"version":1,"scope":"current_linked_completed_model_tasks","department":department}
	var jobs: Array[Dictionary] = []
	for linked: Dictionary in tasks(department): jobs.append(_workbench.task(int(linked.id)))
	report.merge(measured(jobs))
	return report

## Everything this profile measured, side by side: each department's linked work, completed model
## tasks linked to none, and the provider ledger. Counts only: no title, name, prompt or answer.
## The task figures and the ledger cover different things and are never subtracted: the ledger
## keeps seven UTC dates and counts chats and failed requests, tasks stay until they are cleared.
func operations_report(usage: RefCounted) -> Dictionary:
	if not _profile.load_error.is_empty(): return _failure(_profile.load_error)
	if unreadable(): return _failure(UNREADABLE)
	if _workbench.unreadable: return _failure(Workbench.UNREADABLE)
	if not usage.whole(): return _failure("The saved usage record uses a format this build cannot read, so no report can be made from it.")
	if expenses.unreadable(): return _failure("The saved expenses use a format this build cannot read, so no report can be made from them.")
	var linked := {}
	var report := {"version":1,"scope":"whole local profile","departments":{}}
	for department: String in DEPARTMENTS:
		var work := metrics(department)
		var inbox: int = work.inbox
		work.erase("inbox")
		var passed := {"sent":0,"received":0,"waiting_for_receipt":inbox,"waiting_source_changed":0}
		for row: Dictionary in handoffs(department):
			if row.source == department: passed.sent += 1
			elif row.state == "received": passed.received += 1
			elif not row.current: passed.waiting_source_changed += 1
		var usage_here := linked_usage(department)
		for key: String in ["version","scope","department"]: usage_here.erase(key)
		report.departments[department] = {"linked_work":work,"handoffs":passed,"completed_model_tasks":usage_here}
		for row: Dictionary in tasks(department): linked[int(row.id)] = true
	var loose: Array[Dictionary] = []
	for job: Dictionary in _workbench.tasks():
		if not linked.has(int(job.id)): loose.append(job)
	report.completed_model_tasks_not_linked = measured(loose)
	var ledger: Dictionary = usage.retained_report()
	var providers := {}
	for provider: String in ledger.providers:
		var row: Dictionary = ledger.providers[provider]
		if row.attempts > 0:
			providers[provider] = {"attempts":row.attempts,"without_token_report":row.attempts - row.reported,
				"input":row.input,"output":row.output}
	report.provider_requests = {"utc_dates":ledger.days.map(func(day: Dictionary) -> String: return day.utc_day),
		"providers":providers,"coverage":"At most the last seven recorded UTC dates, chats and failed requests included. Task figures have no date limit, so do not subtract one from the other."}
	report.expenses = "unavailable: this app sees token counts, not prices or bills"
	# What was typed stands beside that line and does not replace it.
	var typed: Dictionary = expenses.totals()
	if not typed.is_empty(): report.typed_expenses = typed
	return report

## Save only the report the user just reviewed.
func save_report(reviewed: String, usage: RefCounted) -> Dictionary:
	var current := operations_report(usage)
	if current.has("error"): return current
	if Exact.json(current,"  ") != reviewed: return _failure("The records changed. Review a fresh report.")
	return LocalReport.save(_profile,"afterhours-report-","operations-report.json",reviewed)

## Completed model tasks among these, with the token counts their replies came with.
func measured(jobs: Array[Dictionary]) -> Dictionary:
	var report := {"completed":0,"with_usage":0,"without_usage":0,"providers":{}}
	for job: Dictionary in jobs:
		if job.get("state") != "done" or job.get("recipe") not in Workbench.MODEL_RECIPES: continue
		report.completed += 1
		var result: Dictionary = job.result
		var provider: Variant = result.get("provider")
		var usage: Variant = result.get("usage")
		if not provider is String or not Providers.INFO.has(provider) or not usage is Dictionary:
			report.without_usage += 1
			continue
		var input := _usage_count(usage.get("input"), 3000000)
		var output := _usage_count(usage.get("output"), 1000000)
		if input < 0 or output < 0:
			report.without_usage += 1
			continue
		report.with_usage += 1
		var subtotal: Dictionary = report.providers.get(provider,{"tasks":0,"input":0,"output":0})
		subtotal.tasks += 1
		subtotal.input += input
		subtotal.output += output
		report.providers[provider] = subtotal
	return report

func _usage_count(value: Variant, maximum: int) -> int:
	if not (value is int or value is float) or not is_finite(float(value)) or value < 0 or value > maximum or floor(float(value)) != value:
		return -1
	return int(value)

func _revision(data: Dictionary, source: String, id: int) -> String:
	var job: Dictionary = _workbench.task(id)
	if job.get("state") != "done" or not data.links.has(id) or _department_for_job(job,data) != source:
		return ""
	# Note counts and model usage are integers; Godot reloads JSON counts as floats.
	# Bind to the persisted representation so reopening does not invalidate a handoff.
	var result: Variant = JSON.parse_string(JSON.stringify(job.result))
	return JSON.stringify([id,job.title,job.recipe,job.crew,result]).sha256_text()

func preview_handoff(source: String, destination: String, id: int) -> Dictionary:
	if not source in DEPARTMENTS or not destination in DEPARTMENTS or source == destination:
		return _failure("Choose two different departments.")
	var data := _snapshot()
	if data.handoffs.has(str(id)): return _failure("This completed task already has a handoff.")
	var revision := _revision(data,source,id)
	if revision.is_empty(): return _failure("Only a linked, completed task can be handed off.")
	return {"title":_workbench.task(id).title,"revision":revision,
		"proof":JSON.stringify([source,destination,id,revision]).sha256_text()}

func create_handoff(source: String, destination: String, id: int, proof: String) -> Dictionary:
	var reviewed := preview_handoff(source,destination,id)
	if reviewed.has("error"): return reviewed
	if reviewed.proof != proof: return _failure("The reviewed handoff changed. Preview it again.")
	var data := _snapshot()
	if data.handoffs.size() >= HANDOFF_LIMIT: return _failure("The handoff ledger is full: %d handoffs. Withdraw one that is waiting, or clear acknowledged ones off it first." % HANDOFF_LIMIT)
	data.handoffs[str(id)] = {"title":reviewed.title,"source":source,"destination":destination,
		"revision":reviewed.revision,"state":"pending","received_utc":""}
	return _store(data)

func handoffs(department: String) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	if not department in DEPARTMENTS: return rows
	var data := _snapshot()
	for key: String in data.handoffs:
		var row: Dictionary = data.handoffs[key].duplicate(true)
		if department != row.source and department != row.destination: continue
		row.id = int(key)
		row.current = row.revision == _revision(data,row.source,row.id)
		rows.append(row)
	return rows

func receive_handoff(department: String, id: int, revision: String) -> Dictionary:
	var data := _snapshot()
	var row: Dictionary = data.handoffs.get(str(id),{})
	if row.get("destination") != department or row.get("state") != "pending":
		return _failure("No pending handoff for this department.")
	if row.revision != revision or row.revision != _revision(data,row.source,id):
		return _failure("The source no longer matches this handoff.")
	row.state = "received"
	row.received_utc = Time.get_datetime_string_from_system(true)
	return _store(data)

func preview_followup(department: String, id: int, crew: String) -> Dictionary:
	var data := _snapshot()
	var row: Dictionary = data.handoffs.get(str(id),{})
	if row.get("destination") != department or row.get("state") != "received":
		return _failure("Acknowledge a handoff in this department first.")
	if row.has("followup"): return _failure("This handoff already has a follow-up.")
	if row.revision != _revision(data,row.source,id):
		return _failure("The source no longer matches this handoff.")
	if assignment(crew) != department:
		return _failure("Choose a crew member in the receiving department.")
	if not _workbench.eligible(crew,"fixture"):
		return _failure("This crew member needs the offline Arcade permission.")
	if data.links.size() >= LINK_LIMIT: return _failure("The department link limit was reached.")
	var title := "Arcade follow-up for #%d" % id
	return {"title":title,"proof":JSON.stringify([1,department,id,crew,row.revision,title,"fixture"]).sha256_text()}

func queue_followup(department: String, id: int, crew: String, proof: String) -> Dictionary:
	var preview := preview_followup(department,id,crew)
	if preview.has("error"): return preview
	if preview.proof != proof: return _failure("The reviewed follow-up changed. Preview it again.")
	if unreadable(): return _failure(UNREADABLE)
	return _workbench.queue_department_followup(preview.title,crew,id,_snapshot(),str(id))

func withdraw_handoff(department: String, id: int) -> Dictionary:
	var data := _snapshot()
	var row: Dictionary = data.handoffs.get(str(id),{})
	if row.get("source") != department or row.get("state") != "pending":
		return _failure("Only the sending department can withdraw a pending handoff.")
	data.handoffs.erase(str(id))
	return _store(data)

## Every acknowledged handoff, with what clearing it changes, and the proof that a confirmation must
## bring back. A pending one is not here: its sender can withdraw it, its receiver can acknowledge it.
func review_clearing() -> Dictionary:
	if not _profile.load_error.is_empty(): return _failure(_profile.load_error)
	if unreadable(): return _failure(UNREADABLE)
	if _workbench.unreadable: return _failure(Workbench.UNREADABLE)
	var data := _snapshot()
	var rows := []
	for key: String in data.handoffs:
		var row: Dictionary = data.handoffs[key]
		if row.state != "received": continue
		var notes := []
		if _workbench.task(int(key)).get("state") == "done":
			if not row.has("followup"): notes.append("No follow-up was queued for it, and none can be afterwards unless its task is handed off again.")
			notes.append("Its task is still on the board and can be handed off again afterwards.")
		rows.append({"id":int(key),"title":row.title,"source":row.source,"destination":row.destination,
			"received_utc":row.received_utc,"notes":notes})
	return {"ok":true,"handoffs":rows,"held":data.handoffs.size(),
		"proof":JSON.stringify(["clear-handoffs-v1",_workbench.tasks(),data]).sha256_text()}

## Take acknowledged handoffs off the ledger. They are saved to a new file first, and nothing is
## cleared unless that file was written. Tasks, links and follow-ups are not touched.
func clear_handoffs(ids: Array, proof: String) -> Dictionary:
	if _profile.read_only: return _failure("This instance is read-only.")
	var current := review_clearing()
	if current.has("error"): return current
	if proof.is_empty() or proof != current.proof: return _failure("The records changed. Review the acknowledged handoffs again.")
	var listed: Array = current.handoffs.map(func(row: Dictionary) -> int: return row.id)
	if ids.is_empty() or not ids.all(func(id: Variant) -> bool: return id in listed): return _failure("Choose at least one of the listed handoffs.")
	var data := _snapshot()
	var rows := []
	for id: int in listed:
		if id not in ids: continue
		rows.append({"task":id,"handoff":data.handoffs[str(id)]})
		data.handoffs.erase(str(id))
	var saved := LocalReport.save(_profile,"cleared-handoffs-","cleared-handoffs.json",
		Exact.json({"version":1,"scope":"acknowledged handoffs cleared off the local department ledger","handoffs":rows},"  "))
	if saved.has("error"): return _failure("The copy could not be saved, so nothing was cleared.")
	var stored := _store(data)
	if stored.has("error"):
		# A copy of handoffs that are still on the ledger would say something untrue.
		DirAccess.remove_absolute(saved.path)
		DirAccess.remove_absolute(saved.path.get_base_dir())
		return _failure(stored.error + " Nothing was cleared.")
	return {"ok":true,"path":saved.path}

func _department_for_job(job: Dictionary, data: Dictionary) -> String:
	var agent: String = job.get("crew", "")
	return data.assignments.get(agent, DEFAULT_ASSIGNMENTS.get(agent, ""))

func _snapshot() -> Dictionary:
	var data := {"assignments": {}, "briefs": {}, "links": [], "handoffs": {}}
	var stored: Variant = _profile.state.get("afterhours", {})
	if not stored is Dictionary: return data
	var saved_assignments: Variant = stored.get("assignments")
	if saved_assignments is Dictionary:
		for agent: String in crew_ids(true):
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
	var saved_handoffs: Variant = stored.get("handoffs")
	if saved_handoffs is Dictionary and saved_handoffs.size() <= HANDOFF_LIMIT:
		for key: Variant in saved_handoffs:
			var row: Variant = saved_handoffs[key]
			if not row is Dictionary or not key is String or not key.is_valid_int() or key.length() > 16:
				continue
			if not row.get("source") in DEPARTMENTS or not row.get("destination") in DEPARTMENTS or row.source == row.destination:
				continue
			if not row.get("state") in ["pending","received"] or not row.get("revision") is String or row.revision.length() != 64:
				continue
			if not row.get("title") is String or row.title.length() > 80 or not row.get("received_utc") is String or row.received_utc.length() > 32:
				continue
			if key != str(int(key)) or int(key) < 1 or int(key) > MAX_SAFE_ID: continue
			if row.has("followup"):
				var followup: Variant = row.followup
				if (not (followup is int or followup is float) or not is_finite(float(followup))
						or followup < 1 or followup > MAX_SAFE_ID or int(followup) != followup):
					continue
			data.handoffs[key] = row.duplicate(true)
	return data

func _store(data: Dictionary) -> Dictionary:
	if unreadable(): return _failure(UNREADABLE)
	if _profile.set_value("afterhours", "", data) != OK:
		return _failure("Could not save the department ledger.")
	return {"ok":true}

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
